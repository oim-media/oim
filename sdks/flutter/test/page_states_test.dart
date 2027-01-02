// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';
import 'package:oim_flutter/src/ui/interaction.dart';
import 'package:oim_flutter/src/ui/page_states.dart';

Uint8List _oim(Map<String, dynamic> meta) {
  final body = [...latin1.encode('OIM_Data'), 0, ...ZLibEncoder(raw: true).convert(utf8.encode(jsonEncode(meta).replaceAll('"1e999"', '1e999')))];
  final len = ByteData(4)..setUint32(0, body.length);
  return Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, ...len.buffer.asUint8List(), ...latin1.encode('tEXt'), ...body, 0, 0, 0, 0]);
}

Map<String, dynamic> _shape(String id, num x, num y, num w, num h, {Object? fills, Map<String, dynamic> more = const {}}) => {
      'id': id, 'type': 'shape', 'box': {'x': x, 'y': y, 'width': w, 'height': h}, 'geometry': {'kind': 'rect'}, //
      'fills': fills ?? [{'kind': 'color', 'value': '#111111'}], ...more,
    };

Map<String, dynamic> _text(String id, num x, num y, String text) => {
      'id': id, 'type': 'text', 'box': {'x': x, 'y': y, 'width': 200, 'height': 40}, 'text': {'content': {'*': text}}, //
      'fills': [{'kind': 'color', 'value': '#000000'}],
    };

/// `off` and `on`, each a press away; [on] is what the second state sets.
Map<String, dynamic> _toggle(Map<String, dynamic> on, {Map<String, dynamic> off = const {}, String event = 'press', Object duration = 0.4}) => {
      'initial': 'off',
      'transition': {'duration': duration, 'easing': 'linear'},
      'list': {
        'off': {'layers': off, 'on': {event: 'on', 'flip': 'on'}},
        'on': {'layers': on, 'on': {event: 'off', 'flip': 'off'}},
      },
    };

Uint8List _file(List<Object> layers, Object states) => _oim({
      'oim': '2.0.0', 'canvas': {'width': 400, 'height': 300}, 'languages': ['*'], //
      'layers': layers, 'extensionsUsed': ['oim:states'], 'extensions': {'oim:states': states},
    });

// 800x600 for a 400x300 canvas: one canvas unit is two logical px.
Widget _player(Uint8List bytes,
        {OimStatesController? controller, void Function(String)? onState, bool interactive = true, bool still = false, String? language}) =>
    MaterialApp(
      home: Center(
        child: SizedBox(
          width: 800, height: 600, //
          child: OimPlayer(verifySignature: false, showBaseImage: false, bytes: bytes, isInteractive: interactive, disableAnimations: still,
              statesController: controller, onState: onState, language: language),
        ),
      ),
    );

/// The matrix of the only layer a state moves.
Matrix4 _matrix(WidgetTester t) =>
    t.widget<Transform>(find.descendant(of: find.byType(StateMoved), matching: find.byType(Transform)).first).transform;
double _dx(WidgetTester t) => _matrix(t).getTranslation().x;

Color _rect(WidgetTester t) =>
    (t.widgetList<Container>(find.descendant(of: find.byType(OimPlayer), matching: find.byType(Container))).map((c) => c.decoration).whereType<BoxDecoration>().last).color!;

void main() {
  final knob = _shape('knob', 20, 20, 40, 40);

  testWidgets('a tap goes to the next state and a second one comes back', (t) async {
    final seen = <String>[];
    await t.pumpWidget(_player(_file([knob], _toggle({'knob': {'x': 100}})), onState: seen.add));
    expect(_dx(t), 0);
    await t.tapAt(const Offset(80, 80));
    await t.pumpAndSettle();
    expect(_dx(t), 200);
    // The tap follows the layer to where the state put it.
    await t.tapAt(const Offset(80, 80));
    await t.pumpAndSettle();
    expect(_dx(t), 200);
    await t.tapAt(const Offset(280, 80));
    await t.pumpAndSettle();
    expect(_dx(t), 0);
    expect(seen, ['on', 'off']);
  });

  testWidgets('the controller and a layer\'s fire action send named events', (t) async {
    final c = OimStatesController();
    final button = _shape('button', 200, 200, 80, 40, more: {
      'interactions': [{'on': 'press', 'actions': [{'type': 'fire', 'target': 'button', 'value': 'flip'}]}],
    });
    await t.pumpWidget(_player(_file([knob, button], _toggle({'knob': {'x': 100}}, event: 'press@nobody')), controller: c));
    c.fire('nope');
    await t.pumpAndSettle();
    expect(_dx(t), 0);
    c.fire('flip');
    await t.pumpAndSettle();
    expect(_dx(t), 200);
    await t.tapAt(const Offset(480, 440));
    await t.pumpAndSettle();
    expect(_dx(t), 0);
    await t.pumpWidget(const SizedBox());
    c.fire('flip');
  });

  testWidgets('an event halfway goes on from the values on screen', (t) async {
    final c = OimStatesController();
    await t.pumpWidget(_player(_file([knob], _toggle({'knob': {'x': 100, 'opacity': 0}})), controller: c));
    c.fire('flip');
    await t.pump();
    await t.pump(const Duration(milliseconds: 200));
    expect(_dx(t), closeTo(100, 1));
    c.fire('flip');
    await t.pump();
    expect(_dx(t), closeTo(100, 1));
    await t.pump(const Duration(milliseconds: 200));
    expect(_dx(t), closeTo(50, 1));
    await t.pumpAndSettle();
    expect(_dx(t), 0);
  });

  testWidgets('disableAnimations and the system\'s reduced motion jump', (t) async {
    final c = OimStatesController();
    final file = _file([knob], _toggle({'knob': {'x': 100}}));
    await t.pumpWidget(_player(file, controller: c, still: true));
    c.fire('flip');
    await t.pump();
    expect(_dx(t), 200);
    await t.pumpWidget(MediaQuery(data: const MediaQueryData(disableAnimations: true), child: _bare(file, c)));
    expect(_dx(t), 0);
    c.fire('flip');
    await t.pump();
    expect(_dx(t), 200);
  });

  testWidgets('without interaction there are no states', (t) async {
    final file = _file([knob], _toggle({'knob': {'x': 100}}, off: {'knob': {'x': 30}}));
    await t.pumpWidget(_player(file, interactive: false));
    expect(find.byType(StateMoved), findsNothing);
    expect(find.byType(StatePointers), findsNothing);
    await t.pumpWidget(_player(file));
    expect(_dx(t), 60);
  });

  testWidgets('one tap runs the states and the layer\'s own actions', (t) async {
    final button = _shape('knob', 20, 20, 40, 40, more: {
      'interactions': [{'on': 'press', 'actions': [{'type': 'hide', 'target': 'other'}]}],
    });
    await t.pumpWidget(_player(_file([button, _shape('other', 200, 200, 40, 40)], _toggle({'knob': {'x': 100}}))));
    await t.tapAt(const Offset(80, 80));
    await t.pumpAndSettle();
    expect(_dx(t), 200);
    expect(t.widgetList<OimReveal>(find.byType(OimReveal)).where((r) => !r.visible).length, 1);
  });

  testWidgets('a tap passes through a layer without interactions, and a drag is no tap', (t) async {
    final seen = <String>[];
    final file = _file([_shape('track', 20, 20, 200, 60), knob], _toggle({'knob': {'x': 100}}, event: 'press@track'));
    await t.pumpWidget(_player(file, onState: seen.add));
    await t.dragFrom(const Offset(80, 80), const Offset(100, 0));
    await t.pumpAndSettle();
    expect(seen, isEmpty);
    await t.tapAt(const Offset(80, 80));
    await t.pumpAndSettle();
    expect(seen, ['on']);
  });

  testWidgets('a group turns about its own box and takes taps only there', (t) async {
    final seen = <String>[];
    final group = {
      'id': 'g', 'type': 'group', 'box': {'x': 20, 'y': 20, 'width': 100, 'height': 40}, //
      'children': [_shape('a', 20, 20, 30, 40), _shape('b', 90, 20, 30, 40)],
    };
    await t.pumpWidget(_player(_file([group], _toggle({'g': {'scale': 2}}, event: 'press@g')), onState: seen.add));
    await t.tapAt(const Offset(600, 500));
    await t.pumpAndSettle();
    expect(seen, isEmpty);
    // Between its children, inside its box.
    await t.tapAt(const Offset(140, 80));
    await t.pumpAndSettle();
    expect(seen, ['on']);
    final a = find.descendant(of: find.byType(StateMoved), matching: find.byType(Container));
    final both = t.getRect(a.first).expandToInclude(t.getRect(a.last));
    expect((both.center - const Offset(140, 80)).distance, closeTo(0, 1e-6));
    expect(both.width, closeTo(400, 1e-6));
  });

  testWidgets('of two nested layers that listen, the inner one takes the tap', (t) async {
    final seen = <String>[];
    final group = {
      'id': 'g', 'type': 'group', 'box': {'x': 20, 'y': 20, 'width': 100, 'height': 40}, 'children': [_shape('a', 20, 20, 30, 40)], //
    };
    await t.pumpWidget(_player(
        _file([group], {
          'initial': 'x',
          'list': {'x': {'on': {'press@g': 'outer', 'press@a': 'inner'}}, 'outer': {'on': {'press@a': 'x'}}, 'inner': {'on': {'press@g': 'x'}}},
        }),
        onState: seen.add));
    await t.tapAt(const Offset(60, 80));
    await t.pumpAndSettle();
    expect(seen, ['inner']);
  });

  Set<Color?> glyphs(WidgetTester t) {
    final span = t.widget<RichText>(find.descendant(of: find.byType(OimPlayer), matching: find.byType(RichText)).first).text;
    final colors = <Color?>{span.style?.color};
    span.visitChildren((s) {
      colors.add(s.style?.color);
      return true;
    });
    return colors;
  }

  testWidgets('fill recolours a shape and a text through sRGB; a gradient stays', (t) async {
    final c = OimStatesController();
    await t.pumpWidget(_player(
        _file([_shape('s', 20, 20, 40, 40, fills: [{'kind': 'color', 'value': '#000000'}])], _toggle({'s': {'fill': '#ffffff'}})), controller: c));
    expect(_rect(t), const Color(0xFF000000));
    c.fire('flip');
    await t.pump();
    await t.pump(const Duration(milliseconds: 200));
    expect(_rect(t).toARGB32(), 0xFF808080);
    await t.pumpAndSettle();
    expect(_rect(t), const Color(0xFFFFFFFF));
    c.fire('flip');
    await t.pumpAndSettle();
    expect(_rect(t), const Color(0xFF000000));

    await t.pumpWidget(_player(_file([_text('s', 20, 20, 'HOLA')], _toggle({'s': {'fill': '#dc2626'}})), controller: c));
    c.fire('flip');
    await t.pumpAndSettle();
    expect(glyphs(t), contains(const Color(0xFFDC2626)));

    final gradient = [{'kind': 'gradient', 'preset': 'neon-glow'}];
    await t.pumpWidget(_player(_file([_shape('s', 20, 20, 40, 40, fills: gradient)], _toggle({'s': {'fill': '#dc2626'}})), controller: c));
    bool painted() => t.widgetList<DecoratedBox>(find.byType(DecoratedBox)).any((d) => d.decoration is BoxDecoration && (d.decoration as BoxDecoration).gradient != null);
    expect(painted(), isTrue);
    c.fire('flip');
    await t.pumpAndSettle();
    expect(painted(), isTrue);
    expect(t.widgetList<Container>(find.byType(Container)).where((d) => d.decoration is BoxDecoration && (d.decoration as BoxDecoration).color == const Color(0xFFDC2626)), isEmpty);

    final text = {..._text('s', 20, 20, 'HOLA'), 'fills': gradient};
    await t.pumpWidget(_player(_file([text], _toggle({'s': {'fill': '#00000000'}})), controller: c));
    c.fire('flip');
    await t.pumpAndSettle();
    expect(glyphs(t), isNot(contains(const Color(0x00000000))));
  });

  testWidgets('opacity replaces the layer\'s own and gives it back, without remounting it', (t) async {
    final c = OimStatesController();
    await t.pumpWidget(_player(_file([_shape('s', 20, 20, 40, 40, more: {'opacity': 0.5})], _toggle({'s': {'opacity': 1}})), controller: c));
    double opacity() => t.widgetList<Opacity>(find.descendant(of: find.byType(StateMoved), matching: find.byType(Opacity))).last.opacity;
    final before = t.element(find.descendant(of: find.byType(StateMoved), matching: find.byType(Container)));
    expect(opacity(), 0.5);
    c.fire('flip');
    await t.pumpAndSettle();
    expect(opacity(), 1);
    expect(t.element(find.descendant(of: find.byType(StateMoved), matching: find.byType(Container))), same(before));
    c.fire('flip');
    await t.pumpAndSettle();
    expect(opacity(), 0.5);
  });

  testWidgets('visible hides at once and takes no tap; an action\'s hide wins', (t) async {
    final c = OimStatesController();
    final seen = <String>[];
    final file = _file([
      knob,
      _shape('hider', 200, 200, 40, 40, more: {'interactions': [{'on': 'press', 'actions': [{'type': 'hide', 'target': 'knob'}]}]}),
    ], _toggle({'knob': {'visible': false}}, off: {'knob': {'visible': true}}));
    await t.pumpWidget(_player(file, controller: c, onState: seen.add));
    double shown() => t.widget<Opacity>(find.descendant(of: find.byType(StateMoved), matching: find.byType(Opacity)).first).opacity;
    expect(shown(), 1);
    c.fire('flip');
    await t.pump();
    expect(shown(), 0);
    await t.tapAt(const Offset(80, 80));
    await t.pumpAndSettle();
    expect(seen, ['on']);
    await t.tapAt(const Offset(440, 440));
    c.fire('flip');
    await t.pumpAndSettle();
    await t.tapAt(const Offset(80, 80));
    await t.pumpAndSettle();
    expect(seen, ['on', 'off']);
  });

  testWidgets('hover and leave answer the mouse, not a touch', (t) async {
    final seen = <String>[];
    final states = {
      'initial': 'idle',
      'list': {'idle': {'on': {'hover@knob': 'over'}}, 'over': {'layers': {'knob': {'scale': 1.2}}, 'on': {'leave@knob': 'idle'}}},
    };
    await t.pumpWidget(_player(_file([knob], states), onState: seen.add));
    await t.tapAt(const Offset(80, 80));
    await t.pumpAndSettle();
    expect(seen, isEmpty);
    final g = await t.createGesture(kind: PointerDeviceKind.mouse);
    await g.addPointer(location: const Offset(700, 500));
    await g.moveTo(const Offset(80, 80));
    await t.pumpAndSettle();
    await g.moveTo(const Offset(700, 500));
    await t.pumpAndSettle();
    expect(seen, ['over', 'idle']);
    await g.removePointer();
  });

  testWidgets('another file starts at its own first state, also mid-transition; a language keeps it', (t) async {
    final c = OimStatesController();
    final first = _file([knob], _toggle({'knob': {'x': 100}}));
    await t.pumpWidget(_player(first, controller: c));
    c.fire('flip');
    await t.pumpAndSettle();
    await t.pumpWidget(_player(first, controller: c, language: 'en'));
    await t.pumpAndSettle();
    expect(_dx(t), 200);
    c.fire('flip');
    await t.pump();
    await t.pump(const Duration(milliseconds: 100));
    await t.pumpWidget(_player(_file([knob], _toggle({'knob': {'x': 5}}, off: {'knob': {'x': 50}})), controller: c));
    await t.pumpAndSettle();
    expect(_dx(t), 100);
    expect(t.takeException(), isNull);
  });

  Uint8List words(Object text, {Object? after}) => _oim({
        'oim': '2.0.0', 'canvas': {'width': 400, 'height': 300}, 'languages': ['en', 'es'], //
        'layers': [
          {'id': 'label', 'type': 'text', 'box': {'x': 0, 'y': 0, 'width': 200, 'height': 40}, 'text': {'content': {'en': 'Save', 'es': 'Guardar'}}},
          _shape('write', 200, 200, 80, 40, more: {
            'interactions': [{'on': 'press', 'actions': [{'type': 'setText', 'target': 'label', 'value': 'Retry'}]}],
          }),
        ],
        'extensionsUsed': ['oim:states'],
        'extensions': {'oim:states': {'initial': 'off', 'list': {
          'off': {'on': {'flip': 'on'}},
          'on': {'layers': {'label': {'text': text}}, 'on': {'flip': 'off'}, if (after != null) 'after': after},
        }}},
      });

  testWidgets("a state's words show while in it, in the language on screen", (t) async {
    final c = OimStatesController(), file = words({'en': 'Saved', 'es': 'Guardado'});
    await t.pumpWidget(_player(file, controller: c, language: 'en'));
    expect(find.text('Save'), findsOneWidget);
    c.fire('flip');
    await t.pumpAndSettle();
    expect(find.text('Saved'), findsOneWidget);
    await t.pumpWidget(_player(file, controller: c, language: 'es'));
    await t.pumpAndSettle();
    expect(find.text('Guardado'), findsOneWidget);
    c.fire('flip');
    await t.pumpAndSettle();
    expect(find.text('Guardar'), findsOneWidget);
  });

  testWidgets('what an action writes in a state shows once it is left', (t) async {
    final c = OimStatesController();
    await t.pumpWidget(_player(words('OK'), controller: c, language: 'en'));
    c.fire('flip');
    await t.pumpAndSettle();
    await t.tapAt(const Offset(480, 440));
    await t.pumpAndSettle();
    expect(find.text('OK'), findsOneWidget);
    c.fire('flip');
    await t.pumpAndSettle();
    expect(find.text('Retry'), findsOneWidget);
  });

  testWidgets('a timed state leaves by itself, and waits in the background', (t) async {
    final c = OimStatesController();
    final seen = <String>[];
    await t.pumpWidget(_player(words('OK', after: {'to': 'off', 'seconds': 2}), controller: c, onState: seen.add, still: true, language: 'en'));
    c.fire('flip');
    await t.pump(const Duration(milliseconds: 1900));
    expect(seen, ['on']);
    await t.pump(const Duration(milliseconds: 100));
    expect(seen, ['on', 'off']);
    c.fire('flip');
    await t.pump(const Duration(seconds: 1));
    for (final s in [AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]) {
      t.binding.handleAppLifecycleStateChanged(s);
    }
    await t.pump(const Duration(seconds: 30));
    expect(seen, ['on', 'off', 'on']);
    for (final s in [AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
      t.binding.handleAppLifecycleStateChanged(s);
    }
    await t.pump(const Duration(seconds: 1));
    expect(seen, ['on', 'off', 'on', 'off']);
    // An event that changes the state cancels the wait.
    c.fire('flip');
    await t.pump(const Duration(milliseconds: 1500));
    c.fire('flip');
    c.fire('flip');
    await t.pump(const Duration(milliseconds: 1500));
    expect(seen.last, 'on');
    await t.pumpWidget(const SizedBox());
  });

  testWidgets('a pressable layer is a button', (t) async {
    final semantics = t.ensureSemantics();
    final seen = <String>[];
    await t.pumpWidget(_player(_file([knob], _toggle({'knob': {'x': 100}})), onState: seen.add));
    final node = find.semantics.byFlag(SemanticsFlag.isButton);
    expect(node, findsOne);
    t.semantics.tap(node);
    await t.pumpAndSettle();
    expect(seen, ['on']);
    semantics.dispose();
  });

  group('what the independent review found', () {
    Map<String, dynamic> grp(String id, num x, num y, num w, num h, List<Object> children) =>
        {'id': id, 'type': 'group', 'box': {'x': x, 'y': y, 'width': w, 'height': h}, 'children': children};
    Future<void> tap(WidgetTester t, double x, double y) async {
      await t.tapAt(Offset(x * 2, y * 2));
      await t.pumpAndSettle();
    }

    testWidgets('a turned layer takes taps on its figure, not on its box', (t) async {
      final seen = <String>[];
      final bar = _shape('k', 100, 140, 200, 20)..['box'] = {'x': 100, 'y': 140, 'width': 200, 'height': 20, 'rotation': 90};
      await t.pumpWidget(_player(_file([bar], _toggle({'k': {'x': 50}}, event: 'press@k')), onState: seen.add));
      await tap(t, 120, 150);
      expect(seen, isEmpty);
      await tap(t, 200, 230);
      expect(seen, ['on']);
      // And where the state moved it.
      await tap(t, 250, 70);
      expect(seen, ['on', 'off']);
    });

    testWidgets('a turned group takes taps on its figure', (t) async {
      final seen = <String>[];
      final g = grp('g', 100, 140, 200, 20, [_shape('k', 100, 140, 200, 20)])..['box'] = {'x': 100, 'y': 140, 'width': 200, 'height': 20, 'rotation': 90};
      await t.pumpWidget(_player(_file([g], _toggle({'g': {'x': 50}}, event: 'press@g')), onState: seen.add));
      await tap(t, 120, 150);
      expect(seen, isEmpty);
      await tap(t, 200, 230);
      expect(seen, ['on']);
    });

    testWidgets('a group slides in from outside the canvas, painted and pressable, with the group inside it', (t) async {
      final seen = <String>[];
      final key = GlobalKey();
      final states = OimStatesController();
      final drawer = grp('g', -200, 50, 150, 100, [
        _shape('a', -200, 50, 150, 50, fills: [{'kind': 'color', 'value': '#ff0000'}]),
        grp('h', -200, 100, 150, 50, [_shape('b', -200, 100, 150, 50, fills: [{'kind': 'color', 'value': '#0000ff'}])]),
      ]);
      await t.pumpWidget(RepaintBoundary(key: key, child: _player(_file([drawer], _toggle({'g': {'x': 250}}, event: 'press@g')), controller: states, onState: seen.add)));
      Future<int> pixel(int x, int y) async => (await t.runAsync(() async {
            final image = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage();
            final data = (await image.toByteData())!;
            return data.getUint32((y * 2 * image.width + x * 2) * 4) >> 8;
          }))!;
      expect(await pixel(100, 70), isNot(0xff0000));
      states.fire('flip');
      await t.pumpAndSettle();
      expect(await pixel(100, 70), 0xff0000);
      expect(await pixel(100, 120), 0x0000ff);
      await tap(t, 100, 120);
      expect(seen, ['on', 'off']);
    });

    testWidgets('hiding a group hides the group inside it', (t) async {
      final states = OimStatesController();
      final g = grp('g', 0, 0, 100, 100, [grp('h', 0, 0, 100, 100, [_shape('b', 0, 0, 50, 50)])]);
      await t.pumpWidget(_player(_file([g], _toggle({'g': {'visible': false}})), controller: states));
      states.fire('flip');
      await t.pumpAndSettle();
      final hidden = find.byWidgetPredicate((w) => w is Opacity && w.opacity == 0);
      expect(find.descendant(of: hidden, matching: find.byWidgetPredicate((w) => w is Container && w.decoration is BoxDecoration)), findsOneWidget);
    });

    testWidgets('fill recolours a drawing of several paths, and only what has the layer colour', (t) async {
      final states = OimStatesController();
      final icon = _shape('k', 0, 0, 50, 50, more: {
        'geometry': {
          'kind': 'paths', 'viewBox': [0, 0, 10, 10], //
          'paths': [{'d': 'M0 0H5V5Z', 'fill': 'currentColor'}, {'d': 'M5 5H9V9Z', 'fill': '#00ff00'}],
        },
      });
      await t.pumpWidget(_player(_file([icon], _toggle({'k': {'fill': '#ff0000'}})), controller: states));
      String xml() => (t.widget<SvgPicture>(find.byType(SvgPicture)).bytesLoader as SvgStringLoader).provideSvg(null);
      expect(xml(), contains('rgba(17,17,17,1.0)'));
      states.fire('flip');
      await t.pumpAndSettle();
      expect(xml(), allOf(contains('rgba(255,0,0,1.0)'), contains('#00ff00'), isNot(contains('17,17,17'))));
    });
  });

  testWidgets("a file's huge numbers do not crash it", (t) async {
    final states = OimStatesController();
    final y = '9' * 20;
    final far = _toggle({'knob': {'x': 1e300, 'scale': 1e300, 'opacity': -1e300, 'fill': '#ff0000'}, 'g': {'scale': 1e300}});
    (far['transition'] as Map)['easing'] = 'cubic-bezier(0,$y,1,-$y)';
    final group = {'id': 'g', 'type': 'group', 'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100}, 'children': [knob]};
    await t.pumpWidget(_player(_file([group], far), controller: states));
    // Interrupted again and again: each tween starts where the last one was.
    for (var i = 0; i < 40; i++) {
      states.fire('flip');
      await t.pump();
      await t.pump(const Duration(milliseconds: 100));
      expect(t.takeException(), isNull);
      expect(t.widgetList<Transform>(find.byType(Transform)).every((w) => w.transform.storage.every((v) => v.isFinite)), isTrue);
    }
    await t.pumpAndSettle();
    expect(_rect(t), const Color(0xFF111111));
  });

  testWidgets('a box number that is none is left out, and the rest of the work shows', (t) async {
    final good = _shape('good', 100, 100, 20, 20);
    for (final type in ['shape', 'text', 'group']) {
      for (final key in ['x', 'y', 'width', 'height', 'rotation']) {
        // "1e999" goes into the file as a bare number, which JSON reads as Infinity.
        for (final bad in <Object>['abc', '1e999', true, [1]]) {
          final layer = {
            ...type == 'text' ? _text('bad', 0, 0, 'hi') : _shape('bad', 0, 0, 1, 1), //
            'type': type, 'box': {'x': 20, 'y': 20, 'width': 40, 'height': 40, key: bad}, if (type == 'group') 'children': [knob],
          };
          await t.pumpWidget(_player(_file([layer, good], _toggle({'bad': {'opacity': 0.5}}))));
          await t.tapAt(const Offset(80, 80));
          await t.pumpAndSettle();
          expect(t.takeException(), isNull, reason: '$type $key $bad');
          expect(find.textContaining('Error loading OIM'), findsNothing, reason: '$type $key $bad');
          expect(_rect(t), const Color(0xFF111111));
          await t.pumpWidget(const SizedBox());
        }
      }
    }
  });

  testWidgets('a text with no width fits its content, up to its maximum and the canvas edge', (t) async {
    // The test font is square: 20 units a letter, 40 logical px here.
    Future<Size> size(String words, num x, {num? max}) async {
      final layer = {
        'id': 'words', 'type': 'text', 'box': {'x': x, 'y': 20}, 'fills': [{'kind': 'color', 'value': '#000000'}], //
        'text': {'content': {'*': words}, 'font': {'size': 20}, if (max != null) 'maxWidth': max},
      };
      await t.pumpWidget(_player(_file([layer], {})));
      expect(t.takeException(), isNull);
      return t.getSize(find.byType(RichText).last);
    }

    expect((await size('abc', 20)).width, 120);
    expect((await size('aaaa bbbb cccc dddd eeee', 0)).width, 640);
    expect((await size('aaaa bbbb cccc', 0, max: 100)).width, 200);
    expect((await size('aaaa bbbb cccc', 300)).width, 200);
  });

  testWidgets('a box number written as text counts', (t) async {
    final seen = <String>[];
    final layer = {..._shape('knob', 0, 0, 1, 1), 'box': {'x': '200', 'y': '20', 'width': '40', 'height': '40'}};
    await t.pumpWidget(_player(_file([layer], _toggle({'knob': {'x': 100}})), onState: seen.add));
    await t.tapAt(const Offset(440, 80));
    await t.pumpAndSettle();
    expect(seen, ['on']);
  });

  for (final (lang, shown) in [('es', true), ('en', false)]) {
    testWidgets('a group for Spanish only, in $lang', (t) async {
      final seen = <String>[];
      Map<String, dynamic> group(String id, List<Object> children, [Map<String, dynamic> more = const {}]) =>
          {'id': id, 'type': 'group', 'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100}, 'children': children, ...more};
      final g = group('g', [group('h', [knob])], {'languages': ['es']});
      await t.pumpWidget(_player(_file([g], _toggle({'g': {'x': 10}})), onState: seen.add, language: lang));
      expect(find.byWidgetPredicate((w) => w is Container && w.decoration is BoxDecoration), shown ? findsOneWidget : findsNothing);
      await t.tapAt(const Offset(80, 80));
      await t.pumpAndSettle();
      expect(seen, shown ? ['on'] : isEmpty);
    });
  }
}

/// Without a MaterialApp, whose own MediaQuery would hide the reduced-motion one.
Widget _bare(Uint8List bytes, OimStatesController c) => Directionality(
      textDirection: TextDirection.ltr,
      child: Theme(
        data: ThemeData(),
        child: SizedBox(width: 800, height: 600, child: OimPlayer(verifySignature: false, showBaseImage: false, bytes: bytes, statesController: c)),
      ),
    );
