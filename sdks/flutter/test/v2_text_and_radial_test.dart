// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/ui/css_gradient.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

Map _slot(Map layer) {
  final out = normalizeV2Metadata({'oim': '2.0', 'canvas': {'width': 1000, 'height': 1000}, 'layers': [layer]});
  return (out['slots'] as List).cast<Map>().firstWhere((s) => s['id'] == layer['id'])['style'] as Map;
}

void main() {
  test('2.0 letterSpacing is in design pixels, not em', () {
    final style = _slot({'id': 't', 'type': 'text', 'box': {'x': 0, 'y': 0}, 'text': {'content': {'en': '48,213'}, 'font': {'size': 250}, 'letterSpacing': -6}});
    expect(style['letterSpacing'], '-0.6cqw');
  });

  test('a 2.0 radial gradient is the box-shaped ellipse CSS draws, not a circle', () {
    final style = _slot({'id': 'f', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 1600, 'height': 1100}, 'fills': [
      {'kind': 'gradient', 'gradient': {'type': 'radial', 'stops': [{'at': 0, 'color': '#FFFFFF'}, {'at': 1, 'color': '#000000'}]}},
    ]});
    final css = style['fillGradient'] as String;
    expect(css.contains('circle'), isFalse);
    final g = parseCssGradient(css, const Size(1600, 1100)) as RadialGradient;
    // Stretched along the long side: a point at the box's right edge is as far as one at its bottom edge.
    final m = g.transform!.transform(const Rect.fromLTWH(0, 0, 1600, 1100))!;
    expect(m.storage[0], closeTo(1600 / 1100, 1e-9));
    expect(m.storage[5], 1.0);
  });
}
