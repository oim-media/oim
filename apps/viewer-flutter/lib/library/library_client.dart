// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

// The public library, read the same way as the Tauri viewer
// (apps/viewer-desktop/src/library/libraryClient.ts). No CORS natively, so the
// files are fetched directly.

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:oim_flutter/oim_flutter.dart';

typedef Fetch = Future<Uint8List> Function(Uri url, Map<String, String> headers);

class LibraryException implements Exception {
  final String message;
  const LibraryException(this.message);
  @override
  String toString() => message;
}

/// One page of a pack.
class LibraryPage {
  final String mediaUrl;
  final String? thumbnailUrl;
  final double aspectRatio;
  const LibraryPage({required this.mediaUrl, this.thumbnailUrl, this.aspectRatio = 1});
}

class LibraryItem {
  final String id, title, mediaUrl;
  final String? titleEn, thumbnailUrl, category, description;
  final double aspectRatio;

  /// A pack: all its pages in order, the cover first. Empty for a work on its own.
  final List<LibraryPage> pages;
  const LibraryItem({
    required this.id,
    required this.title,
    required this.mediaUrl,
    this.titleEn,
    this.thumbnailUrl,
    this.category,
    this.description,
    this.aspectRatio = 1,
    this.pages = const [],
  });

  factory LibraryItem.fromJson(Map<String, dynamic> j) => LibraryItem(
        id: j['id'].toString(),
        title: (j['title'] ?? '').toString(),
        titleEn: j['title_en'] as String?,
        mediaUrl: (j['media_url'] ?? '').toString(),
        thumbnailUrl: j['thumbnail_url'] as String?,
        category: j['category'] as String?,
        description: j['description'] as String?,
        aspectRatio: parseAspectRatio(j['aspect_ratio']),
        pages: [
          if (j['pages'] case final List<dynamic> pages)
            for (final p in pages)
              if (p case {'media_url': final String url})
                LibraryPage(
                    mediaUrl: url,
                    thumbnailUrl: p['thumbnail_url'] as String?,
                    aspectRatio: parseAspectRatio(p['aspect_ratio']))
        ],
      );
}

/// "16/9", "16:9" or a number; 1 when unreadable.
double parseAspectRatio(Object? v) {
  if (v is num && v > 0) return v.toDouble();
  final parts = v?.toString().split(RegExp(r'[/:]')) ?? const [];
  if (parts.length == 2) {
    final a = double.tryParse(parts[0].trim()), b = double.tryParse(parts[1].trim());
    if (a != null && b != null && a > 0 && b > 0) return a / b;
  }
  return 1;
}

Future<Uint8List> _httpFetch(Uri url, Map<String, String> headers) async {
  final client = HttpClient();
  try {
    final req = await client.getUrl(url);
    headers.forEach(req.headers.set);
    final res = await req.close();
    if (res.statusCode != 200) throw LibraryException('HTTP ${res.statusCode}');
    final b = BytesBuilder(copy: false);
    await for (final chunk in res) {
      b.add(chunk);
    }
    return b.takeBytes();
  } on SocketException catch (e) {
    throw LibraryException(e.message);
  } finally {
    client.close();
  }
}

class LibraryClient {
  // Public, paginated and edge-cached: the viewers never talk to the database.
  static const showcaseApi = 'https://library.oim.media/v1/showcase';
  static const pageSize = 48;

  final Fetch _fetch;
  final DateTime Function() _now;

  /// A work read and verified away from the interface, from memory, disk or the network.
  final Future<OimFile> Function(String url) work;
  List<LibraryItem>? _items;
  DateTime? _itemsAt;
  String? _nextCursor;
  String _category = 'all';
  String _query = '';

  LibraryClient({Fetch? fetch, DateTime Function()? now, Future<OimFile> Function(String url)? work})
      : _fetch = fetch ?? _httpFetch,
        _now = now ?? DateTime.now,
        work = work ?? OimCache.instance.network;

  /// Whether the gallery has more pages to load.
  bool get hasMore => _nextCursor != null;

  Future<List<LibraryItem>> _page(String? cursor) async {
    final url = Uri.parse(showcaseApi).replace(queryParameters: {
      'limit': '$pageSize',
      if (_category != 'all') 'category': _category,
      if (_query.isNotEmpty) 'q': _query,
      if (cursor != null) 'cursor': cursor,
    });
    final raw = await _fetch(url, const {});
    final Object? page;
    try {
      page = jsonDecode(utf8.decode(raw));
    } on FormatException {
      throw const LibraryException('Invalid library response');
    }
    if (page is! Map<String, dynamic> || page['items'] is! List) {
      throw const LibraryException('Invalid library response');
    }
    final next = page['next_cursor'];
    _nextCursor = next is String ? next : null;
    return [for (final j in page['items'] as List) if (j is Map<String, dynamic>) LibraryItem.fromJson(j)];
  }

  /// First page of approved works, newest first, cached for 60 s.
  /// [category] matches the stored label loosely and [query] searches titles and tags, both on the server.
  Future<List<LibraryItem>> fetchItems({bool force = false, String category = 'all', String query = ''}) async {
    final at = _itemsAt;
    final q = query.trim();
    final same = category == _category && q == _query;
    if (!force && same && _items != null && at != null && _now().difference(at) < const Duration(seconds: 60)) {
      return _items!;
    }
    _category = category;
    _query = q;
    // Drop the old list first: a concurrent call with the new filters must not get it from the cache.
    _items = null;
    _items = await _page(null);
    _itemsAt = _now();
    return _items!;
  }

  /// Appends the next page and returns every work loaded so far.
  Future<List<LibraryItem>> fetchMore() async {
    final cursor = _nextCursor;
    if (cursor == null) return _items ?? const [];
    _items = [...?_items, ...await _page(cursor)];
    return _items!;
  }
}
