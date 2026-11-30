/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';
import 'package:oim_flutter/src/ui/keyframes.dart';

Uint8List _oim(Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta)))];
  final len = ByteData(4)..setUint32(0, body.length);
  return Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, ...len.buffer.asUint8List(), ...latin1.encode('tEXt'), ...body, 0, 0, 0, 0]);
}

double _len(Path p) => p.computeMetrics().fold(0.0, (a, m) => a + m.length);

void main() {
  final line = Path()
    ..moveTo(0, 0)
    ..lineTo(100, 0);

  test('a trim keeps that share of the total length, across contours', () {
    final pieces = strokePieces(line, start: 0.2, end: 0.7);
    expect(pieces, hasLength(1));
    expect(_len(pieces.single), closeTo(50, 0.01));
    expect(pieces.single.getBounds().left, closeTo(20, 0.01));
    final two = Path()..addPath(line, Offset.zero)..addPath(line, const Offset(0, 10));
    // 200 long: 0.25..0.75 is the second half of the first line and the first half of the second.
    expect(strokePieces(two, start: 0.25, end: 0.75).map(_len), [closeTo(50, 0.01), closeTo(50, 0.01)]);
  });

  test('a trimmed dashed stroke keeps its dashes inside the trimmed share', () {
    final pieces = strokePieces(line, start: 0.2, end: 0.7, dash: 10, gap: 5);
    // Dashes at 0,15,30,45,60,75…: cut to 20..70 → 20-25, 30-40, 45-55, 60-70.
    expect(pieces.map(_len), [closeTo(5, 0.01), closeTo(10, 0.01), closeTo(10, 0.01), closeTo(10, 0.01)]);
    expect(strokePieces(line, start: 0.5, end: 0.5), isEmpty);
  });

  test('the adapter reads geometry.trim and trim tracks by their schema names', () {
    final n = normalizeV2Metadata({
      'oim': '2.0.0',
      'canvas': {'width': 100, 'height': 100},
      'layers': [
        {
          'id': 's', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 10, 'height': 10},
          'geometry': {'kind': 'rect', 'trim': {'start': 0.1, 'end': 0.6}},
          'animations': [
            {'on': 'load', 'duration': 1000, 'tracks': [
              {'property': 'trimEnd', 'keyframes': [{'t': 0, 'v': 0}, {'t': 1, 'v': 1}]},
              {'property': 'opacity', 'keyframes': [{'t': 0, 'v': 0}, {'t': 1, 'v': 1}]},
            ]},
          ],
        },
      ],
    });
    final style = ((n['slots'] as List).first as Map)['style'] as Map<String, dynamic>;
    expect([style['trimStart'], style['trimEnd']], [0.1, 0.6]);
    final frames = ((style['animation'] as Map)['keyframes'] as List).cast<Map<String, dynamic>>();
    expect(frames.map((f) => f['te']), [0, 1]);
    expect(frames.map((f) => f['o']), [0, 1]);
    final mid = sampleKeyframes(frames, 1, 0.5);
    expect(mid.te, closeTo(0.5, 0.001));
    expect(mid.ts, isNull);
  });

  testWidgets('a trimmed rectangle and a trimmed figure carry their trim to the painter', (t) async {
    Map<String, dynamic> doc(Map<String, dynamic> geometry) => {
          'oim': '2.0.0',
          'canvas': {'width': 100, 'height': 100},
          'languages': ['en'],
          'layers': [
            {'id': 's', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 50, 'height': 50}, 'geometry': geometry,
             'strokes': [{'paint': {'kind': 'color', 'value': '#ff0000'}, 'width': 4}]},
          ],
        };
    Iterable<CustomPainter> painters() => t.widgetList<CustomPaint>(find.byType(CustomPaint)).map((w) => w.painter).whereType<CustomPainter>();
    Future<void> pump(Map<String, dynamic> d) async {
      await t.pumpWidget(MaterialApp(home: SizedBox(width: 100, height: 100, child: OimPlayer(verifySignature: false, showBaseImage: false, bytes: _oim(d)))));
      await t.pump();
    }

    await pump(doc({'kind': 'ellipse', 'trim': {'end': 0.4}}));
    final geo = painters().whereType<GeoShapePainter>().single;
    expect([geo.trimStart, geo.trimEnd], [0, 0.4]);

    await pump(doc({'kind': 'rect', 'trim': {'start': 0.3}}));
    expect(painters().where((p) => p.runtimeType.toString() == '_OutlinePainter'), hasLength(1));

    await pump(doc({'kind': 'rect'}));
    expect(painters().where((p) => p.runtimeType.toString() == '_OutlinePainter'), isEmpty);
  });
}
