// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';
import 'package:oim_flutter/src/ui/text_animation.dart';

Uint8List _oim(Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta)))];
  final len = ByteData(4)..setUint32(0, body.length);
  return Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, ...len.buffer.asUint8List(), ...latin1.encode('tEXt'), ...body, 0, 0, 0, 0]);
}

void main() {
  testWidgets('a text taller than its box keeps its lines and overflows it above and below by the same', (t) async {
    await t.pumpWidget(Directionality(
      textDirection: TextDirection.ltr,
      child: Align(alignment: Alignment.topLeft, child: SizedBox(width: 300, height: 300, child: OimPlayer(verifySignature: false, showBaseImage: false, bytes: _oim({
        'oim': '2.0', 'languages': ['es'],
        'canvas': {'width': 300, 'height': 300},
        'layers': [{
          'id': 'a', 'type': 'text', 'box': {'x': 50, 'y': 130, 'width': 200, 'height': 40},
          'text': {'content': {'es': 'H\nH\nH'}, 'font': {'family': 'Ahem', 'size': 40}},
        }],
      })))),
    ));
    await t.pump();
    final text = t.getRect(find.byWidgetPredicate((w) => w is RichText && w.text.toPlainText().startsWith('H')));
    expect(text.height, greaterThan(110));
    expect(text.center.dy, closeTo(150, 1));
  });

  testWidgets('a line that is all marked keeps the line height of the text', (t) async {
    const plain = TextStyle(fontSize: 100, height: 0.8, leadingDistribution: TextLeadingDistribution.even);
    final marks = {'m': {'color': '#ff0000'}};
    Future<double> second(String text) async {
      await t.pumpWidget(Directionality(textDirection: TextDirection.ltr, child: markedText(text, marks, plain, null, (s) => s)));
      final p = t.renderObject<RenderParagraph>(find.byType(RichText));
      return p.getBoxesForSelection(const TextSelection(baseOffset: 2, extentOffset: 3)).single.top;
    }

    expect(await second('H\n{m}H{/m}'), closeTo(await second('H\nH'), 0.1));
  });
}
