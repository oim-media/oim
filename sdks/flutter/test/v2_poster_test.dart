// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';

Uint8List _oim(Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta)))];
  final len = ByteData(4)..setUint32(0, body.length);
  return Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, ...len.buffer.asUint8List(), ...latin1.encode('tEXt'), ...body, 0, 0, 0, 0]);
}

Future<int> _pngs(WidgetTester t, List<Map<String, dynamic>> layers) async {
  final meta = {'oim': '2.0', 'canvas': {'width': 200, 'height': 200}, 'layers': layers};
  await t.pumpWidget(Directionality(textDirection: TextDirection.ltr, child: SizedBox(width: 200, height: 200, child: OimPlayer(verifySignature: false, bytes: _oim(meta)))));
  await t.pump();
  final n = find.byType(Image).evaluate().length;
  t.takeException(); // the stub PNG has no pixels to decode
  return n;
}

void main() {
  // Web: a 2.0 PNG without an `oim:base` layer is a poster, faded out once the layers paint.
  // Kept underneath, its baked text shows through and doubles the live text.
  testWidgets('a 2.0 file without a base layer does not paint its PNG under the layers', (t) async {
    expect(await _pngs(t, []), 0);
  });

  testWidgets('a 2.0 file with an oim:base layer still paints its PNG', (t) async {
    expect(await _pngs(t, [{'id': 'b', 'type': 'image', 'box': {'x': 0, 'y': 0, 'width': 200, 'height': 200}, 'image': {'src': 'oim:base'}}]), 1);
  });
}
