// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:ui' as ui;
import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/ui/grain.dart';
import 'package:oim_flutter/src/ui/texture.dart';

// The engine reads decoded pixels as premultiplied: a straight white at low alpha
// would be stored brighter than opaque and paint the texture far too light.
Future<void> _expectPremultiplied(WidgetTester t, Future<ui.Image> Function() tile) async {
  final img = await t.runAsync(tile);
  final b = (await t.runAsync(() => img!.toByteData(format: ui.ImageByteFormat.rawRgba)))!.buffer.asUint8List();
  var bad = 0;
  for (var i = 0; i < b.length; i += 4) {
    if (b[i] > b[i + 3] + 1 || b[i + 1] > b[i + 3] + 1 || b[i + 2] > b[i + 3] + 1) bad++;
  }
  expect(bad, 0);
}

void main() {
  testWidgets('a noise texture tile is stored premultiplied', (t) async {
    await _expectPremultiplied(t, () => textureTile('rough-canvas', const Color(0xFFFFFFFF), 0.3, 64)!);
  });

  testWidgets('the grain tile is stored premultiplied', (t) async {
    await _expectPremultiplied(t, () => grainTile(20, 1));
  });
}
