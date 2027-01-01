// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';

Uint8List _oim(Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta)))];
  final len = ByteData(4)..setUint32(0, body.length);
  return Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, ...len.buffer.asUint8List(), ...latin1.encode('tEXt'), ...body, 0, 0, 0, 0]);
}

void main() {
  testWidgets('a backdrop on an ellipse filters only inside the ellipse, not its whole box', (t) async {
    final meta = {
      'oim': '2.0',
      'canvas': {'width': 800, 'height': 600},
      'layers': [
        {'id': 'lens', 'type': 'shape', 'box': {'x': 100, 'y': 100, 'width': 240, 'height': 240},
         'geometry': {'kind': 'ellipse'}, 'effects': [{'kind': 'backdrop', 'preset': 'vintage'}]},
      ],
    };
    await t.pumpWidget(MaterialApp(home: SizedBox(width: 800, height: 600, child: OimPlayer(verifySignature: false, bytes: _oim(meta), showBaseImage: false))));
    await t.pump();
    final backdrop = find.byType(BackdropFilter);
    expect(backdrop, findsOneWidget);
    expect(find.ancestor(of: backdrop, matching: find.byType(ClipPath)), findsOneWidget);
  });

  /// The colour in the middle of a white page seen through [layer], which covers it.
  Future<List<int>> through(WidgetTester t, Map<String, dynamic> layer) async {
    final key = GlobalKey();
    final meta = {
      'oim': '2.0',
      'canvas': {'width': 100, 'height': 100, 'fills': [{'kind': 'color', 'value': '#ffffff'}]},
      'layers': [{'id': 'f', 'type': 'shape', 'geometry': {'kind': 'rect'}, 'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100}, ...layer}],
    };
    await t.pumpWidget(Directionality(
      textDirection: TextDirection.ltr,
      child: Center(child: RepaintBoundary(key: key, child: SizedBox(width: 100, height: 100, child: OimPlayer(verifySignature: false, bytes: _oim(meta), showBaseImage: false)))),
    ));
    await t.pump();
    return (await t.runAsync(() async {
      final image = await (key.currentContext!.findRenderObject() as RenderRepaintBoundary).toImage();
      final data = (await image.toByteData(format: ui.ImageByteFormat.rawRgba))!;
      return [for (var i = 0; i < 3; i++) data.getUint8((50 * 100 + 50) * 4 + i)];
    }))!;
  }

  testWidgets('a backdrop follows the round corners of its layer', (t) async {
    await through(t, {'corners': 20, 'effects': [{'kind': 'backdrop', 'blur': 4}]});
    final clip = t.widget<ClipRRect>(find.ancestor(of: find.byType(BackdropFilter), matching: find.byType(ClipRRect)).first);
    expect(clip.borderRadius, BorderRadius.circular(20));
  });

  testWidgets('a backdrop without a preset applies its own brightness', (t) async {
    final c = await through(t, {'effects': [{'kind': 'backdrop', 'brightness': 0.4}]});
    for (final v in c) {
      expect(v, closeTo(102, 2));
    }
  });

  testWidgets('a see-through layer filters that much less, also when it only blurs', (t) async {
    final c = await through(t, {'opacity': 0.5, 'effects': [{'kind': 'backdrop', 'brightness': 0.4}]});
    for (final v in c) {
      expect(v, closeTo(179, 2));
    }
    expect(backdropFilterOf(const {'backdropBlur': 4}, 1, opacity: 0.5).toString(), isNot(backdropFilterOf(const {'backdropBlur': 4}, 1).toString()));
  });

  testWidgets('a colour written as rgba() is painted', (t) async {
    final c = await through(t, {'fills': [{'kind': 'color', 'value': 'rgba(0, 0, 255, 0.5)'}]});
    expect(c[0], closeTo(127, 2));
    expect(c[2], 255);
  });

  test('parseCssColor reads rgb() and rgba(), and refuses a malformed one', () {
    expect(parseCssColor('rgba(16, 8, 10, 0.92)'), const Color.fromARGB(235, 16, 8, 10));
    expect(parseCssColor('rgb(300 0 0 / 50%)'), const Color.fromARGB(128, 255, 0, 0));
    for (final bad in ['rgba(1.2.3, 0, 0, 1)', 'rgba(1, 2)', 'rgb(a, b, c)']) {
      expect(parseCssColor(bad), isNull);
    }
  });
}
