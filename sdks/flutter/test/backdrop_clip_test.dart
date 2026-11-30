// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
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
}
