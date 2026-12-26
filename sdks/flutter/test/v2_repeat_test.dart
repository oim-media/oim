// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

Map _anim(Map<String, dynamic> a) => _anims([a]);

Map _anims(List<Map<String, dynamic>> all) => ((normalizeV2Metadata({
      'oim': '2.0',
      'canvas': {'width': 100, 'height': 100},
      'layers': [
        {'id': 'a', 'type': 'shape', 'box': {'x': 0, 'y': 0, 'width': 10, 'height': 10}, 'animations': all},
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

  test('a loop behind an entrance keeps both, and a wait is read', () {
    const slide = [
      {'property': 'y', 'keyframes': [{'t': 0, 'v': 40}, {'t': 1, 'v': 0}]},
    ];
    final enter = {'on': 'load', 'repeat': 'once', 'duration': 1000, 'tracks': slide};
    final loop = {'on': 'load', 'repeat': 'forever', 'duration': 2000, 'delay': 1000, 'tracks': _spin};
    final both = _anims([enter, loop]);
    expect([both['repeat'], both['duration']], ['once', 1.0]);
    expect([both['then']['repeat'], both['then']['duration'], both['then']['delay']], ['forever', 2.0, 1.0]);
    expect(_anim(loop)['delay'], 1.0);
    // Any other mix: the last one, as before.
    final pressed = _anims([enter, loop, {...enter, 'on': 'press'}]);
    expect([pressed['then'], pressed['trigger']], [null, 'action']);
    // Whichever comes first in the file.
    expect(_anims([loop, enter]), both);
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
