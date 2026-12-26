// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';
import 'package:oim_flutter/src/ui/keyframes.dart';

Uint8List _oim(Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta)))];
  final len = ByteData(4)..setUint32(0, body.length);
  return Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, ...len.buffer.asUint8List(), ...latin1.encode('tEXt'), ...body, 0, 0, 0, 0]);
}

/// A red square of 100 at (100, 100) of a white 300x300 canvas.
Map<String, dynamic> _red({num x = 100, num y = 100, num w = 100, Map<String, dynamic> more = const {}}) => {
      'id': 'a', 'type': 'shape', 'box': {'x': x, 'y': y, 'width': w, 'height': 100}, 'geometry': {'kind': 'rect'}, //
      'fills': [{'kind': 'color', 'value': '#ff0000'}], ...more,
    };

Map<String, dynamic> _doc(List<Object> layers) => {
      'oim': '2.0.0', 'canvas': {'width': 300, 'height': 300, 'fills': [{'kind': 'color', 'value': '#ffffff'}]}, 'languages': ['es'], 'layers': layers, //
    };

Map<String, dynamic> _styleOf(Map<String, dynamic> layer) =>
    ((normalizeV2Metadata(_doc([layer]))['slots'] as List).last as Map)['style'] as Map<String, dynamic>;

Map<String, dynamic> _track(String property, List<List<Object>> keys) => {
      'property': property,
      'keyframes': [for (final k in keys) {'t': k[0], 'v': k[1], if (k.length > 2) 'e': k[2]}],
    };

final _shot = GlobalKey();

/// Opens [layers] and lets [ms] of the animation go by.
Future<void> _open(WidgetTester t, List<Object> layers, {int ms = 0, bool still = false}) async {
  await t.pumpWidget(MaterialApp(
    home: Center(
      child: RepaintBoundary(
        key: _shot,
        child: SizedBox(width: 300, height: 300, child: OimPlayer(verifySignature: false, showBaseImage: false, bytes: _oim(_doc(layers)), disableAnimations: still)),
      ),
    ),
  ));
  await t.pump();
  for (var at = 0; at < ms; at += 10) {
    await t.pump(const Duration(milliseconds: 10));
  }
}

/// The colour on screen at (x, y) of the canvas, as rrggbb.
Future<String> _at(WidgetTester t, int x, int y) async => (await t.runAsync(() async {
      final image = await (_shot.currentContext!.findRenderObject() as RenderRepaintBoundary).toImage();
      final data = (await image.toByteData(format: ui.ImageByteFormat.rawRgba))!;
      return data.getUint32((y * 300 + x) * 4).toRadixString(16).padLeft(8, '0').substring(0, 6);
    }))!;

void main() {
  test('a preset on the layer comes in as on the web: 4 % of the canvas, ease-out', () {
    final a = _styleOf(_red(more: {'animations': [{'on': 'load', 'preset': 'slide-up', 'duration': 800}]}))['animation'] as Map;
    expect(a['keyframes'], [{'t': 0.0, 'o': 0, 'y': 12.0}, {'t': 0.8, 'o': 1, 'y': 0}]);
    expect([a['repeat'], a['easing'], a['duration']], ['once', 'ease-out', 0.8]);
  });

  test('without a target, a text comes in whole; with one, letter by letter', () {
    Map<String, dynamic> text(Map<String, dynamic> a) => _styleOf({
          'id': 't', 'type': 'text', 'box': {'x': 0, 'y': 0, 'width': 100, 'height': 40}, 'text': {'content': {'es': 'Hola'}}, 'animations': [a], //
        });
    final whole = text({'on': 'load', 'preset': 'slide-up', 'duration': 800});
    expect([whole['textAnimationType'], (whole['animation'] as Map)['keyframes'] is List], [null, true]);
    // `stagger` is in ms and wins; `params.speed` is in seconds.
    final units = text({'on': 'load', 'target': 'chars', 'preset': 'slide-up', 'duration': 0, 'stagger': 150, 'params': {'speed': 0.4}});
    expect([units['textAnimationType'], units['textAnimationSpeed'], units['animation']], ['slide-up', 0.15, null]);
    expect(text({'on': 'load', 'target': 'chars', 'preset': 'slide-up', 'duration': 0, 'params': {'speed': 1.2}})['textAnimationSpeed'], 1.2);
    final glitch = text({'on': 'load', 'target': 'chars', 'preset': 'glitch-slice', 'duration': 0, 'params': {'intensity': 20}});
    expect(glitch['textAnimationIntensity'], 20);
    expect(text({'on': 'hover', 'target': 'chars', 'preset': 'slide-up', 'duration': 0})['textAnimationType'], null);
  });

  test('tracks with different times: each keyframe states every property', () {
    final a = _styleOf(_red(more: {
      'animations': [{'on': 'load', 'duration': 1000, 'tracks': [_track('x', [[0, -80], [1, 0]]), _track('opacity', [[0, 0], [0.5, 1], [1, 1]])]}],
    }))['animation'] as Map;
    expect(a['keyframes'], [{'t': 0.0, 'x': -80, 'o': 0}, {'t': 0.5, 'x': -40.0, 'o': 1}, {'t': 1.0, 'x': 0, 'o': 1}]);
  });

  test('the easing of the animation shapes the whole lap, and may overshoot', () {
    const keys = [{'t': 0.0, 'x': 0}, {'t': 1.0, 'x': 100}];
    expect(sampleKeyframes(keys, 1, 0.5).x, closeTo(50, 0.01));
    expect(sampleKeyframes(keys, 1, 0.5, 'ease-in').x, closeTo(31.5, 1));
    expect(sampleKeyframes(keys, 1, 0.7, [0.34, 1.56, 0.64, 1]).x, greaterThan(100));
    // A crafted curve is no curve, or is kept within reason.
    for (final bad in [[0, double.infinity, 1, 1], [0, 'a', 1, 1], [0, 1]]) {
      expect(sampleKeyframes(keys, 1, 0.5, bad).x, closeTo(50, 0.01));
    }
    expect(sampleKeyframes(keys, 1, 0.5, [-3, 1e300, 7, -1e300]).x.abs(), lessThan(1001));
  });

  testWidgets('`enter` is how an action shows the layer: it does not play on load', (t) async {
    await _open(t, [_red(more: {'animations': [{'on': 'enter', 'preset': 'fade', 'duration': 1000}]})], ms: 100);
    expect(await _at(t, 150, 150), 'ff0000');
  });

  testWidgets('a hover waits for the pointer', (t) async {
    final layer = _red(more: {'animations': [{'on': 'hover', 'duration': 200, 'tracks': [_track('scale', [[0, 1], [1, 0.5]])]}]});
    await _open(t, [layer], ms: 1000);
    expect(await _at(t, 110, 110), 'ff0000');
    final mouse = await t.createGesture(kind: PointerDeviceKind.mouse);
    await mouse.addPointer(location: Offset.zero);
    await mouse.moveTo(t.getCenter(find.byType(OimPlayer)));
    await t.pump();
    for (var i = 0; i < 30; i++) {
      await t.pump(const Duration(milliseconds: 10));
    }
    expect([await _at(t, 110, 110), await _at(t, 150, 150)], ['ffffff', 'ff0000']);
    await mouse.moveTo(Offset.zero);
    await t.pump();
    await t.pump(const Duration(milliseconds: 300));
    expect(await _at(t, 110, 110), 'ff0000');
    await mouse.removePointer();
  });

  testWidgets("an animated opacity takes the place of the layer's own", (t) async {
    final layer = _red(more: {'opacity': 0.5, 'animations': [{'on': 'loop', 'duration': 1000, 'tracks': [_track('opacity', [[0, 1], [1, 1]])]}]});
    await _open(t, [layer], ms: 100);
    expect(await _at(t, 150, 150), 'ff0000');
  });

  Map<String, dynamic> group(List<Map<String, dynamic>> animations) => {
        'id': 'g', 'type': 'group', 'box': {'x': 0, 'y': 0, 'width': 200, 'height': 100}, 'animations': animations, //
        'children': [_red(x: 0, y: 0, w: 50)],
      };

  testWidgets('a group turns around its own centre', (t) async {
    await _open(t, [group([{'on': 'loop', 'duration': 4000, 'tracks': [_track('rotation', [[0, 0], [1, 360]])]}])], ms: 2000);
    // Half a turn: from the left end of the group to its right end.
    expect([await _at(t, 25, 50), await _at(t, 175, 50)], ['ffffff', 'ff0000']);
  });

  testWidgets('a group feels the pointer on its layers only', (t) async {
    await _open(t, [group([{'on': 'hover', 'duration': 200, 'tracks': [_track('x', [[0, 0], [1, 100]])]}])]);
    final mouse = await t.createGesture(kind: PointerDeviceKind.mouse);
    await mouse.addPointer(location: Offset.zero);
    await mouse.moveTo(t.getTopLeft(find.byType(OimPlayer)) + const Offset(250, 250));
    for (var i = 0; i < 30; i++) {
      await t.pump(const Duration(milliseconds: 10));
    }
    expect(await _at(t, 25, 50), 'ff0000');
    await mouse.moveTo(t.getTopLeft(find.byType(OimPlayer)) + const Offset(25, 50));
    for (var i = 0; i < 10; i++) {
      await t.pump(const Duration(milliseconds: 10));
    }
    expect(await _at(t, 5, 50), 'ffffff');
    await mouse.removePointer();
  });

  testWidgets('the typewriter shows its cursor, unless told not to', (t) async {
    Map<String, dynamic> typed(Map<String, dynamic> params) => {
          'id': 't', 'type': 'text', 'box': {'x': 0, 'y': 0, 'width': 200, 'height': 40}, 'text': {'content': {'es': 'Hola'}}, //
          'animations': [{'on': 'load', 'target': 'chars', 'preset': 'typewriter', 'duration': 0, 'params': params}],
        };
    await _open(t, [typed({})], ms: 100);
    expect(find.textContaining('|', findRichText: true), findsWidgets);
    await t.pumpWidget(const SizedBox());
    await _open(t, [typed({'cursor': false})], ms: 100);
    expect(find.textContaining('|', findRichText: true), findsNothing);
  });

  test("a figure's stroke stays inside its box, with round ends", () {
    final style = _styleOf({
      'id': 'e', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100}, 'geometry': {'kind': 'ellipse'}, //
      'strokes': [{'paint': {'kind': 'color', 'value': '#ff0000'}, 'width': 10}],
    });
    expect(style['strokeInside'], true);
    final painter = GeoShapePainter(svgPath: style['svgPath'] as String, borderColor: const Color(0xFFFF0000), borderWidth: 10, inside: true);
    expect(
      (Canvas canvas) => painter.paint(canvas, const Size(100, 100)),
      paints..something((method, args) {
        if (method != #drawPath) return false;
        final box = (args[0] as Path).getBounds(), paint = args[1] as Paint;
        return (box.left - 5).abs() < 0.01 && (box.right - 95).abs() < 0.01 && paint.strokeCap == StrokeCap.round && paint.strokeJoin == StrokeJoin.round;
      }),
    );
  });
}
