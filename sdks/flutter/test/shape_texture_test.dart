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

void main() {
  // Golden Harvest's drop: its texture belongs on the shape, not on the box around it.
  testWidgets('a texture on a drop shape leaves the corners of its box transparent', (t) async {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
    final meta = {
      'oim': '2.0', 'canvas': {'width': 200, 'height': 200},
      'resources': {'r': {'kind': 'image', 'src': png}},
      'layers': [
        {'id': 'd', 'type': 'shape', 'box': {'x': 20, 'y': 20, 'width': 160, 'height': 160}, 'geometry': {'kind': 'preset', 'name': 'drop'}, 'fills': [{'ref': 'r'}],
         'effects': [{'blend': 'multiply', 'intensity': 24, 'kind': 'texture', 'preset': 'rough-canvas', 'scale': 1.2}]},
      ],
    };
    final key = GlobalKey();
    await t.pumpWidget(MaterialApp(home: Center(child: RepaintBoundary(key: key, child: SizedBox(width: 200, height: 200, child: OimPlayer(verifySignature: false, bytes: _oim(meta), showBaseImage: false))))));
    await t.runAsync(() => Future<void>.delayed(const Duration(seconds: 2)));
    await t.pumpAndSettle();
    final image = await t.runAsync(() => (key.currentContext!.findRenderObject() as RenderRepaintBoundary).toImage());
    final b = (await t.runAsync(() => image!.toByteData(format: ui.ImageByteFormat.rawRgba)))!;
    expect(b.getUint8((24 * 200 + 24) * 4 + 3), 0);
  });
}
