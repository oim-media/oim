/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Length bindings (`{ var, fallback? }` on a font size, a text's maxWidth or a stroke's width)
// resolved once, when a document is loaded. Mirrors `resolveLengthBindings` in `@oim-media/core`;
// the cases are packages/spec/length-binding-cases.json.

num? _asNumber(Object? v) {
  if (v is num) return v.isFinite ? v : null;
  if (v is String && v.trim().isNotEmpty) {
    final n = num.tryParse(v.trim());
    return n != null && n.isFinite ? n : null;
  }
  return null;
}

/// One length binding as a number or `{ value, modes }`, or null when nothing gives it one.
Object? resolveLengthBinding(Map binding, Map? variables) {
  final fallback = _asNumber(binding['fallback']);
  final values = variables?['values'];
  final raw = values is Map ? values[binding['var']] : null;
  final flat = _asNumber(raw);
  if (flat != null) return flat;
  if (raw is! Map) return fallback;
  final modes = <String, num>{};
  raw.forEach((mode, v) {
    final n = _asNumber(v);
    if (n != null) modes[mode.toString()] = n;
  });
  if (modes.isEmpty) return fallback;
  final defaults = variables?['defaults'];
  final byDefault = defaults is Map ? defaults.values.map((m) => m.toString()).where(modes.containsKey).firstOrNull : null;
  final value = byDefault != null ? modes[byDefault]! : fallback ?? modes.values.first;
  return {'value': value, 'modes': modes};
}

bool _isBinding(Object? v) => v is Map && v['var'] is String;

void _resolveIn(Object? owner, String key, Map? variables, {bool perMode = true}) {
  if (owner is! Map || !_isBinding(owner[key])) return;
  final resolved = resolveLengthBinding(owner[key] as Map, variables);
  if (resolved == null) {
    owner.remove(key);
  } else {
    // A stroke width has no per-language form in any renderer: it takes the value.
    owner[key] = perMode || resolved is num ? resolved : (resolved as Map)['value'];
  }
}

Object? _deepCopy(Object? v) => v is Map
    ? <String, dynamic>{for (final e in v.entries) e.key.toString(): _deepCopy(e.value)}
    : v is List
        ? [for (final x in v) _deepCopy(x)]
        : v;

void _resolveLayers(Object? layers, Map? variables, int depth) {
  if (layers is! List || depth > 32) return;
  for (final layer in layers) {
    if (layer is! Map) continue;
    final text = layer['text'];
    if (text is Map) {
      _resolveIn(text['font'], 'size', variables);
      _resolveIn(text, 'maxWidth', variables);
    }
    final strokes = layer['strokes'];
    if (strokes is List) {
      for (final s in strokes) {
        _resolveIn(s, 'width', variables, perMode: false);
      }
    }
    _resolveLayers(layer['children'], variables, depth + 1);
  }
}

/// A copy of a 2.0 document with every length binding resolved; the input is not touched.
Map<String, dynamic> resolveLengthBindings(Map<String, dynamic> doc) {
  final copy = _deepCopy(doc) as Map<String, dynamic>;
  _resolveLayers(copy['layers'], copy['variables'] is Map ? copy['variables'] as Map : null, 0);
  return copy;
}
