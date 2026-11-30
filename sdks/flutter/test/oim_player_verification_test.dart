/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';
import 'package:path/path.dart' as p;

/// The signed vector with its document swapped, so the PNG stays a real image.
Uint8List _withMeta(Uint8List png, Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta)))];
  final out = BytesBuilder()..add(png.sublist(0, 8));
  final data = ByteData.sublistView(png);
  for (var i = 8; i < png.length;) {
    final n = data.getUint32(i);
    final type = latin1.decode(png.sublist(i + 4, i + 8));
    if (type == 'IEND') {
      out
        ..add((ByteData(4)..setUint32(0, body.length)).buffer.asUint8List())
        ..add(latin1.encode('tEXt'))
        ..add(body)
        ..add([0, 0, 0, 0]);
    }
    if (type != 'zTXt' && type != 'tEXt') out.add(png.sublist(i, i + 12 + n));
    i += 12 + n;
  }
  return out.toBytes();
}

void main() {
  final signed = File(p.normalize(p.join(Directory.current.path, '..', '..', 'packages', 'spec', 'vectors-2', 'frame-shapes.oim.png')))
      .readAsBytesSync();
  final meta = extractOIM(signed).metadata;

  Future<(OimSecurityStatus?, Object?)> pump(WidgetTester t, Uint8List bytes) async {
    OimSecurityStatus? status;
    Object? error;
    await t.pumpWidget(MaterialApp(
      home: SizedBox(
        width: 800,
        height: 600,
        child: OimPlayer(
          bytes: bytes,
          onSecurityStatus: (s) => status = s,
          errorBuilder: (_, e) {
            error = e;
            return const SizedBox();
          },
        ),
      ),
    ));
    await t.pump();
    return (status, error);
  }

  testWidgets('a signed file paints its layers', (t) async {
    final (status, error) = await pump(t, signed);
    expect(status, anyOf(OimSecurityStatus.verified, OimSecurityStatus.verifiedAuthorless));
    expect(error, isNull);
    expect(find.byType(CustomPaint), findsWidgets);
  });

  testWidgets('an altered file is refused', (t) async {
    final (status, error) = await pump(t, _withMeta(signed, {...meta, 'name': 'altered'}));
    expect(status, OimSecurityStatus.invalidSignature);
    expect(error, isA<OimRefusedException>());
  });

  testWidgets('an unsigned file shows only its PNG', (t) async {
    final unsigned = {...meta}..remove('signature');
    final (status, error) = await pump(t, _withMeta(signed, unsigned));
    expect(status, OimSecurityStatus.unsigned);
    expect(error, isNull);
    expect(find.byType(Image), findsOneWidget);
    expect(find.byWidgetPredicate((w) => w is CustomPaint && w.painter is GeoShapePainter), findsNothing);
  });
}
