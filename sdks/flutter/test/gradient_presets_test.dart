/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/oim_flutter.dart';
import 'package:path/path.dart' as p;

void main() {
  test('the preset table matches the spec copy of @oim-media/core', () {
    final spec = jsonDecode(File(p.normalize(p.join(Directory.current.path, '..', '..', 'packages', 'spec', 'gradient-presets.json')))
        .readAsStringSync());
    expect(jsonDecode(jsonEncode(oimGradientPresets)), spec);
  });

  test('a preset gradient fills a shape, not only artistic text', () {
    final n = normalizeV2Metadata({
      'oim': '2.0.0',
      'canvas': {'width': 100, 'height': 100},
      'layers': [
        {'id': 's', 'type': 'shape', 'geometry': {'kind': 'rect'}, 'box': {'x': 0, 'y': 0, 'width': 10, 'height': 10},
         'fills': [{'kind': 'gradient', 'preset': 'neon-glow'}]},
      ],
    });
    final style = ((n['slots'] as List).first as Map)['style'] as Map<String, dynamic>;
    expect(style['fillType'], 'gradient');
    expect(style['fillGradient'], startsWith('linear-gradient(90'));
    expect(style['fillGradient'], contains('#67E8F9'));
  });
}
