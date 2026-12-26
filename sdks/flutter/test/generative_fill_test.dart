/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/ui/generative_fill.dart';
import 'package:oim_flutter/src/ui/grain.dart';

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

  Future<List<int>> pixels(Map gen, {ui.Image? grain}) async {
    final recorder = ui.PictureRecorder();
    GenerativeFillPainter(gen, 1, grain: grain).paint(Canvas(recorder), const Size(200, 200));
    final image = await recorder.endRecording().toImage(200, 200);
    return (await image.toByteData())!.buffer.asUint8List();
  }

  Map gen(String id, Map params, List<String> stops) =>
      {'generatorId': id, 'seed': 7, 'params': params, 'colors': {'mode': 'palette', 'stops': stops, 'background': '#ffffff'}};

  // SVG mixes a clear black and a white half way into a grey at half strength: 191 over white.
  test('a stop that fades brings its colour in', () async {
    final px = await pixels(gen('prism-bars', {'spread': 1}, ['#000000', for (var i = 0; i < 5; i++) '#ffffff']));
    final darkest = [for (var y = 0; y < 200; y++) px[(y * 200 + 8) * 4]].reduce((a, b) => a < b ? a : b);
    expect(darkest, closeTo(191, 4));
  });

  test('a blurred field reaches the frame', () async {
    final px = await pixels(gen('field-rings', {'blur': 80}, ['#000000', '#101010']));
    for (final i in [0, 199, 199 * 200, 200 * 200 - 1]) {
      expect(px[i * 4], lessThan(60), reason: 'pixel $i');
    }
  });

  test('film grain is laid over the generator that asks for it', () async {
    final dust = gen('polvo', {}, ['#808080', '#808080']);
    expect(await pixels(dust, grain: await generativeGrainTile), isNot(await pixels(dust)));
  });

  test('a hostile file neither throws nor asks for millions of cells', () {
    for (final id in ['low-poly-grid', 'hollowed-boxes']) {
      expect(generativeLayers(gen(id, {}, ['#000000']), 1, 100000)!.single.marks.length, 8 * 400 * 2);
    }
    expect(generativeLayers(gen('prism-bars', {'count': 'NaN'}, ['#000000']), 100, 100)!.single.marks.length, 12);
    for (final n in ['NaN', '1e999', double.infinity]) {
      expect(layerStackPaths(gen('stacked-waves', {'layers': n}, ['#000000']), 100, 100).length, 5);
    }
  });

  // packages/spec/generative-cases.json is what the web draws (core generative/cases.test.ts).
  final shared = jsonDecode(File('../../packages/spec/generative-cases.json').readAsStringSync()) as Map;
  final w = (shared['width'] as num).toDouble(), h = (shared['height'] as num).toDouble();
  final blends = {'screen': BlendMode.screen, 'soft-light': BlendMode.softLight, 'lighten': BlendMode.lighten};
  Color hex(Object? s, [num alpha = 1]) => Color(0xFF000000 | int.parse('$s'.substring(1), radix: 16)).withValues(alpha: alpha.toDouble());
  void same(Color? a, Color? b, String why) => expect(a?.toARGB32(), b?.toARGB32(), reason: why);
  for (final (n, Map c) in (shared['cases'] as List).cast<Map>().indexed) {
    final gen = c['config'] as Map;
    test('case $n: ${gen['generatorId']} draws what the web draws', () {
      final layers = generativeLayers(gen, w, h)!;
      expect(generativeGrain(gen), c['grain'] ?? 0);
      expect(layers.length, (c['layers'] as List).length);
      for (final (l, Map want) in (c['layers'] as List).cast<Map>().indexed) {
        final got = layers[l];
        expect(got.marks.length, want['count']);
        expect(got.blend, blends[want['blend']]);
        expect(got.opacity, want['opacity'] ?? 1);
        expect(got.blur, closeTo(want['blur'] ?? 0, 0.051));
        final marks = (want['marks'] as List).cast<Map>();
        for (final (i, m) in marks.indexed) {
          final g = got.marks[i < 5 ? i : got.marks.length - marks.length + i];
          final at = 'layer $l mark $i', b = g.toPath().getBounds(), box = (m['box'] as List).cast<num>();
          for (final (k, v) in [b.left, b.top, b.right, b.bottom].indexed) {
            expect(v, closeTo(box[k], 0.11), reason: '$at box $k');
          }
          expect(g.alpha, closeTo(m['alpha'] ?? 1, 1e-9), reason: at);
          same(g.stroke, m['stroke'] == null ? null : hex(m['stroke']), '$at stroke');
          expect(g.strokeWidth, m['strokeWidth'] ?? 0, reason: at);
          final fill = m['fill'];
          same(g.color, fill is String ? hex(fill) : null, '$at colour');
          expect(g.gradient == null, fill is! Map, reason: at);
          if (fill is Map) {
            expect(g.gradient!.radial, fill['kind'] == 'radial');
            expect([for (final v in g.gradient!.axis) (v * 100).round()], fill['axis'], reason: at);
            final stops = (fill['stops'] as List).cast<List>();
            expect(g.gradient!.stops.length, stops.length, reason: at);
            for (final (k, s) in stops.indexed) {
              expect(g.gradient!.stops[k].$1 * 100, closeTo(s[0] as num, 0.051), reason: '$at stop $k');
              same(g.gradient!.stops[k].$2, hex(s[1], s[2] as num), '$at stop $k');
            }
          }
        }
      }
    });
  }
}
