// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

void main() {
  test('a font size with per-language modes keeps its value and each mode', () {
    final out = normalizeV2Metadata({
      'oim': '2.0',
      'canvas': {'width': 1000, 'height': 1000},
      'layers': [
        {'id': 't', 'type': 'text', 'box': {'x': 0, 'y': 0}, 'text': {
          'content': {'es': 'Hola'},
          'font': {'size': {'value': 120, 'modes': {'de': 98}}},
        }},
      ],
    });
    final t = (out['slots'] as List).cast<Map>().firstWhere((s) => s['id'] == 't');
    final style = t['style'] as Map;
    expect(style['fontSize'], '12.0cqw');
    expect((style['fontSizeModes'] as Map)['de'], '9.8cqw');
  });

  test('v2 media filters are factors; the player reads 1.x percentages', () {
    final out = normalizeV2Metadata({
      'oim': '2.0',
      'canvas': {'width': 100, 'height': 100},
            'layers': [{'id': 'i', 'type': 'image', 'box': {'x': 0, 'y': 0, 'width': 10, 'height': 10}, 'image': {'src': 'data:image/png;base64,AAAA', 'filters': {'contrast': 1.08, 'brightness': 0.9, 'saturate': 1.5}}}],
    });
    final style = (out['slots'] as List).cast<Map>().firstWhere((s) => s['id'] == 'i')['style'] as Map;
    expect(style['filterContrast'], closeTo(108, 1e-9));
    expect(style['filterBrightness'], closeTo(90, 1e-9));
    expect(style['filterSaturate'], closeTo(150, 1e-9));
  });
}
