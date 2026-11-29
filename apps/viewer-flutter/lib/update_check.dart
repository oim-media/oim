// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

// Tells the viewer when GitHub has a newer release of it, with that release's notes.

import 'dart:convert';
import 'dart:io';

/// The version this build was released as (release.yml passes it); empty in a dev build.
const appVersion = String.fromEnvironment('APP_VERSION');

final _releasesUrl = Uri.parse('https://api.github.com/repos/oim-media/oim/releases?per_page=20');
final _appTag = RegExp(r'^v(\d+)\.(\d+)\.(\d+)$');

class AppRelease {
  final String version, title, notes, pageUrl, downloadUrl;
  final DateTime? published;
  const AppRelease({required this.version, required this.title, required this.notes,
      required this.pageUrl, required this.downloadUrl, this.published});
}

List<int>? _parts(String v) =>
    _appTag.firstMatch('v$v')?.groups([1, 2, 3]).map((g) => int.parse(g!)).toList();

bool isNewer(String candidate, String current) {
  final a = _parts(candidate), b = _parts(current);
  if (a == null || b == null) return false;
  for (var i = 0; i < 3; i++) {
    if (a[i] != b[i]) return a[i] > b[i];
  }
  return false;
}

/// The newest `v<x.y.z>` release above [current], or null. The download is the asset
/// whose name ends with [assetSuffix], else the release page.
AppRelease? newerRelease(List<dynamic> releases, {required String current, required String assetSuffix}) {
  Map<String, dynamic>? best;
  String? bestVersion;
  for (final r in releases.whereType<Map<String, dynamic>>()) {
    final tag = (r['tag_name'] ?? '').toString();
    if (r['prerelease'] == true || r['draft'] == true || !_appTag.hasMatch(tag)) continue;
    final v = tag.substring(1);
    if (isNewer(v, current) && (bestVersion == null || isNewer(v, bestVersion))) {
      best = r;
      bestVersion = v;
    }
  }
  if (best == null || bestVersion == null) return null;
  final page = (best['html_url'] ?? '').toString();
  final asset = (best['assets'] as List? ?? const [])
      .whereType<Map>()
      .where((a) => a['name'].toString().endsWith(assetSuffix))
      .firstOrNull;
  return AppRelease(
    version: bestVersion,
    title: (best['name'] ?? best['tag_name']).toString(),
    notes: (best['body'] ?? '').toString().trim(),
    pageUrl: page,
    downloadUrl: asset?['browser_download_url']?.toString() ?? page,
    published: DateTime.tryParse((best['published_at'] ?? '').toString()),
  );
}

/// Asks GitHub; any failure (offline, rate limit) means no notice.
Future<AppRelease?> checkForUpdate({String current = appVersion}) async {
  if (current.isEmpty) return null;
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 8);
  try {
    final req = await client.getUrl(_releasesUrl);
    req.headers.set(HttpHeaders.acceptHeader, 'application/vnd.github+json');
    final res = await req.close();
    if (res.statusCode != 200) return null;
    final list = jsonDecode(await res.transform(utf8.decoder).join()) as List<dynamic>;
    final suffix = Platform.isAndroid ? '_Flutter_Android.apk' : Platform.isWindows ? '_Flutter_Windows.zip' : '\u0000';
    return newerRelease(list, current: current, assetSuffix: suffix);
  } catch (_) {
    return null;
  } finally {
    client.close(force: true);
  }
}
