// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:crypto/crypto.dart' show sha256;
import 'package:flutter/foundation.dart' show visibleForTesting;

import 'oim_file.dart';

/// The files and pictures `OimImage` keeps, and the way it fetches them.
class OimCache {
  OimCache._();
  static final OimCache instance = OimCache._();

  /// Files kept in memory, already read.
  int maxFileBytes = 32 << 20;

  /// Still works kept in memory as finished pictures.
  int maxPictureBytes = 48 << 20;

  /// Files kept on disk; 0 turns the disk off.
  int maxDiskBytes = 64 << 20;

  /// A larger download is refused.
  int maxDownloadBytes = 25 << 20;

  /// How long a file is used without asking the server, when its answer does not say.
  Duration maxAge = const Duration(hours: 6);

  late final _files = _Lru<OimFile>(() => maxFileBytes, (_) {});
  late final _pictures = _Lru<ui.Image>(() => maxPictureBytes, (i) => i.dispose());
  final _loading = <Object, Future<OimFile>>{};
  final _reading = _Turns(2);

  /// Goes up each time something is forgotten: a load begun before is not stored after.
  int _round = 0;
  final HttpClient _http = HttpClient()
    ..connectionTimeout = const Duration(seconds: 15)
    ..maxConnectionsPerHost = 6;

  /// The file under [key], if it is in memory.
  OimFile? peek(Object key) => _files.get(key);

  /// Reads the bytes [get] gives, once for every widget that asks for the same [key].
  Future<OimFile> load(Object key, Future<Uint8List> Function() get) => _once(key, () async => _read(await get()));

  /// Downloads [url], or takes it from memory or disk. A file asked for with [headers] is not written to disk.
  Future<OimFile> network(String url, {Map<String, String>? headers}) =>
      _once(networkKey(url, headers), () => headers == null || headers.isEmpty ? _stored(url) : _fetch(url, headers: headers).then((r) => _read(r.bytes!)));

  /// The headers only as a digest: a key may be printed, and they may hold a token.
  static (String, String?) networkKey(String url, Map<String, String>? headers) => (
        url,
        headers == null || headers.isEmpty ? null : sha256.convert(utf8.encode(jsonEncode(SplayTreeMap.of(headers)))).toString(),
      );

  Future<OimFile> _once(Object key, Future<OimFile> Function() get) {
    final hit = _files.get(key);
    if (hit != null) return Future.value(hit);
    final round = _round;
    return _loading[key] ??= () async {
      try {
        final file = await get();
        // Forgotten while it was on its way: whoever asked gets it, but it is not kept.
        if (round == _round) _files.put(key, file, file.weight);
        return file;
      } finally {
        if (round == _round) _loading.remove(key);
      }
    }();
  }

  Future<OimFile> _read(Uint8List bytes) => _reading.run(() => OimFile.load(bytes));

  ui.Image? picture(Object key) => _pictures.get(key)?.clone();
  void putPicture(Object key, ui.Image image) => _pictures.put(key, image, image.width * image.height * 4);

  /// Forgets [url] everywhere, with whatever headers it was asked for.
  Future<void> evict(String url) async {
    bool ofUrl(Object? k) => k is (String, String?) && k.$1 == url;
    _forget();
    _files.removeWhere(ofUrl);
    _pictures.removeWhere((k) => k is (Object, Object?) && ofUrl(k.$1));
    final file = await _fileOf(url);
    if (file != null) await _delete(file);
  }

  /// Forgets everything.
  Future<void> clear() async {
    clearMemory();
    final dir = await _dir();
    if (dir == null) return;
    await for (final f in dir.list()) {
      if (f is File) await _delete(f);
    }
  }

  void _forget() {
    _round++;
    _loading.clear();
  }

  void clearMemory() {
    _forget();
    _files.removeWhere((_) => true);
    _pictures.removeWhere((_) => true);
  }

  // ---- disk: one file per URL, a line of JSON and then the bytes. Its date is when the server last confirmed it.

  @visibleForTesting
  Directory? directory;

  Future<Directory?> _dir() async {
    if (maxDiskBytes <= 0) return null;
    try {
      // The system's own folder for temporary files: the app's cache on Android and iOS. Linux shares its one among users.
      final env = Platform.environment;
      final root = Platform.isLinux ? (env['XDG_CACHE_HOME'] ?? (env['HOME'] == null ? null : '${env['HOME']}/.cache')) : Directory.systemTemp.path;
      if (root == null) return null;
      return await (directory ?? Directory('$root/oim_flutter')).create(recursive: true);
    } catch (_) {
      return null;
    }
  }

  Future<File?> _fileOf(String url) async {
    final dir = await _dir();
    return dir == null ? null : File('${dir.path}/${sha256.convert(utf8.encode(url))}');
  }

  static Future<void> _delete(File f) async {
    try {
      await f.delete();
    } catch (_) {
      // Gone already, or in use: the next trim takes it.
    }
  }

  Future<_Stored?> _open(File file) async {
    try {
      final all = await file.readAsBytes();
      final end = all.indexOf(10);
      if (end < 0) return null;
      final head = jsonDecode(utf8.decode(Uint8List.sublistView(all, 0, end))) as Map<String, dynamic>;
      return _Stored(head, Uint8List.fromList(Uint8List.sublistView(all, end + 1)), await file.lastModified());
    } catch (_) {
      return null;
    }
  }

  Future<OimFile> _stored(String url) async {
    final round = _round;
    final file = await _fileOf(url);
    final kept = file == null ? null : await _open(file);
    if (kept != null && DateTime.now().difference(kept.confirmed).inSeconds < (kept.head['maxAge'] as int? ?? maxAge.inSeconds)) {
      final read = await _tryRead(kept.bytes, file!);
      if (read != null) return read;
    }
    final _Answer answer;
    try {
      answer = await _fetch(url, etag: kept?.head['etag'] as String?, lastModified: kept?.head['lastModified'] as String?);
    } catch (e) {
      // No connection, or a server in trouble: the last copy is better than nothing. Any other answer (the
      // file is gone, or no longer ours to see) takes it away.
      if (kept == null) rethrow;
      if (!_passing(e)) {
        if (e is HttpException) await _delete(file!);
        rethrow;
      }
      final old = await _tryRead(kept.bytes, file!);
      if (old == null) rethrow;
      return old;
    }
    final bytes = answer.bytes;
    if (bytes == null) {
      final read = await _tryRead(kept!.bytes, file!);
      if (read == null) return _read((await _fetch(url)).bytes!);
      try {
        await file.setLastModified(DateTime.now());
      } catch (_) {
        // It is only asked about again sooner.
      }
      return read;
    }
    final read = await _read(bytes);
    if (file != null && answer.store && round == _round) unawaited(_write(file, answer, bytes, round));
    return read;
  }

  // A stored copy that no longer reads is dropped, not shown as an error.
  Future<OimFile?> _tryRead(Uint8List bytes, File file) async {
    try {
      return await _read(bytes);
    } catch (_) {
      await _delete(file);
      return null;
    }
  }

  Future<void> _write(File file, _Answer a, Uint8List bytes, int round) async {
    // Its own name: two runs of the app, or two widgets, may write at once.
    final part = File('${file.path}.${DateTime.now().microsecondsSinceEpoch}');
    try {
      final head = utf8.encode('${jsonEncode({'etag': a.etag, 'lastModified': a.lastModified, 'maxAge': a.maxAge})}\n');
      await part.writeAsBytes((BytesBuilder(copy: false)..add(head)..add(bytes)).takeBytes(), flush: true);
      if (round != _round) return await _delete(part);
      await part.rename(file.path);
      // Forgotten while it was being renamed.
      if (round != _round) return await _delete(file);
      await _trim(file.parent);
    } catch (_) {
      await _delete(part);
    }
  }

  Future<void> _trim(Directory dir) async {
    final all = <(File, FileStat)>[
      await for (final f in dir.list())
        if (f is File) (f, await f.stat()),
    ]..sort((a, b) => a.$2.modified.compareTo(b.$2.modified));
    var total = all.fold(0, (n, f) => n + f.$2.size);
    for (final (f, stat) in all) {
      if (total <= maxDiskBytes) break;
      await _delete(f);
      total -= stat.size;
    }
  }

  // ---- network

  /// Whether trying again later may work.
  static bool _passing(Object e) {
    final status = e is HttpException ? _statusOf(e) : null;
    return status == null ? e is IOException || e is TimeoutException : status == 429 || status >= 500;
  }

  static int? _statusOf(HttpException e) => int.tryParse(e.message.split(' ').last);

  Future<_Answer> _fetch(String url, {Map<String, String>? headers, String? etag, String? lastModified}) async {
    final uri = Uri.parse(url);
    for (var attempt = 0;; attempt++) {
      try {
        return await _ask(uri, headers, etag, lastModified).timeout(const Duration(seconds: 60));
      } catch (e) {
        if (!_passing(e) || attempt == 2) rethrow;
        await Future<void>.delayed(Duration(milliseconds: 300 * math.pow(3, attempt).toInt()));
      }
    }
  }

  Future<_Answer> _ask(Uri uri, Map<String, String>? headers, String? etag, String? lastModified) async {
    final request = await _http.getUrl(uri);
    headers?.forEach(request.headers.set);
    if (etag != null) request.headers.set(HttpHeaders.ifNoneMatchHeader, etag);
    if (lastModified != null) request.headers.set(HttpHeaders.ifModifiedSinceHeader, lastModified);
    final response = await request.close();
    if (response.statusCode == HttpStatus.notModified && (etag != null || lastModified != null)) {
      await response.drain<void>();
      return const _Answer(null, null, null, null, true);
    }
    if (response.statusCode != HttpStatus.ok) {
      await response.drain<void>();
      throw HttpException('The server answered ${response.statusCode}', uri: uri);
    }
    if (response.contentLength > maxDownloadBytes) {
      // Leaving the loop at once cancels the download.
      await for (final _ in response) {
        break;
      }
      throw FormatException('The file is larger than $maxDownloadBytes bytes');
    }
    final body = BytesBuilder(copy: false);
    await for (final part in response) {
      body.add(part);
      if (body.length > maxDownloadBytes) throw FormatException('The file is larger than $maxDownloadBytes bytes');
    }
    final rules = (response.headers[HttpHeaders.cacheControlHeader] ?? const []).join(',').toLowerCase();
    final age = RegExp(r'(?:^|[,\s])max-age=(\d+)').firstMatch(rules)?.group(1);
    return _Answer(
      body.takeBytes(),
      response.headers.value(HttpHeaders.etagHeader),
      response.headers.value(HttpHeaders.lastModifiedHeader),
      rules.contains('no-cache') ? 0 : (age == null ? null : int.tryParse(age)),
      !rules.contains('no-store'),
    );
  }
}

class _Answer {
  /// Null when the copy the reader has is still good.
  final Uint8List? bytes;
  final String? etag, lastModified;
  final int? maxAge;
  final bool store;
  const _Answer(this.bytes, this.etag, this.lastModified, this.maxAge, this.store);
}

class _Stored {
  final Map<String, dynamic> head;
  final Uint8List bytes;
  final DateTime confirmed;
  const _Stored(this.head, this.bytes, this.confirmed);
}

/// Keeps the last ones used, up to a weight.
class _Lru<T> {
  final int Function() max;
  final void Function(T) drop;
  final _map = <Object, (T, int)>{};
  int _total = 0;
  _Lru(this.max, this.drop);

  T? get(Object key) {
    final hit = _map.remove(key);
    if (hit == null) return null;
    _map[key] = hit;
    return hit.$1;
  }

  void put(Object key, T value, int weight) {
    _remove(key);
    if (weight > max()) return drop(value);
    _map[key] = (value, weight);
    _total += weight;
    while (_total > max()) {
      _remove(_map.keys.first);
    }
  }

  void removeWhere(bool Function(Object key) test) => _map.keys.where(test).toList().forEach(_remove);

  void _remove(Object key) {
    final old = _map.remove(key);
    if (old == null) return;
    _total -= old.$2;
    drop(old.$1);
  }
}

/// Runs at most [_free] jobs at once: a list that opens thirty works does not start thirty isolates.
class _Turns {
  int _free;
  final _queue = Queue<Completer<void>>();
  _Turns(this._free);

  Future<T> run<T>(Future<T> Function() job) async {
    if (_free == 0) {
      final turn = Completer<void>();
      _queue.add(turn);
      await turn.future;
    } else {
      _free--;
    }
    try {
      return await job();
    } finally {
      _queue.isEmpty ? _free++ : _queue.removeFirst().complete();
    }
  }
}
