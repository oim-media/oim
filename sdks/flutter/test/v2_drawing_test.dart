// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'package:flutter_test/flutter_test.dart';
import 'package:oim_flutter/src/v2/v2_adapter.dart';

Map _slot(Map<String, dynamic> layer) => (normalizeV2Metadata({
      'oim': '2.0',
      'canvas': {'width': 100, 'height': 100},
      'layers': [layer],
    })['slots'] as List)
        .firstWhere((s) => s['id'] == layer['id']) as Map;

void main() {
  test('a figure stroke keeps its cap, join and dash', () {
    final style = _slot({
      'id': 'r',
      'type': 'shape',
      'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100},
      'geometry': {'kind': 'preset', 'name': 'star'},
      'strokes': [{'paint': {'kind': 'color', 'value': '#000000'}, 'width': 2, 'style': 'dashed', 'cap': 'square', 'join': 'bevel', 'dash': [8, 2]}],
    })['style'] as Map;
    expect(style['strokeCap'], 'square');
    expect(style['strokeJoin'], 'bevel');
    expect(style['strokeDash'], [8, 2]);
  });

  test('a drawing of several paths paints every path, currentColor taking the layer colours', () {
    final slot = _slot({
      'id': 'd',
      'type': 'shape',
      'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100},
      'geometry': {
        'kind': 'paths',
        'viewBox': [0, 0, 24, 24],
        'paths': [
          {'d': 'M0 0H24', 'stroke': 'currentColor', 'strokeWidth': 2, 'cap': 'round'},
          {'d': 'M0 4H24V8Z', 'fill': 'currentColor'},
          {'d': 'M0 12H24V16Z', 'fill': '#ff0000', 'transform': [1, 0, 0, 1, 0, 2]},
        ],
      },
      'fills': [{'kind': 'color', 'value': '#00ff00'}],
      'strokes': [{'paint': {'kind': 'color', 'value': '#0000ff'}, 'width': 1}],
    });
    expect(slot['type'], 'svg');
    final svg = (slot['style'] as Map)['svgRawXml'] as String;
    expect(svg, contains('viewBox="0 0 24 24"'));
    expect(svg, contains('<path d="M0 0H24" fill="none" stroke="#0000ff" stroke-width="2" stroke-linecap="round"/>'));
    expect(svg, contains('<path d="M0 4H24V8Z" fill="#00ff00"/>'));
    expect(svg, contains('<path d="M0 12H24V16Z" fill="#ff0000" transform="matrix(1 0 0 1 0 2)"/>'));
  });

  test('one path that brings its own fill is painted with it; one that takes the layer fill stays a figure', () {
    Map only(Map<String, dynamic> path) => _slot({
          'id': 'd',
          'type': 'shape',
          'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100},
          'geometry': {'kind': 'paths', 'viewBox': [0, 0, 24, 24], 'paths': [path]},
        });
    final own = only({'d': 'M0 0H24V24Z', 'fill': '#ff0000'});
    expect(own['type'], 'svg');
    expect((own['style'] as Map)['svgRawXml'], contains('<path d="M0 0H24V24Z" fill="#ff0000"/>'));
    expect(only({'d': 'M0 0H24V24Z'})['type'], 'geo');
    expect(only({'d': 'M0 0H24', 'fill': 'none', 'stroke': '#000000', 'strokeWidth': 2})['type'], 'geo');
  });

  test('a path keeps its own dash', () {
    final slot = _slot({
      'id': 'd',
      'type': 'shape',
      'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100},
      'geometry': {
        'kind': 'paths',
        'viewBox': [0, 0, 24, 24],
        'paths': [
          {'d': 'M0 0H24', 'stroke': '#000000', 'strokeWidth': 2, 'dash': [4, 2]},
          {'d': 'M0 8H24', 'stroke': '#000000', 'strokeWidth': 2},
        ],
      },
    });
    final svg = (slot['style'] as Map)['svgRawXml'] as String;
    expect(svg, contains('<path d="M0 0H24" fill="none" stroke="#000000" stroke-width="2" stroke-dasharray="4 2"/>'));
    expect(svg, contains('<path d="M0 8H24" fill="none" stroke="#000000" stroke-width="2"/>'));
  });

  test('a zero-length dash becomes a hair-thin one, so a round cap still draws dots', () {
    final slot = _slot({
      'id': 'z',
      'type': 'shape',
      'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100},
      'geometry': {
        'kind': 'paths',
        'viewBox': [0, 0, 24, 24],
        'paths': [
          {'d': 'M0 0H24', 'stroke': '#000000', 'strokeWidth': 2, 'cap': 'round', 'dash': [0, 6]},
          {'d': 'M0 8H24', 'stroke': '#000000', 'strokeWidth': 2, 'dash': [0, 0]},
        ],
      },
    });
    final svg = (slot['style'] as Map)['svgRawXml'] as String;
    expect(svg, contains('stroke-linecap="round" stroke-dasharray="0.001 6"'));
    expect(svg, contains('<path d="M0 8H24" fill="none" stroke="#000000" stroke-width="2"/>'));
  });

  test('a single path stays a shape', () {
    final slot = _slot({
      'id': 's',
      'type': 'shape',
      'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100},
      'geometry': {'kind': 'paths', 'viewBox': [0, 0, 24, 24], 'paths': [{'d': 'M0 0H24V24Z'}]},
      'fills': [{'kind': 'color', 'value': '#00ff00'}],
    });
    expect(slot['type'], 'geo');
    expect((slot['style'] as Map)['svgPath'], 'M0 0H24V24Z');
  });
  test('a path gradient wins over its colour, written as an SVG gradient', () {
    final svg = _slot({
      'id': 'g',
      'type': 'shape',
      'box': {'x': 0, 'y': 0, 'width': 100, 'height': 100},
      'geometry': {
        'kind': 'paths',
        'viewBox': [0, 0, 10, 10],
        'paths': [
          {'d': 'M0 0H10V10Z', 'fill': 'currentColor', 'fillGradient': {'type': 'linear', 'x1': 0, 'y1': 0, 'x2': 1, 'y2': 1, 'stops': [{'offset': 0, 'color': '#f59e0b'}, {'offset': 1, 'color': '#db2777'}]}},
          {'d': 'M0 0H5V5Z', 'fill': 'currentColor'},
        ],
      },
      'fills': [{'kind': 'color', 'value': '#00ff00'}],
    })['style']['svgRawXml'] as String;
    expect(svg, contains('<defs><linearGradient id="pg0" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f59e0b"/><stop offset="1" stop-color="#db2777"/></linearGradient></defs>'));
    expect(svg, contains('<path d="M0 0H10V10Z" fill="url(#pg0)"'));
    expect(svg, contains('<path d="M0 0H5V5Z" fill="#00ff00"'));
  });
}
