// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

// Experimental `extensions["oim:states"]`, ported from core/src/v2/states.ts.
// packages/spec/states-cases.json pins both.

import 'package:flutter/animation.dart';
import '../ui/interaction.dart' show curveOf;

/// What a state sets on a layer; null leaves the layer's own value.
class OimStateProps {
  final double? x, y, scale, rotation, opacity;
  final String? fill;
  final bool? visible;
  /// A text layer's words: one text, or a map by language.
  final Object? text;
  const OimStateProps({this.x, this.y, this.scale, this.rotation, this.opacity, this.fill, this.visible, this.text});
}

typedef OimStateTarget = ({String to, double? duration, String? easing});

class OimState {
  final Map<String, OimStateProps> layers;
  final Map<String, OimStateTarget> on;
  /// Leaves by itself after `seconds`.
  final ({String to, double seconds})? after;
  const OimState(this.layers, this.on, [this.after]);
}

class OimStates {
  final String initial;
  final double? duration;
  final String? easing;
  final Map<String, OimState> list;
  const OimStates(this.initial, this.duration, this.easing, this.list);
}

const _maxStates = 8, _maxEvents = 16, _maxLayers = 32, _maxDuration = 2, _maxText = 2000;
const _numProps = {'x', 'y', 'scale', 'rotation', 'opacity'};
final _event = RegExp(r'^(?:(?:press|hover|leave)(?:@[\w-]{1,128})?|[a-z0-9-]{1,32})$');
const _n = r'\s*-?\d*\.?\d+\s*';
final _easing = RegExp('^(?:linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|cubic-bezier\\((?:$_n,){3}$_n\\)|'
    r'steps\(\s*\d+\s*(?:,\s*(?:start|end|jump-start|jump-end|jump-none|jump-both)\s*)?\))$');

/// `duration` and `easing` of a transition or a target: absent, or valid.
bool _okTween(Map m) => (!m.containsKey('duration') || _okDuration(m['duration'])) && (!m.containsKey('easing') || _okEasing(m['easing']));

bool _okDuration(Object? d) => d is num && d >= 0 && d <= _maxDuration;
bool _okEasing(Object? e) => e is String && e.length <= 64 && _easing.hasMatch(e) && _okArgs(e);

List<String> _args(String easing) => easing.substring(easing.indexOf('(') + 1, easing.length - 1).split(',').map((s) => s.trim()).toList();

/// What the grammar alone lets through: a bezier's x values stay in 0..1, and steps() needs at least one jump.
bool _okArgs(String e) {
  if (e.startsWith('cubic')) {
    final a = _args(e).map(double.parse).toList();
    return a[0] >= 0 && a[0] <= 1 && a[2] >= 0 && a[2] <= 1;
  }
  if (e.startsWith('steps')) {
    final a = _args(e);
    final n = int.tryParse(a[0]) ?? 0;
    return n >= (a.length > 1 && a[1] == 'jump-none' ? 2 : 1) && n <= 1000;
  }
  return true;
}

bool _okText(Object? t) => t is String && t.length <= _maxText;

/// Timed states end in one that stays: the work never changes on its own forever, nor before anyone touches it.
bool _settles(Map<String, OimState> list, String initial) {
  if (list[initial]!.after != null) return false;
  for (final name in list.keys) {
    final seen = <String>{};
    for (String? at = name; at != null; at = list[at]!.after?.to) {
      if (!seen.add(at)) return false;
    }
  }
  return true;
}

/// The document's states, or null when absent or invalid: a bad block never stops the work painting.
OimStates? readStates(Map<String, dynamic> metadata) {
  final extensions = metadata['extensions'];
  final s = extensions is Map ? extensions['oim:states'] : null;
  if (s is! Map) return null;
  final initial = s['initial'], list = s['list'], transition = s['transition'];
  if (initial is! String || list is! Map || list.isEmpty || list.length > _maxStates || !list.containsKey(initial)) return null;
  if (s.containsKey('transition') && !(transition is Map && _okTween(transition))) return null;
  final out = <String, OimState>{};
  for (final e in list.entries) {
    final state = _readState(e.value, list);
    if (state == null) return null;
    out[e.key.toString()] = state;
  }
  if (!_settles(out, initial)) return null;
  final t = transition is Map ? transition : const {};
  return OimStates(initial, (t['duration'] as num?)?.toDouble(), t['easing'] as String?, out);
}

OimState? _readState(Object? s, Map names) {
  if (s is! Map) return null;
  // `loop` (a forever track per state) is accepted and ignored.
  if (s.containsKey('loop') && s['loop'] is! String) return null;
  final layers = <String, OimStateProps>{}, on = <String, OimStateTarget>{};
  if (s.containsKey('layers')) {
    final l = s['layers'];
    if (l is! Map || l.length > _maxLayers) return null;
    for (final e in l.entries) {
      final p = e.value;
      if (p is! Map) return null;
      for (final MapEntry(:key, :value) in p.entries) {
        final ok = _numProps.contains(key)
            ? value is num && value.isFinite
            : switch (key) {
                'fill' => value is String && value.length <= 64,
                'visible' => value is bool,
                'text' => _okText(value) || (value is Map && value.values.every(_okText)),
                // A key this reader does not know is ignored, so a newer file still works.
                _ => true,
              };
        if (!ok) return null;
      }
      double? n(String key) => (p[key] as num?)?.toDouble();
      layers[e.key.toString()] = OimStateProps(
          x: n('x'), y: n('y'), scale: n('scale'), rotation: n('rotation'), opacity: n('opacity'), fill: p['fill'] as String?, visible: p['visible'] as bool?, text: p['text']);
    }
  }
  if (s.containsKey('on')) {
    final o = s['on'];
    if (o is! Map || o.length > _maxEvents) return null;
    for (final e in o.entries) {
      final t = e.value is String ? {'to': e.value} : e.value;
      if (!_event.hasMatch(e.key.toString()) || t is! Map || t['to'] is! String || !names.containsKey(t['to'])) return null;
      if (!_okTween(t)) return null;
      on[e.key.toString()] = (to: t['to'] as String, duration: (t['duration'] as num?)?.toDouble(), easing: t['easing'] as String?);
    }
  }
  ({String to, double seconds})? after;
  if (s.containsKey('after')) {
    final a = s['after'];
    if (a is! Map || a['to'] is! String || !names.containsKey(a['to'])) return null;
    final seconds = a.containsKey('seconds') ? a['seconds'] : 4;
    if (seconds is! num || !(seconds >= 1 && seconds <= 60)) return null;
    after = (to: a['to'] as String, seconds: seconds.toDouble());
  }
  return OimState(layers, on, after);
}

/// Where [event] leads from [current]; `press@layer` wins over `press` for that layer.
({String to, double duration, String easing})? resolveEvent(OimStates states, String current, String event, [String? layerId]) {
  final on = states.list[current]?.on;
  final t = (layerId == null ? null : on?['$event@$layerId']) ?? on?[event];
  return t == null ? null : resolveTarget(states, t);
}

/// A target with the tween it says, else the states' own, else the default.
({String to, double duration, String easing}) resolveTarget(OimStates states, OimStateTarget t) =>
    (to: t.to, duration: t.duration ?? states.duration ?? 0.3, easing: t.easing ?? states.easing ?? 'ease-out');

/// The pointer events each layer listens to: the layer an event names (`press@id`), or every
/// layer the states move for a bare one.
Map<String, Set<String>> pointerTargets(OimStates states) {
  final moved = {for (final s in states.list.values) ...s.layers.keys};
  final out = <String, Set<String>>{};
  for (final s in states.list.values) {
    for (final key in s.on.keys) {
      final at = key.indexOf('@');
      final event = at < 0 ? key : key.substring(0, at);
      if (event != 'press' && event != 'hover' && event != 'leave') continue;
      for (final id in at < 0 ? moved : {key.substring(at + 1)}) {
        (out[id] ??= {}).add(event);
      }
    }
  }
  return out;
}

/// A CSS easing that passed [readStates] as a curve.
Curve stateCurve(String easing) {
  if (easing.startsWith('cubic')) return curveOf(_args(easing).map(double.parse).toList(), Curves.easeOut);
  if (easing == 'step-start') return const _Steps(1, 'start');
  if (easing == 'step-end') return const _Steps(1, 'end');
  if (easing.startsWith('steps')) {
    final a = _args(easing);
    return _Steps(int.parse(a[0]), a.length > 1 ? a[1] : 'end');
  }
  return curveOf(easing, Curves.easeOut);
}

class _Steps extends Curve {
  final int count;
  final String jump;
  const _Steps(this.count, this.jump);

  // Not transformInternal: a `start` step has already jumped at 0.
  @override
  double transform(double t) {
    final first = jump == 'start' || jump == 'jump-start' || jump == 'jump-both';
    final jumps = jump == 'jump-none' ? count - 1 : jump == 'jump-both' ? count + 1 : count;
    if (t >= 1) return 1;
    return ((t * count).floor() + (first ? 1 : 0)) / jumps;
  }
}
