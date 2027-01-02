// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'length_bindings.dart';
import '../ui/dynamic_colors.dart';

/// Whether [metadata] is an OIM 2.0 document (`oim: "2.*"` or `layers` without `slots`).
bool isV2Document(Map<String, dynamic> metadata) {
  final oim = metadata['oim'];
  if (oim is String && oim.startsWith('2.')) return true;
  return metadata['layers'] is List && metadata['slots'] == null;
}

/// Normalizes an OIM 2.0 document into the slot-based map structure consumed by
/// `OimPlayer` and the existing rendering helpers. Returns `1.x` metadata unchanged.
Map<String, dynamic> normalizeV2Metadata(Map<String, dynamic> input) {
  if (!isV2Document(input)) return input;
  final metadata = resolveLengthBindings(input);

  final out = Map<String, dynamic>.from(metadata);
  final rawCanvas = metadata['canvas'] is Map ? (metadata['canvas'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
  final canvasW = (rawCanvas['width'] as num?)?.toDouble() ?? (rawCanvas['natural_width'] as num?)?.toDouble() ?? 800.0;
  final canvasH = (rawCanvas['height'] as num?)?.toDouble() ?? (rawCanvas['natural_height'] as num?)?.toDouble() ?? 600.0;
  final safeW = canvasW > 0 ? canvasW : 800.0;
  final safeH = canvasH > 0 ? canvasH : 600.0;

  out['canvas'] = {
    ...rawCanvas,
    'width': safeW,
    'height': safeH,
    'natural_width': safeW,
    'natural_height': safeH,
  };

  final resources = metadata['resources'] is Map ? (metadata['resources'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
  final variables = metadata['variables'] is Map ? (metadata['variables'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
  final palettesInfo = _extractPalettesAndDefaults(variables);
  if (palettesInfo.palettes.isNotEmpty && out['palettes'] == null) {
    out['palettes'] = palettesInfo.palettes;
  }
  if (palettesInfo.defaultPalette != null && out['defaultPalette'] == null) {
    out['defaultPalette'] = palettesInfo.defaultPalette;
  }

  final slots = <Map<String, dynamic>>[];
  var hasBaseLayer = false;

  // Canvas background fills (placed at bottom under layers).
  final canvasFills = rawCanvas['fills'];
  if (canvasFills is List && canvasFills.isNotEmpty) {
    // Sized by width_px/height_px: the player reads '%' against the width, which squares a tall canvas.
    final bgStyle = <String, dynamic>{'width': _cqw(safeW, safeW), 'height': _cqh(safeH, safeH)};
    _applyFills(canvasFills, bgStyle, resources, palettesInfo.defaults, isText: false);
    if (bgStyle['fillColor'] != null ||
        bgStyle['fillColorRole'] != null ||
        bgStyle['fillGradient'] != null ||
        bgStyle['fillPatternType'] != null ||
        bgStyle['fillImage'] != null ||
        bgStyle['fillTexture'] != null) {
      slots.add({
        'id': 'v2-canvas-bg',
        'type': 'geo',
        'position': [0.0, 0.0],
        'width_px': safeW,
        'height_px': safeH,
        'style': bgStyle,
      });
    }
  }

  final rawLayers = metadata['layers'] is List ? metadata['layers'] as List : const [];
  for (var i = 0; i < rawLayers.length; i++) {
    final layer = rawLayers[i];
    if (layer is! Map) continue;
    final foundBase = _appendLayer(
      layer.cast<String, dynamic>(),
      slots: slots,
      canvasW: safeW,
      canvasH: safeH,
      resources: resources,
      varDefaults: palettesInfo.defaults,
      indexHint: i,
    );
    if (foundBase) hasBaseLayer = true;
  }

  out['slots'] = slots;
  out['_v2HasBaseLayer'] = hasBaseLayer;
  return out;
}

class _PalettesAndDefaults {
  final Map<String, Map<String, String>> palettes;
  final String? defaultPalette;
  final Map<String, dynamic> defaults;
  const _PalettesAndDefaults(this.palettes, this.defaultPalette, this.defaults);
}

_PalettesAndDefaults _extractPalettesAndDefaults(Map<String, dynamic> variables) {
  final palettes = <String, Map<String, String>>{};
  final defaults = <String, dynamic>{};
  final values = variables['values'] is Map ? (variables['values'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
  final varDefaults = variables['defaults'] is Map ? (variables['defaults'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
  final defaultPalette = varDefaults['palette']?.toString();

  final roleSet = dynamicColorRoles.toSet();
  for (final entry in values.entries) {
    final k = entry.key;
    final v = entry.value;
    if (v is Map) {
      final modePref = varDefaults[k]?.toString() ?? defaultPalette;
      final picked = (modePref != null ? v[modePref] : null) ?? v['default'] ?? v['light'] ?? v['dark'] ?? (v.isNotEmpty ? v.values.first : null);
      if (picked != null) defaults[k] = picked;
      if (roleSet.contains(k)) {
        for (final modeEntry in v.entries) {
          final mode = modeEntry.key.toString();
          if (modeEntry.value is String) {
            palettes.putIfAbsent(mode, () => <String, String>{})[k] = modeEntry.value as String;
          }
        }
      }
    } else if (v != null) {
      defaults[k] = v;
    }
  }
  return _PalettesAndDefaults(palettes, defaultPalette, defaults);
}

dynamic _resolveRef(dynamic item, Map<String, dynamic> resources) {
  if (item is Map && item['ref'] is String) {
    return resources[item['ref']] ?? item;
  }
  return item;
}

String? _resolveColorRole(dynamic raw) {
  if (raw is Map && raw['var'] is String) {
    final v = raw['var'] as String;
    if (dynamicColorRoles.contains(v)) return v;
  }
  return null;
}

String? _resolveColorValue(dynamic raw, Map<String, dynamic> varDefaults) {
  if (raw is String) return raw;
  if (raw is Map) {
    final varName = raw['var']?.toString();
    if (varName != null && varDefaults[varName] is String) {
      return varDefaults[varName] as String;
    }
    if (raw['fallback'] is String) return raw['fallback'] as String;
    if (raw['value'] is String) return raw['value'] as String;
  }
  return null;
}

String? _resolveImageSrc(dynamic rawSrc, Map<String, dynamic> resources) {
  final resolved = _resolveRef(rawSrc, resources);
  if (resolved is String) return resolved;
  if (resolved is Map && resolved['src'] is String) return resolved['src'] as String;
  return null;
}

String _cqw(num px, double canvasW) => '${(px.toDouble() / canvasW) * 100}cqw';
String _cqh(num px, double canvasH) => '${(px.toDouble() / canvasH) * 100}cqh';

/// The box without the numbers that are none ("abc", 1e999): one bad layer would take the whole work down.
Map<String, dynamic> _finiteBox(Map box) {
  num? read(Object? v) {
    final n = v is num ? v : (v is String ? num.tryParse(v) : null);
    return n != null && n.isFinite ? n : null;
  }

  return {...box.cast<String, dynamic>(), for (final k in const ['x', 'y', 'width', 'height', 'rotation']) k: read(box[k])};
}

bool _appendLayer(
  Map<String, dynamic> layer, {
  required List<Map<String, dynamic>> slots,
  required double canvasW,
  required double canvasH,
  required Map<String, dynamic> resources,
  required Map<String, dynamic> varDefaults,
  required int indexHint,
  String? groupId,
}) {
  final rawType = layer['type']?.toString() ?? 'shape';
  final id = layer['id']?.toString() ?? 'layer-$indexHint';
  final box = layer['box'] is Map ? _finiteBox(layer['box'] as Map) : const <String, dynamic>{};

  // `oim:base` is rendered directly from the PNG IDAT pixels underneath live layers.
  if (rawType == 'image') {
    final img = layer['image'] is Map ? (layer['image'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
    final src = _resolveImageSrc(img['src'], resources);
    if (src == 'oim:base') return true;
  }

  final style = <String, dynamic>{};
  if (groupId != null) style['groupId'] = groupId;
  if (layer['opacity'] is num) {
    style['opacity'] = ((layer['opacity'] as num).toDouble() * 100).clamp(0, 100);
  }
  if (layer['visible'] == false) {
    style['isVisible'] = false;
  }
  if (layer['blend'] is String && layer['blend'] != 'normal') {
    style['v2Blend'] = layer['blend'];
  }
  if (box['rotation'] is num) style['rotation'] = box['rotation'];
  if (box['flipX'] == true) style['flipX'] = true;
  if (box['flipY'] == true) style['flipY'] = true;

  final wPx = (box['width'] as num?)?.toDouble();
  final hPx = (box['height'] as num?)?.toDouble();
  if (wPx != null) style['width'] = _cqw(wPx, canvasW);
  if (hPx != null) style['height'] = _cqh(hPx, canvasH);

  final xPx = (box['x'] as num?)?.toDouble() ?? 0.0;
  final yPx = (box['y'] as num?)?.toDouble() ?? 0.0;
  final xPct = (xPx / canvasW) * 100.0;
  final yPct = (yPx / canvasH) * 100.0;

  if (layer['corners'] != null) {
    final c = layer['corners'];
    if (c is num) {
      style['borderRadius'] = _cqw(c, canvasW);
    } else if (c is List && c.length == 4) {
      style['borderRadius'] = c.map((e) => e is num ? _cqw(e, canvasW) : '0px').join(' ');
    }
  }

  if (layer['effects'] is List) {
    _applyEffects(layer['effects'] as List, style, varDefaults, resources);
  }
  if (layer['animations'] is List) {
    _applyAnimations(layer['animations'] as List, style, canvasW);
  }
  if (layer['motion'] is Map) {
    final loop = (layer['motion'] as Map)['loop'];
    if (loop is Map) {
      style['sceneLoop'] = loop; // clips
      style['parallax'] = {'enabled': true, 'infinite': Map<String, dynamic>.from(loop)}; // moves
    }
  }

  final slot = <String, dynamic>{
    'id': id,
    if (layer['name'] != null) 'name': layer['name'],
    'position': [xPct, yPct],
    if (wPx != null) 'width_px': wPx,
    if (hPx != null) 'height_px': hPx,
    if (layer['languages'] != null) 'languages': layer['languages'],
    if (layer['visible'] == false) 'isVisible': false,
  };

  if (layer['interactions'] is List) {
    final states = _buildStates(layer['interactions'] as List);
    if (states != null) {
      slot['isInteractive'] = true;
      slot['states'] = states;
    }
  }

  if (rawType == 'group') {
    slot['type'] = 'group';
    // The group widget fills the canvas, so its rotation needs the box centre as pivot (web: around the box).
    if (wPx != null && hPx != null) {
      style['rotationPivot'] = [(xPx + wPx / 2) / canvasW * 100.0, (yPx + hPx / 2) / canvasH * 100.0];
    }
    slot['style'] = style;
    slots.add(slot);
    var foundBase = false;
    final children = layer['children'] is List ? layer['children'] as List : const [];
    for (var i = 0; i < children.length; i++) {
      final child = children[i];
      if (child is Map) {
        if (_appendLayer(
          child.cast<String, dynamic>(),
          slots: slots,
          canvasW: canvasW,
          canvasH: canvasH,
          resources: resources,
          varDefaults: varDefaults,
          indexHint: i,
          groupId: id,
        )) {
          foundBase = true;
        }
      }
    }
    return foundBase;
  }

  if (layer['mask'] is Map) {
    final mask = (layer['mask'] as Map).cast<String, dynamic>();
    slot['type'] = 'mask';
    style['maskMode'] = mask['mode'] ?? 'window';
    if (mask['feather'] is num) style['maskFeather'] = mask['feather'];
    if (mask['scope'] == 'group') style['maskCoverage'] = 'container';
    _applyGeometry(layer['geometry'], style, isMask: true);
    if (style['svgPath'] != null) style['maskSvgPath'] = style['svgPath'];
    if (style['geoShape'] != null) style['maskShape'] = style['geoShape'];
    _applyFills(layer['fills'], style, resources, varDefaults, isText: false);
    if (style['fillColor'] != null) style['maskBgColor'] = style['fillColor'];
    if (style['fillColorRole'] != null) style['maskBgColorRole'] = style['fillColorRole'];
    _applyStrokes(layer['strokes'], style, varDefaults);
    if (style['strokeColor'] != null) style['maskStrokeColor'] = style['strokeColor'];
    if (style['strokeColorRole'] != null) style['maskStrokeColorRole'] = style['strokeColorRole'];
    if (style['strokeWidth'] != null) style['maskStrokeWidth'] = style['strokeWidth'];
    slot['style'] = style;
    slots.add(slot);
    return false;
  }

  if (rawType == 'text') {
    final text = layer['text'] is Map ? (layer['text'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
    final font = text['font'] is Map ? (text['font'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
    slot['content'] = text['content'] ?? const <String, dynamic>{};
    if (text['align'] != null) {
      slot['align'] = text['align'];
      style['textAlign'] = text['align'];
    }
    if (font['family'] != null) style['fontFamily'] = font['family'];
    final size = font['size'];
    if (size is num) style['fontSize'] = _cqw(size, canvasW);
    // A size per language: {value, modes: {lang: size}}.
    if (size is Map && size['value'] is num) {
      style['fontSize'] = _cqw(size['value'] as num, canvasW);
      if (size['modes'] is Map) {
        style['fontSizeModes'] = {
          for (final e in (size['modes'] as Map).entries)
            if (e.value is num) e.key.toString(): _cqw(e.value as num, canvasW),
        };
      }
    }
    if (font['weight'] != null) style['fontWeight'] = font['weight'];
    if (font['italic'] == true) style['fontStyle'] = 'italic';
    if (text['lineHeight'] is num) style['lineHeight'] = text['lineHeight'];
    if (text['letterSpacing'] is num) style['letterSpacing'] = _cqw(text['letterSpacing'] as num, canvasW); // design px, like fontSize
    if (text['transform'] != null) style['textTransform'] = text['transform'];
    if (text['decoration'] != null) style['textDecoration'] = text['decoration'];
    final maxWidth = text['maxWidth'];
    // shortcut: a maxWidth per language takes its value in every language; add modes if a file needs them.
    final maxWidthPx = maxWidth is num ? maxWidth : maxWidth is Map && maxWidth['value'] is num ? maxWidth['value'] as num : null;
    if (maxWidthPx != null) style['maxWidth'] = _cqw(maxWidthPx, canvasW);
    if (text['marks'] is Map) style['marks'] = text['marks'];
    if (text['highlight'] is Map) style['textHighlight'] = text['highlight'];
    if (text['dropCap'] is Map) style['dropCap'] = text['dropCap'];
    _applyFills(layer['fills'], style, resources, varDefaults, isText: true);
    _applyTextStrokes(layer['strokes'], style, varDefaults);

    if (text['artistic'] is Map) {
      slot['type'] = 'artistic-text';
      final art = (text['artistic'] as Map).cast<String, dynamic>();
      if (art['preset'] != null) style['artisticPreset'] = art['preset'];
      if (art['curve'] is Map) {
        final curve = art['curve'] as Map;
        if (curve['type'] != null) style['curveType'] = curve['type'];
        if (curve['amount'] != null) style['curveAmount'] = curve['amount'];
      }
      if (art['extrusion'] is Map) {
        final ext = art['extrusion'] as Map;
        if (ext['depth'] != null) style['extrusionDepth'] = ext['depth'];
        if (ext['angle'] != null) style['extrusionAngle'] = ext['angle'];
        if (ext['color'] != null) style['extrusionColor'] = ext['color'];
        if (ext['shading'] != null) style['extrusionShading'] = ext['shading'];
      }
    } else {
      slot['type'] = 'text';
    }
  } else if (rawType == 'image') {
    final img = layer['image'] is Map ? (layer['image'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
    final src = _resolveImageSrc(img['src'], resources);
    slot['type'] = 'image';
    if (src != null) {
      slot['content'] = {'*': src};
      style['src'] = src;
    }
    if (img['crop'] is Map) style['imageCrop'] = img['crop'];
    if (img['flipX'] == true) style['flipX'] = true;
    if (img['flipY'] == true) style['flipY'] = true;
    if (img['filters'] is Map) _applyMediaFilters(img['filters'] as Map, style);
  } else if (rawType == 'lottie') {
    final lot = layer['lottie'] is Map ? (layer['lottie'] as Map).cast<String, dynamic>() : const <String, dynamic>{};
    slot['type'] = 'lottie';
    if (lot['src'] != null) slot['content'] = {'*': lot['src']};
    if (lot['loop'] != null) style['lottieLoop'] = lot['loop'];
  } else {
    slot['type'] = 'geo';
    _applyGeometry(layer['geometry'], style);
    _applyFills(layer['fills'], style, resources, varDefaults, isText: false);
    _applyStrokes(layer['strokes'], style, varDefaults);
    _applyPathStroke(layer['geometry'], box, style);
    final drawing = _drawingSvg(layer['geometry'], style);
    if (drawing != null) {
      slot['type'] = 'svg';
      style['svgRawXml'] = drawing;
      // A page state paints it again in its own colour.
      style['drawing'] = layer['geometry'];
    }
    if (id == 'background-pattern-slot' && style['fillType'] == 'pattern') {
      slot['is_background_pattern'] = true;
      style['backgroundType'] = 'pattern';
      if (style['fillPatternType'] != null) style['backgroundPatternType'] = style['fillPatternType'];
      if (style['fillPatternColor'] != null) style['backgroundPatternColor'] = style['fillPatternColor'];
      if (style['fillPatternColorRole'] != null) style['backgroundPatternColorRole'] = style['fillPatternColorRole'];
      if (style['fillPatternBgColor'] != null) style['backgroundPatternBgColor'] = style['fillPatternBgColor'];
      if (style['fillPatternBgColorRole'] != null) style['backgroundPatternBgColorRole'] = style['fillPatternBgColorRole'];
      if (style['fillPatternColors'] != null) style['backgroundPatternColors'] = style['fillPatternColors'];
      if (style['fillPatternScale'] != null) style['backgroundPatternScale'] = style['fillPatternScale'];
      for (final name in const ['Sizes', 'Counts', 'Dispersions', 'Svgs', 'Spread', 'Direction', 'Speed']) {
        if (style['fillPattern$name'] != null) style['backgroundPattern$name'] = style['fillPattern$name'];
      }
    } else if (style['fillType'] == 'pattern' && layer['geometry'] == null) {
      slot['type'] = 'pattern';
    }
  }

  slot['style'] = style;
  slots.add(slot);
  return false;
}

/// Canonical `@oim-media/core` `presetPath(name, 100, 100)` SVG strings in a `0..100` box.
const Map<String, String> _v2PresetPaths = {
  'arrow': 'M0 33.33L61.11 33.33L61.11 0L100 50L61.11 100L61.11 66.67L0 66.67Z',
  'blob': 'M49.9 0C81.09 0 102.3 18.75 99.8 50C97.31 81.25 81.09 100 49.9 100C18.71 100 0 81.25 0 50C0 18.75 18.71 0 49.9 0Z',
  'circle': 'M0 50A50 50 0 1 1 100 50A50 50 0 1 1 0 50Z',
  'star': 'M50 0L62 38.71L100 38.71L69 61.29L80 100L50 76.34L20 100L31 61.29L0 38.71L38 38.71Z',
  'cloud': 'M17.61 100C-3.25 100 -6.94 60.86 13.92 54.05C4.11 23.41 29.88 9.8 42.15 26.82C45.83 -7.22 78.96 -10.62 82.64 26.82C104.73 23.41 105.95 67.66 85.09 71.07C85.09 88.09 82.64 100 70.37 100Z',
  'arch': 'M50 0L50 0A50 50 0 0 1 100 50L100 100A0 0 0 0 1 100 100L0 100A0 0 0 0 1 0 100L0 50A50 50 0 0 1 50 0Z',
  'triangle': 'M50 0L100 100L0 100Z',
  'diamond': 'M50 0L100 50L50 100L0 50Z',
  'hexagon': 'M22.22 0L77.78 0L100 50L77.78 100L22.22 100L0 50Z',
  'pentagon': 'M50 0L100 38.24L80.87 100L19.13 100L0 38.24Z',
  'octagon': 'M27.78 0L72.22 0L100 27.78L100 72.22L72.22 100L27.78 100L0 72.22L0 27.78Z',
  'heart': 'M50 100C4.36 66.4 -12.76 30.4 10.06 8.79C27.18 -8.01 50 0.39 50 24.4C50 0.39 72.82 -8.01 89.94 8.79C112.76 30.4 95.64 66.4 50 100Z',
  'cross': 'M33.33 0L66.67 0L66.67 33.33L100 33.33L100 66.67L66.67 66.67L66.67 100L33.33 100L33.33 66.67L0 66.67L0 33.33L33.33 33.33Z',
  'moon': 'M100 0C44.78 0 0 22.39 0 50C0 77.61 44.78 100 100 100C55.56 83.33 55.56 16.67 100 0Z',
  'drop': 'M50 0C70 22.22 100 44.44 100 66.67C100 85 77.5 100 50 100C22.5 100 0 85 0 66.67C0 44.44 30 22.22 50 0Z',
  'bolt': 'M68.75 0L0 58.89L43.75 58.89L25 100L100 38.89L57.81 38.89L84.38 0Z',
  'flower': 'M67.21 39.17C89.16 32.8 102.4 37.85 99.64 50C102.4 62.15 89.16 67.2 67.21 60.83C83.2 78.27 85.85 93.43 74.82 96.92C66.55 105.58 55.85 95.6 50 71.66C44.15 95.6 33.45 105.58 25.18 96.92C14.15 93.43 16.8 78.27 32.79 60.83C10.84 67.2 -2.4 62.15 0.36 50C-2.4 37.85 10.84 32.8 32.79 39.17C16.8 21.73 14.15 6.57 25.18 3.08C33.45 -5.58 44.15 4.4 50 28.34C55.85 4.4 66.55 -5.58 74.82 3.08C85.85 6.57 83.2 21.73 67.21 39.17Z',
  'burst': 'M100 50L86.44 59.78L93.33 75L76.67 76.67L75 93.33L59.78 86.44L50 100L40.22 86.44L25 93.33L23.33 76.67L6.67 75L13.56 59.78L0 50L13.56 40.22L6.67 25L23.33 23.33L25 6.67L40.22 13.56L50 0L59.78 13.56L75 6.67L76.67 23.33L93.33 25L86.44 40.22Z',
};

/// Canonical `@oim-media/core` `maskOutlinePath({ geoShape }, { x: 0, y: 0, width: 100, height: 100 })` SVG strings.
const Map<String, String> _v2MaskPaths = {
  'circle': 'M50 0C77.61 0 100 22.39 100 50C100 77.61 77.61 100 50 100C22.39 100 0 77.61 0 50C0 22.39 22.38 0 50 0Z',
  'star': 'M50 -3.33L63.33 36.67L105.56 36.67L71.11 60L83.33 100L50 75.56L16.67 100L28.89 60L-5.56 36.67L36.67 36.67Z',
  'triangle': 'M50 0L100 94.44L0 94.44Z',
  'diamond': 'M50 0L100 50L50 100L0 50Z',
  'hexagon': 'M22.22 0L77.78 0L100 50L77.78 100L22.22 100L0 50Z',
  'pentagon': 'M50 0L99.67 36.11L80.67 94.44L19.33 94.44L0.33 36.11Z',
  'octagon': 'M27.78 0L72.22 0L100 27.78L100 72.22L72.22 100L27.78 100L0 72.22L0 27.78Z',
  'heart': 'M50 92.22C5.56 61.11 -11.11 27.78 11.11 7.78C27.78 -7.78 50 0 50 22.22C50 0 72.22 -7.78 88.89 7.78C111.11 27.78 94.44 61.11 50 92.22Z',
  'cloud': 'M22.22 88.89C3.33 88.89 0 63.33 18.89 58.89C10 38.89 33.33 30 44.44 41.11C47.78 18.89 77.78 16.67 81.11 41.11C101.11 38.89 102.22 67.78 83.33 70C83.33 81.11 81.11 88.89 70 88.89Z',
  'arch': 'M0 100L0 50C0 22.39 22.39 0 50 0C77.61 0 100 22.39 100 50L100 100Z',
  'cross': 'M33.33 0L66.67 0L66.67 33.33L100 33.33L100 66.67L66.67 66.67L66.67 100L33.33 100L33.33 66.67L0 66.67L0 33.33L33.33 33.33Z',
  'moon': 'M50 0C22.39 0 0 22.39 0 50C0 77.61 22.39 100 50 100C27.78 83.33 27.78 16.67 50 0Z',
  'drop': 'M50 0C63.33 22.22 83.33 44.44 83.33 66.67C83.33 85 68.33 100 50 100C31.67 100 16.67 85 16.67 66.67C16.67 44.44 36.67 22.22 50 0Z',
  'bolt': 'M63.33 0L14.44 58.89L45.56 58.89L32.22 100L85.56 38.89L55.56 38.89L74.44 0Z',
  'flower': 'M67.33 40C89.44 34.11 102.78 38.78 100 50C102.78 61.22 89.44 65.89 67.33 60C83.44 76.11 86.11 90.11 75 93.33C66.67 101.33 55.89 92.11 50 70C44.11 92.11 33.33 101.33 25 93.33C13.89 90.11 16.56 76.11 32.67 60C10.56 65.89 -2.78 61.22 0 50C-2.78 38.78 10.56 34.11 32.67 40C16.56 23.89 13.89 9.89 25 6.67C33.33 -1.33 44.11 7.89 50 30C55.89 7.89 66.67 -1.33 75 6.67C86.11 9.89 83.44 23.89 67.33 40Z',
  'burst': 'M100 50L86.44 59.78L93.33 75L76.67 76.67L75 93.33L59.78 86.44L50 100L40.22 86.44L25 93.33L23.33 76.67L6.67 75L13.56 59.78L0 50L13.56 40.22L6.67 25L23.33 23.33L25 6.67L40.22 13.56L50 0L59.78 13.56L75 6.67L76.67 23.33L93.33 25L86.44 40.22Z',
};

void _setPresetPath(String name, Map<String, dynamic> style, {bool isMask = false}) {
  final d = (isMask ? _v2MaskPaths : _v2PresetPaths)[name];
  if (d != null) {
    style['svgPath'] = d;
    style['svgViewBox'] = '0 0 100 100';
    if (!isMask) style['strokeInside'] = true;
  } else {
    style['geoShape'] = name;
  }
}

/// A path that carries its own stroke (an icon: `fill` none, `stroke` set) shows it when the
/// layer has no visible stroke of its own. Its width is in viewBox units, so it scales with the box.
void _applyPathStroke(dynamic rawGeo, dynamic box, Map<String, dynamic> style) {
  if (rawGeo is! Map || rawGeo['kind'] != 'paths') return;
  final paths = rawGeo['paths'];
  if (paths is! List || paths.isEmpty || paths.first is! Map) return;
  final p = paths.first as Map;
  final stroke = p['stroke']?.toString();
  final width = p['strokeWidth'];
  final own = style['strokeWidth'];
  if (stroke == null || stroke == 'none' || width is! num || (own is num && own > 0)) return;
  final vb = rawGeo['viewBox'];
  final vbW = vb is List && vb.length == 4 && vb[2] is num && (vb[2] as num) > 0 ? (vb[2] as num).toDouble() : 100.0;
  final boxW = box is Map && box['width'] is num ? (box['width'] as num).toDouble() : vbW;
  style['strokeColor'] = stroke;
  style['strokeWidth'] = width * boxW / vbW;
  if (p['join'] is String) style['strokeJoin'] = p['join'];
}

void _applyGeometry(dynamic rawGeo, Map<String, dynamic> style, {bool isMask = false}) {
  if (rawGeo is! Map) return;
  final kind = rawGeo['kind']?.toString();
  final trim = rawGeo['trim'];
  if (!isMask && trim is Map) {
    if (trim['start'] is num) style['trimStart'] = trim['start'];
    if (trim['end'] is num) style['trimEnd'] = trim['end'];
  }
  switch (kind) {
    case 'ellipse':
      _setPresetPath('circle', style, isMask: isMask);
    case 'line':
      style['geoShape'] = 'line';
    case 'star':
      _setPresetPath('star', style, isMask: isMask);
    case 'polygon':
      final sides = (rawGeo['sides'] as num?)?.toInt() ?? 6;
      final shape = switch (sides) {
        3 => 'triangle',
        5 => 'pentagon',
        6 => 'hexagon',
        8 => 'octagon',
        _ => 'rectangle',
      };
      _setPresetPath(shape, style, isMask: isMask);
    case 'preset':
      if (rawGeo['name'] != null) _setPresetPath(rawGeo['name'].toString(), style, isMask: isMask);
    case 'paths':
      final paths = rawGeo['paths'];
      if (paths is List && paths.isNotEmpty && paths.first is Map) {
        final d = (paths.first as Map)['d']?.toString();
        if (d != null) style['svgPath'] = d;
      }
      final vb = rawGeo['viewBox'];
      if (vb is List && vb.length == 4) {
        style['svgViewBox'] = vb.join(' ');
      }
    default:
      style['geoShape'] = 'rectangle';
  }
}

void _applyFills(
  dynamic rawFills,
  Map<String, dynamic> style,
  Map<String, dynamic> resources,
  Map<String, dynamic> varDefaults, {
  required bool isText,
}) {
  if (rawFills is! List) return;
  for (final item in rawFills) {
    final fill = _resolveRef(item, resources);
    if (fill is! Map) continue;
    final kind = fill['kind']?.toString();
    if (kind == 'color') {
      final role = _resolveColorRole(fill['value']);
      final val = _resolveColorValue(fill['value'], varDefaults);
      if (isText) {
        if (role != null) {
          style['colorRole'] ??= role;
          style['fillColorRole'] ??= role;
        }
        if (val != null) {
          style['color'] ??= val;
          style['fillColor'] ??= val;
        }
      } else {
        if (role != null) style['fillColorRole'] ??= role;
        if (val != null) style['fillColor'] ??= val;
      }
    } else if (kind == 'gradient') {
      if (isText && fill['preset'] is String) {
        style['textGradientType'] ??= fill['preset'];
      }
      final grad = fill['gradient'] ?? oimGradientPresets[fill['preset']];
      if (grad is Map) {
        final css = _gradientToCss(grad, varDefaults);
        if (css != null) {
          style['fillType'] = 'gradient';
          style['fillGradient'] = css;
        }
      }
    } else if (kind == 'image') {
      final src = _resolveImageSrc(fill['src'], resources);
      if (src != null) {
        style['fillType'] = 'image';
        style['fillImage'] = src;
        if (fill['crop'] is Map) style['fillImageCrop'] = fill['crop'];
        if (fill['flipX'] == true) style['fillImageFlipX'] = true;
        if (fill['flipY'] == true) style['fillImageFlipY'] = true;
        if (fill['filters'] is Map) _applyMediaFilters(fill['filters'] as Map, style);
      }
    } else if (kind == 'texture' && fill['texture'] is Map && !isText) {
      // Drawn over the other fills; its opacity is the colour's alpha (core texture-css, default 0.2).
      final tex = (fill['texture'] as Map).cast<String, dynamic>();
      style['fillTexture'] = {
        ...tex,
        'color': _resolveColorValue(tex['color'], varDefaults) ?? (tex['color'] is String ? tex['color'] : '#ffffff'),
        'opacity': (fill['opacity'] as num?)?.toDouble() ?? 0.2,
      };
    } else if (kind == 'generative' && fill['generative'] is Map) {
      style['fillType'] = 'generative';
      style['fillGenerative'] = fill['generative'];
    } else if (kind == 'pattern' && fill['pattern'] is Map) {
      final pat = (fill['pattern'] as Map).cast<String, dynamic>();
      style['fillType'] = 'pattern';
      // As on the web: a pattern of own figures needs no preset.
      style['fillPatternType'] = pat['preset'] ?? 'clouds';
      if (pat['bg'] != null) {
        final bgRole = _resolveColorRole(pat['bg']);
        final bgVal = _resolveColorValue(pat['bg'], varDefaults) ?? (pat['bg'] is String ? pat['bg'] as String : null);
        if (bgRole != null) style['fillPatternBgColorRole'] = bgRole;
        if (bgVal != null) style['fillPatternBgColor'] = bgVal;
      }
      if (pat['colors'] is List && (pat['colors'] as List).isNotEmpty) {
        final rawColors = pat['colors'] as List;
        final fgRole = _resolveColorRole(rawColors.first);
        if (fgRole != null) style['fillPatternColorRole'] = fgRole;
        final resolvedColors = rawColors
            .map((c) => _resolveColorValue(c, varDefaults) ?? (c is String ? c : null))
            .whereType<String>()
            .toList();
        if (resolvedColors.isNotEmpty) {
          style['fillPatternColor'] = resolvedColors.first;
          style['fillPatternColors'] = resolvedColors;
        }
      }
      if (pat['scale'] != null) style['fillPatternScale'] = pat['scale'];
      for (final MapEntry(:key, :value) in const {'sizes': 'Sizes', 'counts': 'Counts', 'dispersions': 'Dispersions', 'svgs': 'Svgs', 'spread': 'Spread'}.entries) {
        if (pat[key] != null) style['fillPattern$value'] = pat[key];
      }
      final motion = pat['motion'];
      if (motion is Map) {
        style['fillPatternDirection'] = motion['direction'];
        if (motion['period'] is num) style['fillPatternSpeed'] = motion['period'];
      }
      // The tile the file carries is what the web paints; without it the preset is regenerated with another layout.
      final tileSvg = _tileToSvg(pat['tile']);
      if (tileSvg != null) style['svgRawXml'] = tileSvg;
    }
  }
}

/// A 2.0 pattern `tile` ({viewBox, paths}) as the SVG markup `storedPatternTile` paints.
String? _tileToSvg(dynamic tile) => tile is Map ? pathsToSvg(tile) : null;

/// One path that takes the layer's fill: a figure. One that brings its own fill is a drawing, as on the web.
bool _isFigure(List paths) {
  if (paths.length != 1 || paths.first is! Map) return paths.isEmpty;
  final p = paths.first as Map;
  return p['fillGradient'] == null && (p['fill'] == null || p['fill'] == 'none');
}

/// A drawing of several paths (web `drawingSvg`) as SVG markup; null for a figure, a trim or a
/// fill that is not a flat colour, which the shape route paints.
// shortcut: colours are baked from the default palette, so a palette switch does not recolour it; read roles if a drawing ever needs one.
String? _drawingSvg(dynamic geo, Map<String, dynamic> style) {
  if (geo is! Map || geo['kind'] != 'paths' || geo['trim'] != null) return null;
  if (geo['paths'] is! List || _isFigure(geo['paths'] as List) || style['fillType'] != null) return null;
  final fill = style['fillColor']?.toString();
  final stroke = style['strokeColor']?.toString();
  return pathsToSvg(geo, fill: fill ?? stroke, stroke: stroke ?? fill);
}

/// `{viewBox, paths}` as SVG; a path's `currentColor` takes [fill] or [stroke] when given.
String? pathsToSvg(Map geo, {String? fill, String? stroke}) {
  if (geo['paths'] is! List || geo['viewBox'] is! List) return null;
  String? colour(dynamic v, String? current) => v == 'currentColor' ? (current ?? 'currentColor') : v?.toString();
  final defs = StringBuffer();
  var ids = 0;
  // A path's own gradient wins over its colour, as core's pathsToSvg writes it.
  String? gradient(dynamic g) {
    if (g is! Map || g['stops'] is! List) return null;
    final id = 'pg${ids++}';
    final linear = g['type'] != 'radial';
    final tag = linear ? 'linearGradient' : 'radialGradient';
    final keys = linear ? ['x1', 'y1', 'x2', 'y2'] : ['cx', 'cy', 'r', 'fx', 'fy'];
    defs.write('<$tag id="$id"');
    if (g['units'] != null) defs.write(' gradientUnits="${g['units']}"');
    for (final k in keys) {
      if (g[k] != null) defs.write(' $k="${g[k]}"');
    }
    defs.write('>');
    for (final st in g['stops'] as List) {
      if (st is! Map) continue;
      defs.write('<stop offset="${st['offset']}" stop-color="${st['color']}"');
      if (st['opacity'] != null) defs.write(' stop-opacity="${st['opacity']}"');
      defs.write('/>');
    }
    defs.write('</$tag>');
    return 'url(#$id)';
  }
  final out = StringBuffer();
  for (final p in geo['paths'] as List) {
    if (p is! Map || p['d'] is! String) continue;
    out.write('<path d="${p['d']}" fill="${gradient(p['fillGradient']) ?? colour(p['fill'], fill) ?? 'none'}"');
    final s = gradient(p['strokeGradient']) ?? colour(p['stroke'], stroke);
    if (s != null) out.write(' stroke="$s"');
    const attrs = {'strokeWidth': 'stroke-width', 'fillRule': 'fill-rule', 'cap': 'stroke-linecap', 'join': 'stroke-linejoin', 'opacity': 'opacity'};
    attrs.forEach((key, attr) {
      if (p[key] != null) out.write(' $attr="${p[key]}"');
    });
    if (p['dash'] is List && (p['dash'] as List).any((v) => v is num && v > 0)) {
      // flutter_svg draws nothing after a zero-length dash; SVG draws a point there, which a round
      // or square cap turns into a dot. A hair-thin dash does the same.
      final dash = (p['dash'] as List).map((v) => v == 0 ? 0.001 : v).join(' ');
      out.write(' stroke-dasharray="$dash"');
    }
    if (p['transform'] is List) out.write(' transform="matrix(${(p['transform'] as List).join(' ')})"');
    out.write('/>');
  }
  final head = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(geo['viewBox'] as List).join(' ')}">';
  return '$head${defs.isEmpty ? '' : '<defs>$defs</defs>'}$out</svg>';
}

String? _gradientToCss(Map grad, Map<String, dynamic> varDefaults) {
  final type = grad['type']?.toString() ?? 'linear';
  final stops = grad['stops'];
  if (stops is! List || stops.isEmpty) return null;
  final stopStrs = <String>[];
  for (final s in stops) {
    if (s is! Map) continue;
    final color = _resolveColorValue(s['color'], varDefaults) ?? '#000000';
    final at = s['at'];
    if (at is num) {
      final pct = at <= 1 ? at * 100 : at;
      stopStrs.add('$color ${pct.toStringAsFixed(2)}%');
    } else {
      stopStrs.add(color);
    }
  }
  if (stopStrs.isEmpty) return null;
  if (type == 'radial') {
    return 'radial-gradient(${stopStrs.join(', ')})'; // no shape: CSS's farthest-corner ellipse, as core's gradientCss
  }
  if (type == 'linear') {
    final angle = (grad['angle'] as num?)?.toDouble() ?? 180.0;
    return 'linear-gradient(${angle}deg, ${stopStrs.join(', ')})';
  }
  return null;
}

void _applyTextStrokes(dynamic rawStrokes, Map<String, dynamic> style, Map<String, dynamic> varDefaults) {
  if (rawStrokes is! List) return;
  for (final raw in rawStrokes) {
    if (raw is! Map) continue;
    final align = raw['align']?.toString();
    final width = raw['width'];
    final paint = raw['paint'];
    String? color;
    if (paint is Map && paint['kind'] == 'color') {
      color = _resolveColorValue(paint['value'], varDefaults);
    }
    if (align == 'inside') {
      if (width is num) style['innerStrokeWidth'] ??= width;
      if (color != null) style['innerStrokeColor'] ??= color;
    } else {
      if (width is num) style['outerStrokeWidth'] ??= width;
      if (color != null) style['outerStrokeColor'] ??= color;
    }
  }
}

void _applyStrokes(dynamic rawStrokes, Map<String, dynamic> style, Map<String, dynamic> varDefaults) {
  if (rawStrokes is! List || rawStrokes.isEmpty || rawStrokes.first is! Map) return;
  final s = (rawStrokes.first as Map).cast<String, dynamic>();
  if (s['width'] is num) style['strokeWidth'] = s['width'];
  // v2 strokes sit centred on the outline, half inside and half outside (the editor and web player).
  style['strokeCentered'] = true;
  if (s['style'] != null) style['strokeStyle'] = s['style'];
  if (s['cap'] is String) style['strokeCap'] = s['cap'];
  if (s['join'] is String) style['strokeJoin'] = s['join'];
  if (s['dash'] is List) style['strokeDash'] = s['dash'];
  final paint = s['paint'];
  if (paint is Map && paint['kind'] == 'color') {
    final role = _resolveColorRole(paint['value']);
    final val = _resolveColorValue(paint['value'], varDefaults);
    if (role != null) style['strokeColorRole'] = role;
    if (val != null) style['strokeColor'] = val;
  }
  // A gradient on a shape's stroke; SVG has no conic one, so the web draws none either.
  final width = s['width'];
  if (paint is Map && paint['kind'] == 'gradient' && s['align'] == null && width is num && width > 0) {
    final grad = paint['gradient'] ?? oimGradientPresets[paint['preset']];
    final css = grad is Map && grad['type'] != 'conic' ? _gradientToCss(grad, varDefaults) : null;
    if (css != null) style['strokeGradient'] = css;
  }
}

void _applyMediaFilters(Map filters, Map<String, dynamic> style) {
  // v2 stores factors (1.08); the player reads 1.x percentages (108).
  if (filters['preset'] != null) style['filterPreset'] = filters['preset'];
  if (filters['blur'] != null) style['filterBlur'] = filters['blur'];
  if (filters['brightness'] is num) style['filterBrightness'] = (filters['brightness'] as num) * 100;
  if (filters['contrast'] is num) style['filterContrast'] = (filters['contrast'] as num) * 100;
  if (filters['saturate'] is num) style['filterSaturate'] = (filters['saturate'] as num) * 100;
  if (filters['hueRotate'] != null) style['filterHueRotate'] = filters['hueRotate'];
}

void _applyEffects(List effects, Map<String, dynamic> style, Map<String, dynamic> varDefaults, Map<String, dynamic> resources) {
  final out = <Map<String, dynamic>>[];
  for (final item in effects) {
    if (item is! Map) continue;
    final kind = item['kind']?.toString();
    if (kind == 'shadow') {
      final col = _resolveColorValue(item['color'], varDefaults);
      final role = _resolveColorRole(item['color']);
      out.add({
        'type': 'drop-shadow',
        'enabled': item['enabled'] != false,
        'x': item['x'] ?? 0,
        'y': item['y'] ?? 4,
        'blur': item['blur'] ?? 12,
        if (item['spread'] != null) 'spread': item['spread'],
        if (item['opacity'] != null) 'opacity': item['opacity'],
        if (col != null) 'color': col,
        if (role != null) 'colorRole': role,
      });
    } else if (kind == 'glow') {
      out.add({
        'type': 'glow',
        'radius': item['radius'] ?? item['blur'] ?? 16,
        if (_resolveColorValue(item['color'], varDefaults) != null) 'color': _resolveColorValue(item['color'], varDefaults),
        if (_resolveColorRole(item['color']) != null) 'colorRole': _resolveColorRole(item['color']),
      });
    } else if (kind == 'backdrop') {
      if (item['preset'] != null) style['backdropPreset'] = item['preset'];
      if (item['blur'] is num) style['backdropBlur'] = item['blur'];
      _applyMediaFilters(item, style['backdropColors'] = <String, dynamic>{});
    } else if (kind == 'blur') {
      out.add({'type': 'blur', 'radius': item['radius'] ?? item['blur'] ?? 8});
    } else if (kind == 'color-grade') {
      out.add({'type': 'color-grade', 'preset': item['preset'], 'intensity': item['intensity'] ?? 100});
    } else if (kind == 'texture') {
      out.add({
        'type': 'texture',
        'preset': item['preset'],
        if (item['intensity'] != null) 'intensity': item['intensity'],
        if (item['scale'] != null) 'scale': item['scale'],
        if (item['blend'] != null) 'blend': item['blend'],
        if (item['color'] != null) 'color': _resolveColorValue(item['color'], varDefaults) ?? item['color'],
        if (item['image'] case final Map image) 'image': {...image.cast<String, dynamic>(), 'src': _resolveImageSrc(image['src'], resources)},
      });
    } else if (kind == 'filter') {
      _applyMediaFilters(item, style);
    } else if (kind == 'grain') {
      style['grain'] = true;
      if (item['intensity'] != null) style['grainIntensity'] = item['intensity'];
      if (item['size'] != null) style['grainSize'] = item['size'];
      if (item['blend'] != null) style['grainBlend'] = item['blend'];
    }
  }
  if (out.isNotEmpty) style['effects'] = out;
}

double? _finite(Object? v) => v is num && v.isFinite ? v.toDouble() : null;

const _timedTextPresets = {'typewriter', 'wave-chars', 'glitch-cyberpunk', 'glitch-slice'};

/// The frames of a reveal preset, hidden to shown (core `revealFrames`), or null for another name.
List<Map<String, dynamic>>? _revealKeyframes(String? preset, double durationSec, double canvasW) {
  final from = switch (preset) {
    'fade' || 'fade-in' => const <String, dynamic>{},
    'slide-up' => {'y': 0.04 * canvasW},
    'slide-down' => {'y': -0.04 * canvasW},
    'slide-left' => {'x': 0.04 * canvasW},
    'slide-right' => {'x': -0.04 * canvasW},
    'scale' || 'zoom-in' => {'s': 0.92},
    _ => null,
  };
  if (from == null) return null;
  return [
    {'t': 0.0, 'o': 0, ...from},
    {'t': durationSec, 'o': 1, for (final k in from.keys) k: k == 's' ? 1 : 0},
  ];
}

void _applyAnimations(List animations, Map<String, dynamic> style, double canvasW) {

  final motion = <String, dynamic>{};
  for (final item in animations) {
    if (item is! Map) continue;
    final on = item['on']?.toString() ?? 'load';
    final target = item['target']?.toString();
    final preset = item['preset']?.toString();
    final durMs = (item['duration'] as num?)?.toDouble();
    final durSec = durMs != null ? (durMs >= 10 ? durMs / 1000.0 : durMs) : null;
    final delayMs = (item['delay'] as num?)?.toDouble() ?? 0.0;
    final delaySec = delayMs >= 10 ? delayMs / 1000.0 : delayMs;

    // Only a target makes it a text's: on the layer, or on another trigger, `slide-up` moves the whole layer.
    if (target == 'chars' || target == 'words' || target == 'lines') {
      if (on != 'load' && on != 'loop') continue;
      if (style['textAnimationType'] != null) continue;
      final params = item['params'] is Map ? item['params'] as Map : const {};
      style['textAnimationType'] = preset ?? 'fade-chars';
      // `stagger` is milliseconds and wins; `params.speed` is the same gap in seconds (chars a second for a typewriter).
      final stagger = _timedTextPresets.contains(preset) ? null : _finite(item['stagger']);
      final speed = stagger != null ? stagger / 1000 : _finite(params['speed']);
      if (speed != null) style['textAnimationSpeed'] = speed;
      final intensity = _finite(params['intensity']);
      if (intensity != null) style['textAnimationIntensity'] = intensity;
      if (params['cursor'] is bool) style['typewriterCursor'] = params['cursor'];
      style['textAnimationDelay'] = delaySec;
      continue;
    }

    final tracks = item['tracks'] is List && (item['tracks'] as List).isNotEmpty ? item['tracks'] as List : null;
    if (on == 'hover' && tracks == null && preset != null) {
      motion['hover'] ??= preset.replaceFirst('hover-', '');
      continue;
    }

    // `enter` is how an action shows the layer: it does not play on load.
    if (on == 'enter') {
      style['reveal'] ??= {
        'effect': preset == 'fade-in' ? 'fade' : (preset == 'zoom-in' ? 'scale' : (preset ?? 'fade')),
        if (durMs != null) 'duration': durMs,
        if (item['easing'] != null) 'easing': item['easing'],
      };
      continue;
    }

    // As `animationCycle` in core: `loop` means load + forever, anything else once unless it says.
    final repeat = item['repeat']?.toString() ?? (on == 'loop' ? 'forever' : 'once');
    final loads = on == 'load' || on == 'loop';
    final effectiveDur = durSec != null && durSec > 0 ? durSec : (on == 'hover' ? 0.2 : 1.0);
    final reveal = tracks == null ? _revealKeyframes(preset, effectiveDur, canvasW) : null;
    if (tracks != null || reveal != null) {
      final cycle = <String, dynamic>{
        'duration': effectiveDur,
        'delay': delaySec,
        'repeat': repeat,
        // Over the whole lap; each keyframe's own `e` shapes its stretch.
        'easing': item['easing'] ?? (tracks == null ? 'ease-out' : 'linear'),
        'keyframes': reveal ?? _tracksToKeyframes(repeat == 'forever' ? [for (final t in tracks!) _seamlessTrack(t)] : tracks!, effectiveDur),
      };
      if (on == 'hover') {
        motion['hoverCycle'] ??= {...cycle, 'trigger': 'action'};
        continue;
      }
      // shortcut: one entrance and one loop play together; of any other mix the last one stays, until a file needs more.
      final behindEntrance = repeat == 'forever' && loads &&
          motion['repeat'] == 'once' && motion['keyframes'] != null && motion['trigger'] == null;
      if (behindEntrance) {
        motion['then'] = cycle;
        continue;
      }
      // The other way round in the file: the loop goes behind the entrance.
      final loopFirst = repeat != 'forever' && loads && motion['trigger'] == null && motion['then'] == null &&
          (motion['loop'] != null || motion['repeat'] == 'forever');
      final loop = loopFirst ? {for (final k in const ['loop', 'duration', 'delay', 'repeat', 'easing', 'keyframes']) if (motion.containsKey(k)) k: motion.remove(k)} : null;
      motion.remove('then');
      motion.addAll(cycle);
      if (loop != null) motion['then'] = loop;
      if (on == 'action' || on == 'press') motion['trigger'] = 'action';
      if (on == 'press') motion['press'] = true;
    } else if (loads && repeat == 'forever' && preset != null) {
      final loop = <String, dynamic>{
        'loop': preset.replaceFirst('loop-', ''),
        if (durSec != null) 'duration': durSec,
        if (delaySec > 0) 'delay': delaySec,
        if (item['easing'] != null) 'easing': item['easing'],
      };
      if (motion['repeat'] == 'once' && motion['keyframes'] != null && motion['trigger'] == null) {
        motion['then'] = loop;
      } else {
        motion.addAll(loop);
      }
    }
  }
  if (motion.isNotEmpty) style['animation'] = motion;
}

/// `seamlessTrack` in core: a looping rotation written as 0 → 180 → 0 keeps turning (0 → 180 → 360)
/// instead of spinning back each lap.
dynamic _seamlessTrack(dynamic tr) {
  if (tr is! Map || (tr['property'] ?? tr['prop']) != 'rotation') return tr;
  final frames = tr['keyframes'] ?? tr['frames'];
  if (frames is! List || frames.length < 2 || frames.any((f) => f is! Map || f['v'] is! num)) return tr;
  if (((frames.last['v'] as num) - (frames.first['v'] as num)).abs() > 1e-6) return tr;
  num offset = 0;
  var changed = false;
  final out = <Map>[];
  for (var i = 0; i < frames.length; i++) {
    final f = frames[i] as Map;
    if (i > 0) {
      final step = (f['v'] as num) - (frames[i - 1]['v'] as num);
      if (step.abs() > 180) {
        offset -= step.sign * 360;
        changed = true;
      }
    }
    out.add(offset == 0 ? f : {...f, 'v': (f['v'] as num) + offset});
  }
  return changed ? {...tr, 'keyframes': out} : tr;
}

/// Core `trackFrames`: one frame per keyframe time of any track, and every track's value in each of them.
List<Map<String, dynamic>> _tracksToKeyframes(List tracks, double durationSec) {
  final byTime = <double, Map<String, dynamic>>{};
  final values = <String, List<Map>>{};
  const propMap = {
    'x': 'x',
    'y': 'y',
    'rotation': 'r',
    'scale': 's',
    'opacity': 'o',
    'blur': 'b',
    'trimStart': 'ts',
    'trimEnd': 'te',
  };
  for (final tr in tracks) {
    if (tr is! Map) continue;
    // The schema names them property and keyframes; prop and frames were a draft's.
    final prop = propMap[(tr['property'] ?? tr['prop'])?.toString()];
    final frames = tr['keyframes'] ?? tr['frames'];
    if (prop == null || frames is! List) continue;
    final own = [for (final f in frames) if (f is Map && _finite(f['t']) != null && _finite(f['v']) != null) f]
      ..sort((a, b) => (a['t'] as num).compareTo(b['t'] as num));
    if (own.isEmpty) continue;
    values[prop] = own;
    for (final f in own) {
      final t = (f['t'] as num).toDouble();
      final row = byTime.putIfAbsent(t, () => <String, dynamic>{'t': t * durationSec});
      if (f['e'] != null) row['e'] = f['e'];
    }
  }
  final times = byTime.keys.toList()..sort();
  for (final t in times) {
    values.forEach((prop, own) => byTime[t]![prop] = _valueAt(own, t));
  }
  return [for (final t in times) byTime[t]!];
}

/// Core `valueAt`: a track's value at [t], straight between its keyframes.
num _valueAt(List<Map> own, double t) {
  num at(int i) => own[i]['t'] as num;
  num v(int i) => own[i]['v'] as num;
  if (t <= at(0)) return v(0);
  for (var i = 1; i < own.length; i++) {
    if (t == at(i)) return v(i);
    if (t < at(i)) return v(i - 1) + (v(i) - v(i - 1)) * (t - at(i - 1)) / (at(i) - at(i - 1));
  }
  return v(own.length - 1);
}

Map<String, dynamic>? _buildStates(List interactions) {
  final activeActions = <Map<String, dynamic>>[];
  final hoverActions = <Map<String, dynamic>>[];
  for (final inter in interactions) {
    if (inter is! Map) continue;
    final on = inter['on']?.toString();
    final acts = inter['actions'];
    if (acts is! List) continue;
    for (final a in acts) {
      if (a is! Map) continue;
      final mapped = <String, dynamic>{
        'type': a['type'],
        'target': a['target'],
        if (a['value'] != null) 'value': a['value'],
      };
      if (on == 'hover') {
        hoverActions.add(mapped);
      } else if (on == 'press') {
        activeActions.add(mapped);
      }
    }
  }
  if (activeActions.isEmpty && hoverActions.isEmpty) return null;
  return {
    if (activeActions.isNotEmpty) 'active': {'actions': activeActions},
    if (hoverActions.isNotEmpty) 'hover': {'actions': hoverActions},
  };
}

/// The named gradients a gradient paint may give as `preset`. Mirrors `GRADIENT_PRESETS` in
/// `@oim-media/core`; the test compares it with `packages/spec/gradient-presets.json`.
const Map<String, Map<String, Object>> oimGradientPresets = {
  'sunset-gold': {
    'type': 'linear',
    'angle': 180,
    'stops': [
      {'color': '#FDE047', 'at': 0},
      {'color': '#F97316', 'at': 0.5},
      {'color': '#BE185D', 'at': 1},
    ],
  },
  'metallic-chrome': {
    'type': 'linear',
    'angle': 180,
    'stops': [
      {'color': '#FFFFFF', 'at': 0},
      {'color': '#E2E8F0', 'at': 0.35},
      {'color': '#64748B', 'at': 0.5},
      {'color': '#0F172A', 'at': 0.51},
      {'color': '#94A3B8', 'at': 0.75},
      {'color': '#FFFFFF', 'at': 1},
    ],
  },
  'neon-glow': {
    'type': 'linear',
    'angle': 90,
    'stops': [
      {'color': '#67E8F9', 'at': 0},
      {'color': '#A5F3FC', 'at': 1},
    ],
  },
};
