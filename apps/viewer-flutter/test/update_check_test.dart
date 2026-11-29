// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter_test/flutter_test.dart';
import 'package:oim_viewer_flutter/update_check.dart';

Map<String, dynamic> rel(String tag, {bool pre = false, List<String> assets = const []}) => {
      'tag_name': tag,
      'prerelease': pre,
      'draft': false,
      'html_url': 'https://github.com/oim-media/oim/releases/tag/$tag',
      'published_at': '2026-11-28T04:42:54Z',
      'name': 'OIM $tag',
      'body': '- one\n- two',
      'assets': [for (final a in assets) {'name': a, 'browser_download_url': 'https://dl/$a'}],
    };

void main() {
  test('versions compare by number, not by text', () {
    expect(isNewer('1.36.10', '1.36.9'), isTrue);
    expect(isNewer('1.36.9', '1.36.9'), isFalse);
    expect(isNewer('1.35.20', '1.36.0'), isFalse);
    expect(isNewer('2.0.0', '1.99.99'), isTrue);
  });

  test('the newest app release wins; SDK tags, pre-releases and older ones are skipped', () {
    final found = newerRelease([
      rel('oim_flutter-v1.40.0'),
      rel('v1.38.0', pre: true),
      rel('v1.36.8'),
      rel('v1.37.1', assets: ['OIM.Viewer_1.37.1_Flutter_Android.apk', 'OIM.Viewer_1.37.1_Native_Android.apk']),
    ], current: '1.36.9', assetSuffix: '_Flutter_Android.apk');
    expect(found?.version, '1.37.1');
    expect(found?.downloadUrl, 'https://dl/OIM.Viewer_1.37.1_Flutter_Android.apk');
    expect(found?.notes, '- one\n- two');
  });

  test('no newer release, or no known version of this build, shows nothing', () {
    expect(newerRelease([rel('v1.36.9')], current: '1.36.9', assetSuffix: '.apk'), isNull);
    expect(newerRelease([rel('v9.0.0')], current: '', assetSuffix: '.apk'), isNull);
  });

  test('without a file for this platform the download opens the release page', () {
    final found = newerRelease([rel('v1.37.0')], current: '1.36.9', assetSuffix: '.apk');
    expect(found?.downloadUrl, found?.pageUrl);
  });
}
