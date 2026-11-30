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

// A PNG signature plus an OIM_Data tEXt chunk of raw-deflated JSON: all the extractor needs.
Uint8List _oim(Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta)))];
  final len = ByteData(4)..setUint32(0, body.length);
  return Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, ...len.buffer.asUint8List(), ...latin1.encode('tEXt'), ...body, 0, 0, 0, 0]);
}

// A 200 px canvas painted 1:1: a black layer under a white texture at full opacity.
Future<int Function(int, int)> _render(WidgetTester t, Map<String, dynamic> texture, {bool onCanvas = false}) async {
  final fills = [{'kind': 'color', 'value': '#000000'}, {'kind': 'texture', 'opacity': 1, 'texture': texture}];
  final meta = {
    'oim': '2.0',
    'canvas': {'width': 200, 'height': 200, if (onCanvas) 'fills': fills},
    'layers': [if (!onCanvas) {'id': 's', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 200, 'height': 200}, 'geometry': {'kind': 'rect'}, 'fills': fills}],
  };
  final key = GlobalKey();
  await t.runAsync(() => t.pumpWidget(MaterialApp(home: Center(child: RepaintBoundary(key: key, child: SizedBox(width: 200, height: 200, child: OimPlayer(verifySignature: false, bytes: _oim(meta), showBaseImage: false)))))));
  await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 500)));
  await t.pumpAndSettle();
  await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 500)));
  await t.pumpAndSettle();
  final image = await t.runAsync(() => (key.currentContext!.findRenderObject() as RenderRepaintBoundary).toImage());
  final b = (await t.runAsync(() => image!.toByteData(format: ui.ImageByteFormat.rawRgba)))!;
  t.takeException();
  return (x, y) => b.getUint8((y * 200 + x) * 4); // red channel
}

void main() {
  // core texture-css: a dot of radius `thickness` in the centre of each `size` tile.
  testWidgets('dots: one dot per tile, centred', (t) async {
    final px = await _render(t, {'type': 'dots', 'color': '#FFFFFF', 'size': 20, 'thickness': 3});
    expect(px(10, 10), greaterThan(200));
    expect(px(30, 50), greaterThan(200));
    expect(px(0, 0), lessThan(40));
    expect(px(20, 10), lessThan(40));
  });

  // repeating-linear-gradient(180deg, c 0 1px, transparent 1px 20px): a horizontal line every 20 px from the top.
  testWidgets('lines at 0 degrees are horizontal, every size px', (t) async {
    final px = await _render(t, {'type': 'lineas', 'color': '#FFFFFF', 'size': 20, 'thickness': 2, 'angle': 0}, onCanvas: true);
    expect(px(50, 0), greaterThan(200));
    expect(px(50, 20), greaterThan(200));
    expect(px(50, 10), lessThan(40));
  });

  testWidgets('crossed lines draw the grid', (t) async {
    final px = await _render(t, {'type': 'lineas', 'color': '#FFFFFF', 'size': 20, 'thickness': 2, 'angle': 0, 'crossed': true}, onCanvas: true);
    expect(px(10, 20), greaterThan(200));
    expect(px(0, 10), greaterThan(200));
    expect(px(10, 10), lessThan(40));
  });

  testWidgets('rings around the centre', (t) async {
    final px = await _render(t, {'type': 'rings', 'color': '#FFFFFF', 'size': 20, 'thickness': 2});
    expect(px(100 + 19, 100), greaterThan(150));
    expect(px(100 + 10, 100), lessThan(40));
  });

  testWidgets('grain speckles the layer', (t) async {
    final px = await _render(t, {'type': 'grano', 'color': '#FFFFFF'});
    final values = {for (var x = 0; x < 64; x++) px(x, 40)};
    expect(values.length, greaterThan(5));
  });
}
