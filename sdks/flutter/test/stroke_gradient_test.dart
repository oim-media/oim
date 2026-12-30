// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

Uint8List _oim(Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta)))];
  final len = ByteData(4)..setUint32(0, body.length);
  return Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, ...len.buffer.asUint8List(), ...latin1.encode('tEXt'), ...body, 0, 0, 0, 0]);
}

Map<String, dynamic> _paint(String type) => {
      'kind': 'gradient',
      'gradient': {'type': type, 'angle': 90, 'stops': [{'color': '#ff0000', 'at': 0}, {'color': '#0000ff', 'at': 1}]},
    };

Map<String, dynamic> _doc(Map<String, dynamic> geometry, Map<String, dynamic> paint, {num width = 10, List<dynamic>? fills}) => {
      'oim': '2.0.0',
      'canvas': {'width': 200, 'height': 200},
      'layers': [
        {
          'id': 's', 'type': 'shape', 'box': {'x': 50, 'y': 50, 'width': 100, 'height': 100},
          'geometry': geometry,
          if (fills != null) 'fills': fills,
          'strokes': [{'paint': paint, 'width': width}],
        },
      ],
    };

void main() {
  Object? gradientOf(Map<String, dynamic> paint, {num width = 10}) {
    final slots = normalizeV2Metadata(_doc({'kind': 'rect'}, paint, width: width))['slots'] as List;
    return ((slots.first as Map)['style'] as Map)['strokeGradient'];
  }

  test('the adapter reads the gradient of a stroke, not a conic one nor one with no width', () {
    expect(gradientOf(_paint('linear')), startsWith('linear-gradient(90deg'));
    expect(gradientOf(_paint('conic')), isNull);
    expect(gradientOf(_paint('linear'), width: 0), isNull);
    expect(gradientOf({'kind': 'color', 'value': '#ff0000'}), isNull);
  });

  for (final kind in ['rect', 'ellipse']) {
    testWidgets('a gradient stroke paints the outline of a shape ($kind) from side to side, over its fill', (t) async {
      final key = GlobalKey();
      final meta = _doc({'kind': kind}, _paint('linear'), fills: [{'kind': 'color', 'value': '#00ff00'}]);
      await t.binding.setSurfaceSize(const Size(200, 200));
      await t.pumpWidget(Directionality(
        textDirection: TextDirection.ltr,
        child: RepaintBoundary(key: key, child: SizedBox(width: 200, height: 200, child: OimPlayer(verifySignature: false, bytes: _oim(meta), showBaseImage: false))),
      ));
      await t.pump();
      await t.runAsync(() async {
        final img = await (key.currentContext!.findRenderObject() as RenderRepaintBoundary).toImage();
        final d = (await img.toByteData(format: ui.ImageByteFormat.rawRgba))!;
        List<int> at(int x) => [for (var c = 0; c < 4; c++) d.getUint8((100 * 200 + x) * 4 + c)];
        expect(at(52)[0], greaterThan(220), reason: 'red at the left edge: ${at(52)}');
        expect(at(147)[2], greaterThan(220), reason: 'blue at the right edge: ${at(147)}');
        expect(at(100), [0, 255, 0, 255], reason: 'the fill is left alone');
      });
      await t.binding.setSurfaceSize(null);
    });
  }
}
