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
  final cases = jsonDecode(File(p.normalize(p.join(Directory.current.path, '..', '..', 'packages', 'spec', 'length-binding-cases.json')))
      .readAsStringSync()) as List;
  for (final c in cases.cast<Map>()) {
    test('length binding: ${c['name']}', () {
      expect(resolveLengthBinding(c['binding'] as Map, c['variables'] as Map), c['expected']);
    });
  }

  test('a document paints its bound font size, maxWidth and stroke width as literals', () {
    Map<String, dynamic> styleOf(Map<String, dynamic> layer, [Map<String, dynamic>? variables]) {
      final n = normalizeV2Metadata({
        'oim': '2.0.0',
        'canvas': {'width': 1000, 'height': 500},
        if (variables != null) 'variables': variables,
        'layers': [layer],
      });
      return ((n['slots'] as List).first as Map)['style'] as Map<String, dynamic>;
    }

    Map<String, dynamic> text(Object size, Object width, Object stroke) => {
          'id': 't', 'type': 'text', 'box': {'x': 0, 'y': 0},
          'text': {'content': {'es': 'Hola'}, 'font': {'size': size}, 'maxWidth': width},
          'strokes': [{'paint': {'kind': 'color', 'value': '#000'}, 'width': stroke}],
        };
    final literal = styleOf(text(40, 300, 2));
    final bound = styleOf(text({'var': 's'}, {'var': 'w'}, {'var': 'k'}), {'values': {'s': 40, 'w': 300, 'k': 2}});
    for (final key in ['fontSize', 'maxWidth', 'outerStrokeWidth']) {
      expect(literal[key], isNotNull, reason: key);
      expect(bound[key], literal[key], reason: key);
    }
  });
}
