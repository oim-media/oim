// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/ui/color_util.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

void main() {
  test('a canvas image fill covers the whole of a tall canvas, not a square of its width', () {
    final out = normalizeV2Metadata({
      'oim': '2.0',
      'canvas': {'width': 1080, 'height': 1920, 'fills': [{'ref': 'bg'}, {'kind': 'color', 'value': '#FFFFFF'}]},
      'resources': {'bg': {'kind': 'image', 'src': 'data:image/png;base64,AAAA'}},
      'layers': [],
    });
    final bg = (out['slots'] as List).first as Map;
    final style = bg['style'] as Map;
    expect(style['fillImage'], 'data:image/png;base64,AAAA');
    // The player sizes a slot only from style width/height: without them the slot is unbounded and nothing lays out.
    expect([resolveCssUnit(style['width'], 1080, 1920), resolveCssUnit(style['height'], 1080, 1920)], [1080, 1920]);
  });
}
