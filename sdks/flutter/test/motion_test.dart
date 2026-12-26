// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter/gestures.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/ui/motion.dart';

const _key = Key('box');

Widget _host(Map<String, dynamic> anim, {bool disable = false, int plays = 0, double unit = 1}) => Directionality(
      textDirection: TextDirection.ltr,
      child: Center(
        child: OimMotion(
          animation: anim,
          disableAnimations: disable,
          playCount: plays,
          unit: unit,
          child: const SizedBox(key: _key, width: 20, height: 20),
        ),
      ),
    );

/// The matrix of the motion `Transform` closest to the box.
Matrix4 _matrix(WidgetTester t) =>
    t.widget<Transform>(find.ancestor(of: find.byKey(_key), matching: find.byType(Transform)).first).transform;

void main() {
  testWidgets('keyframes move the layer with the controller', (t) async {
    await t.pumpWidget(_host({
      'duration': 2,
      'keyframes': [
        {'t': 0, 'x': 0},
        {'t': 2, 'x': 100},
      ],
    }));
    await t.pump(const Duration(seconds: 1));
    expect(_matrix(t).getTranslation().x, closeTo(50, 0.5));
  });

  testWidgets('keyframes move in design pixels, a named loop in screen pixels', (t) async {
    await t.pumpWidget(_host({
      'duration': 2,
      'keyframes': [
        {'t': 0, 'x': 100},
        {'t': 2, 'x': 100},
      ],
    }, unit: 0.5));
    expect(_matrix(t).getTranslation().x, closeTo(50, 0.01));
    await t.pumpWidget(const SizedBox());
    await t.pumpWidget(_host({'loop': 'float'}, unit: 0.5));
    await t.pump();
    await t.pump(const Duration(milliseconds: 1500));
    expect(_matrix(t).getTranslation().y, closeTo(-6, 0.01));
  });

  testWidgets('trigger "action" rests on the first keyframe', (t) async {
    await t.pumpWidget(_host({
      'duration': 2,
      'trigger': 'action',
      'keyframes': [
        {'t': 0, 'x': 30},
        {'t': 2, 'x': 100},
      ],
    }));
    await t.pump(const Duration(seconds: 5));
    expect(_matrix(t).getTranslation().x, closeTo(30, 0.01));
    expect(t.hasRunningAnimations, isFalse);
  });

  testWidgets('disableAnimations: nothing moves and no ticker runs', (t) async {
    await t.pumpWidget(_host({
      'loop': 'spin',
      'hover': 'grow',
      'keyframes': [
        {'t': 0, 'x': 0},
        {'t': 2, 'x': 100},
      ],
    }, disable: true));
    await t.pump(const Duration(seconds: 1));
    expect(find.ancestor(of: find.byKey(_key), matching: find.byType(Transform)), findsNothing);
    expect(t.hasRunningAnimations, isFalse);
  });

  testWidgets('a layer comes in and then loops: the loop waits without hiding the entrance', (t) async {
    const both = {
      'duration': 1.0,
      'repeat': 'once',
      'keyframes': [
        {'t': 0, 'y': 100, 'x': 0},
        {'t': 1, 'y': 0, 'x': 0},
      ],
      'then': {
        'duration': 2.0,
        'delay': 1.0,
        'repeat': 'forever',
        'keyframes': <Map<String, dynamic>>[
          {'t': 0, 'y': 0},
          {'t': 0.5, 'y': 8},
          {'t': 1.5, 'y': -8},
          {'t': 2, 'y': 0},
        ],
      },
    };
    double y() => _matrix(t).getTranslation().y;
    await t.pumpWidget(_host(both));
    await t.pump();
    expect(y(), closeTo(100, 0.01));
    await t.pump(const Duration(milliseconds: 500));
    expect(y(), closeTo(50, 0.01));
    await t.pump(const Duration(seconds: 1));
    expect(y(), closeTo(8, 0.01));
    // Two turns later, the same place: it never stops and the entrance does not come back.
    await t.pump(const Duration(seconds: 5));
    expect(y(), closeTo(-8, 0.01));
    // Off: the layer in its place. On again: from the start.
    await t.pumpWidget(_host(both, disable: true));
    expect(find.ancestor(of: find.byKey(_key), matching: find.byType(Transform)), findsNothing);
    await t.pumpWidget(_host(both));
    await t.pump();
    expect(y(), closeTo(100, 0.01));
  });

  testWidgets('a keyframed loop waits for its delay, once', (t) async {
    await t.pumpWidget(_host({
      'duration': 2,
      'delay': 1,
      'repeat': 'forever',
      'keyframes': [
        {'t': 0, 'x': 0},
        {'t': 2, 'x': 100},
      ],
    }));
    await t.pump(const Duration(milliseconds: 900));
    expect(_matrix(t).getTranslation().x, 0);
    await t.pump(const Duration(milliseconds: 100));
    await t.pump();
    await t.pump(const Duration(seconds: 3));
    expect(_matrix(t).getTranslation().x, closeTo(50, 0.01));
  });

  testWidgets('loop spin turns a quarter in a quarter of its 4 s', (t) async {
    await t.pumpWidget(_host({'loop': 'spin'}));
    await t.pump(const Duration(seconds: 1));
    final m = _matrix(t);
    // rotateZ(90°): the x axis maps onto y.
    expect(m.entry(1, 0), closeTo(1, 0.01));
  });

  testWidgets('hover grow scales to 1.08 and back', (t) async {
    await t.pumpWidget(_host({'hover': 'grow'}));
    final mouse = await t.createGesture(kind: PointerDeviceKind.mouse);
    await mouse.addPointer(location: Offset.zero);
    await mouse.moveTo(t.getCenter(find.byKey(_key)));
    await t.pumpAndSettle();
    expect(_matrix(t).entry(0, 0), closeTo(1.08, 0.001));
    await mouse.moveTo(Offset.zero);
    await t.pumpAndSettle();
    expect(_matrix(t).entry(0, 0), closeTo(1, 0.001));
  });

  const slide = [
    {'t': 0, 'x': 0},
    {'t': 1, 'x': 100},
  ];

  testWidgets('repeat once plays one time and stays on its last keyframe', (t) async {
    await t.pumpWidget(_host({'duration': 1, 'repeat': 'once', 'keyframes': slide}));
    await t.pump(const Duration(seconds: 3));
    expect(_matrix(t).getTranslation().x, closeTo(100, 0.01));
    expect(t.hasRunningAnimations, isFalse);
  });

  testWidgets('action once: the second play reverses it to rest', (t) async {
    final a = {'duration': 1, 'trigger': 'action', 'repeat': 'once', 'keyframes': slide};
    await t.pumpWidget(_host(a));
    await t.pumpWidget(_host(a, plays: 1));
    await t.pump(const Duration(seconds: 2));
    expect(_matrix(t).getTranslation().x, closeTo(100, 0.01));
    await t.pumpWidget(_host(a, plays: 2));
    await t.pump(const Duration(seconds: 2));
    expect(_matrix(t).getTranslation().x, closeTo(0, 0.01));
  });

  testWidgets('action forever: the first play loops, the second eases it back to rest', (t) async {
    final a = {'duration': 1, 'trigger': 'action', 'repeat': 'forever', 'keyframes': slide};
    await t.pumpWidget(_host(a));
    await t.pumpWidget(_host(a, plays: 1));
    await t.pump(const Duration(milliseconds: 2500));
    expect(t.hasRunningAnimations, isTrue);
    await t.pumpWidget(_host(a, plays: 2));
    await t.pump(const Duration(milliseconds: 400));
    expect(_matrix(t).getTranslation().x, closeTo(0, 0.01));
    expect(t.hasRunningAnimations, isFalse);
  });
}
