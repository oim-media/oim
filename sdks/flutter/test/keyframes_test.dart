// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

// Same cases as @oim-media/core (keyframes.test.ts): both players must sample
// a keyframe animation identically.
import 'dart:convert';
import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:test/test.dart';
import 'package:oim_flutter/src/ui/keyframes.dart';

void main() {
  final file = File(p.join(Directory.current.path, '..', '..', 'packages', 'spec', 'keyframe-cases.json'));
  final cases = (jsonDecode(file.readAsStringSync()) as List).cast<Map<String, dynamic>>();

  test('has cases', () => expect(cases.length, greaterThan(5)));
  for (final c in cases) {
    for (final s in (c['samples'] as List).cast<Map<String, dynamic>>()) {
      test('${c['name']} at ${s['time']}s', () {
        final got = sampleKeyframes(
          (c['keyframes'] as List).cast<Map<String, dynamic>>(),
          (c['duration'] as num).toDouble(),
          (s['time'] as num).toDouble(),
        ).toMap();
        (s['expect'] as Map<String, dynamic>).forEach((k, v) {
          expect(got[k], closeTo((v as num).toDouble(), 1e-3), reason: k);
        });
      });
    }
  }

  test('a later animation takes over only the properties it states', () {
    const under = KeyframeState(x: 5, y: 7, r: 9, s: 2, o: 0.5, b: 3, ts: 0.1, te: 0.9);
    List<double?> all(List<Map<String, dynamic>> frames) {
      final k = overlayKeyframes(under, frames, 1, 1);
      return [k.x, k.y, k.r, k.s, k.o, k.b, k.ts, k.te];
    }

    expect(all([{'t': 1, 'r': 90}]), [5, 7, 90, 2, 0.5, 3, 0.1, 0.9]);
    // x and y are one property, as in CSS `translate`.
    expect(all([{'t': 1, 'x': 40}]), [40, 0, 9, 2, 0.5, 3, 0.1, 0.9]);
    expect(all([{'t': 1, 's': 1.5, 'o': 1, 'b': 0, 'te': 0.4}]), [5, 7, 9, 1.5, 1, 0, 0.1, 0.4]);
  });
}
