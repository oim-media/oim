// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:ui' as ui;

import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/ui/infinite_parallax.dart';
import 'package:oim_flutter/src/ui/patterns.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

/// Alpha at the centre and near the edge of one figure drawn at (80, 80), scale 1.
Future<(int, int)> alphas(WidgetTester t, String figure) async {
  final image = paintPatternTile([PatternFigure(figure, 80, 80, 1, 0, '#FFFFFF')], const Color(0x00000000), 160);
  final bytes = (await t.runAsync(() => image.toByteData(format: ui.ImageByteFormat.rawRgba)))!;
  int at(int x, int y) => bytes.getUint8((y * 160 + x) * 4 + 3);
  return (at(80, 80), at(72, 80));
}

void main() {
  testWidgets('an outline icon keeps the paint its root states', (t) async {
    const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4H20V20H4Z"/></svg>';
    expect(await alphas(t, icon), (0, 255));
  });

  testWidgets('a figure is outlined only when it states a stroke, as on the web', (t) async {
    // The ring of `bubbles` has a width but no stroke: at (72, 80) the web draws nothing.
    expect(await alphas(t, 'bubbles'), (0, 0));
    expect(await alphas(t, '<svg viewBox="0 0 24 24" fill="none" stroke-width="2"><path d="M4 4H20V20H4Z"/></svg>'), (0, 0));
    // A stroke without a width is 1 unit wide, SVG's own default.
    expect((await alphas(t, '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 4H20V20H4Z"/></svg>')).$2, greaterThan(0));
    expect((await alphas(t, 'zigzags')).$1, greaterThan(0));
  });

  testWidgets('another viewBox is fitted in the 24-unit box', (t) async {
    // A square over the left half of a 256 box: it ends at the figure's centre.
    const icon = '<svg viewBox="0 0 256 256"><path fill="currentColor" d="M0 0H120V256H0Z"/></svg>';
    expect(await alphas(t, icon), (0, 255));
  });

  test('a 2.0 pattern keeps its figures, amounts, spread and motion', () {
    final out = normalizeV2Metadata({
      'oim': '2.0.0-draft.1',
      'canvas': {'width': 800, 'height': 600},
      'languages': ['es'],
      'layers': [
        {
          'id': 'effect', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 800, 'height': 600},
          'fills': [
            {'kind': 'pattern', 'pattern': {'svgs': ['stars', 'heart'], 'counts': [8, 4], 'sizes': [1, 2], 'dispersions': [1, 0.5], 'spread': 3, 'motion': {'direction': 'down', 'period': 10}}},
          ],
        },
      ],
    });
    final style = ((out['slots'] as List).first as Map<String, dynamic>)['style'] as Map<String, dynamic>;
    expect(hasPattern(style), isTrue);
    expect(style, containsPair('fillPatternSvgs', ['stars', 'heart']));
    expect(style, containsPair('fillPatternCounts', [8, 4]));
    expect(style, containsPair('fillPatternSizes', [1, 2]));
    expect(style, containsPair('fillPatternDispersions', [1, 0.5]));
    expect(style, containsPair('fillPatternDirection', 'down'));
    expect(style, containsPair('fillPatternSpeed', 10));
    expect(patternSpread(style), 3);
    expect(patternSpread({...style, 'fillPatternCounts': [60, 60], 'fillPatternSpread': 4}), 2);
    expect(patternSpread({'fillPatternType': 'stars'}), 1);
  });

  test('a 2.0 loop moves its layer, not only clips it', () {
    final out = normalizeV2Metadata({
      'oim': '2.0.0-draft.1',
      'canvas': {'width': 800, 'height': 600},
      'languages': ['es'],
      'layers': [
        {'id': 'snow', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 800, 'height': 600}, 'motion': {'loop': {'speedPxSec': 40, 'direction': 'top_to_bottom'}}},
      ],
    });
    final slot = (out['slots'] as List).first as Map<String, dynamic>;
    final cfg = parseInfiniteParallax(slot, slot['style'] as Map<String, dynamic>)!;
    expect((cfg.speedPxSec, cfg.direction, cfg.mirror), (40.0, 'top_to_bottom', true));
  });
}
