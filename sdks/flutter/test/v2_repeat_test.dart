// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

Map _anim(Map<String, dynamic> a) => ((normalizeV2Metadata({
      'oim': '2.0',
      'canvas': {'width': 100, 'height': 100},
      'layers': [
        {'id': 'a', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 10, 'height': 10}, 'animations': [a]},
      ],
    })['slots'] as List).first['style'] as Map)['animation'] as Map;

const _spin = [
  {'property': 'rotation', 'keyframes': [{'t': 0, 'v': 0}, {'t': 0.33, 'v': 120}, {'t': 0.66, 'v': 240}, {'t': 1, 'v': 0}]},
];

void main() {
  test('repeat follows the core cycle: load once by default, loop forever', () {
    expect(_anim({'on': 'load', 'duration': 1000, 'tracks': _spin})['repeat'], 'once');
    expect(_anim({'on': 'load', 'repeat': 'forever', 'duration': 1000, 'tracks': _spin})['repeat'], 'forever');
    expect(_anim({'on': 'loop', 'duration': 1000, 'tracks': _spin})['repeat'], 'forever');
  });

  test('press waits for a tap on the layer itself', () {
    final a = _anim({'on': 'press', 'repeat': 'forever', 'duration': 1000, 'tracks': _spin});
    expect(a['trigger'], 'action');
    expect(a['press'], true);
  });

  test('a forever rotation that comes back to 0 keeps turning instead of jumping back', () {
    final kfs = _anim({'on': 'load', 'repeat': 'forever', 'duration': 1000, 'tracks': _spin})['keyframes'] as List;
    expect(kfs.map((k) => k['r']).toList(), [0, 120, 240, 360]);
  });
}
