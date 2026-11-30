// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

void main() {
  test('a pattern fill keeps the tile the file carries instead of a regenerated layout', () {
    final out = normalizeV2Metadata({
      'oim': '2.0',
      'canvas': {'width': 800, 'height': 600},
      'layers': [
        {
          'id': 'p',
          'type': 'shape',
          'box': {'x': 0, 'y': 0, 'width': 800, 'height': 600},
          'fills': [
            {
              'kind': 'pattern',
              'pattern': {
                'preset': 'stars',
                'colors': ['#1d4ed8'],
                'tile': {
                  'viewBox': [0, 0, 160, 160],
                  'paths': [
                    {'d': 'M0 0H160V160H0Z', 'fill': '#fde68a'},
                    {'d': 'M12 2L22 9Z', 'fill': '#1d4ed8', 'transform': [1.2, 0, 0, 1.2, 5.6, -34.4]},
                  ],
                },
              },
            },
          ],
        },
      ],
    });
    final slot = (out['slots'] as List).firstWhere((s) => s['id'] == 'p') as Map;
    final svg = (slot['style'] as Map)['svgRawXml'] as String;
    expect(svg, contains('viewBox="0 0 160 160"'));
    expect(svg, contains('<path d="M0 0H160V160H0Z" fill="#fde68a"/>'));
    expect(svg, contains('<path d="M12 2L22 9Z" fill="#1d4ed8" transform="matrix(1.2 0 0 1.2 5.6 -34.4)"/>'));
  });
}
