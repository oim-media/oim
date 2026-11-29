/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/ui/generative_fill.dart';

void main() {
  test('Mulberry32 draws the same numbers as the core rng', () {
    final r = Mulberry32(7);
    expect([r.next(), r.next(), r.next()], [0.011704753153026104, 0.06195825757458806, 0.97690763277933]);
  });

  test('stacked waves paint one path per layer, lighter to darker', () {
    final gen = {
      'generatorId': 'stacked-waves', 'seed': 7,
      'params': {'layers': 5, 'frequency': 4},
      'colors': {'mode': 'monochrome', 'stops': ['#3b82f6', '#0f172a']},
    };
    final out = layerStackPaths(gen, 260, 120);
    expect(out.length, 5);
    expect(out.first.$2, const Color(0xFF3B82F6));
    expect(out.last.$2, const Color(0xFF0F172A));
    expect(out.first.$1.getBounds().bottom, closeTo(121, 0.01));
  });

  // Expected values from @oim-media/core renderGenerativeSVG(malla-suave, seed 7, 100x150).
  test('malla-suave matches the core mesh and soft-light radial', () {
    final gen = {
      'generatorId': 'malla-suave', 'seed': 7,
      'colors': {'mode': 'monochrome', 'stops': ['#ff0000', '#0000ff']},
    };
    final layers = generativeLayers(gen, 100, 150)!;
    expect(layers.length, 2);
    final mesh = layers[0];
    expect(mesh.marks.length, 108);
    expect(mesh.marks[1].color, const Color(0xFFFD0B0F));
    expect(mesh.marks[1].points[1].dx, closeTo(12.597539609608551, 1e-6));
    expect(mesh.marks[1].points[1].dy, closeTo(13.016318813121568, 1e-6));
    final radial = layers[1];
    expect(radial.blend, BlendMode.softLight);
    expect(radial.opacity, 0.7);
    expect(radial.marks.length, 16);
    expect(radial.marks.first.points.first.dx, closeTo(143.171117141379, 1e-6));
    expect(radial.marks.last.points.first.dx, closeTo(53.46842678737489, 1e-6));
    expect(radial.marks.last.color, const Color(0xFFF02935));
    expect(radial.marks.first.alpha, 0.85);
    expect(generativeLayers({'generatorId': 'stacked-waves'}, 100, 150), isNull);
  });
}
