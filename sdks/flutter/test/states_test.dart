// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/v2/states.dart';
import 'package:path/path.dart' as p;

Map<String, dynamic> _doc(Object? states) => {'extensions': {'oim:states': states}};

void main() {
  final file = File(p.join(Directory.current.path, '..', '..', 'packages', 'spec', 'states-cases.json'));
  final cases = jsonDecode(file.readAsStringSync()) as Map<String, dynamic>;

  test('has cases', () => expect((cases['read'] as List).length + (cases['walk'] as List).length, greaterThan(30)));

  for (final c in cases['read'] as List) {
    test('reads: ${c['name']}', () => expect(readStates(_doc(c['states'])) != null, c['valid']));
  }

  for (final c in cases['walk'] as List) {
    test('walks: ${c['name']}', () {
      final states = readStates(_doc(c['states']))!;
      var current = states.initial;
      for (final step in c['steps'] as List) {
        final r = resolveEvent(states, current, step['event'], step['layer']);
        final e = step['expected'];
        expect(r, e == null ? isNull : (to: e['to'], duration: (e['duration'] as num).toDouble(), easing: e['easing']));
        current = r?.to ?? current;
      }
      expect(current, c['final']);
    });
  }

  test('a document without states has none', () => expect(readStates({}), isNull));

  test('an event at a layer listens there, a bare one on every layer the states move', () {
    OimStates of(String event) => readStates(_doc({
          'initial': 'x',
          'list': {
            'x': {'layers': {'a': {'x': 1}}, 'on': {event: 'y', 'flip': 'y'}},
            'y': {'layers': {'b': {'x': 1}}, 'on': {'leave@a': 'x'}},
          },
        }))!;
    expect(pointerTargets(of('press@c')), {'c': {'press'}, 'a': {'leave'}});
    expect(pointerTargets(of('press')), {'a': {'press', 'leave'}, 'b': {'press'}});
  });

  test('CSS easings as curves', () {
    expect(stateCurve('steps(2, end)').transform(0.6), 0.5);
    expect(stateCurve('steps(2, start)').transform(0), 0.5);
    expect(stateCurve('steps(3, jump-none)').transform(0.5), 0.5);
    expect(stateCurve('step-start').transform(0), 1);
    expect(stateCurve('step-end').transform(0.99), 0);
    expect(stateCurve('step-end').transform(1), 1);
    expect(stateCurve('cubic-bezier(0,0,1,1)').transform(0.5), closeTo(0.5, 0.01));
    expect(stateCurve('ease-in').transform(0.5), lessThan(0.5));
  });
}
