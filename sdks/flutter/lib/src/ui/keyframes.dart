// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

// Port of `sampleKeyframes` in @oim-media/core (keyframes.ts): what a keyframed
// layer looks like at a given time, with the meaning WAAPI gives it on the web.
// Both pass packages/spec/keyframe-cases.json.

import 'dart:math' as math;

class KeyframeState {
  final double x, y, r, s, b;

  /// Unclamped (the format allows up to 2); the painter clamps to 1.
  final double o;

  /// The trim a `trimStart` / `trimEnd` track sets, or null when no frame declares it.
  final double? ts, te;
  const KeyframeState({this.x = 0, this.y = 0, this.r = 0, this.s = 1, this.o = 1, this.b = 0, this.ts, this.te});

  Map<String, double> toMap() => {'x': x, 'y': y, 'r': r, 's': s, 'o': o, 'b': b};
}

const _named = {
  'ease': [0.25, 0.1, 0.25, 1.0],
  'ease-in': [0.42, 0.0, 1.0, 1.0],
  'ease-out': [0.0, 0.0, 0.58, 1.0],
  'ease-in-out': [0.42, 0.0, 0.58, 1.0],
};

double _cubicBezier(double x1, double y1, double x2, double y2, double x) {
  double bx(double t) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  var lo = 0.0, hi = 1.0;
  for (var i = 0; i < 60; i++) {
    final t = (lo + hi) / 2;
    if (bx(t) < x) {
      lo = t;
    } else {
      hi = t;
    }
  }
  final t = (lo + hi) / 2;
  return 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
}

/// Eased progress for 0..1, with the CSS meaning of each easing.
double easeProgress(Object? e, double p) {
  if (e == null || e == 'linear') return p;
  if (e == 'steps(1, end)') return p >= 1 ? 1 : 0;
  if (e is List) {
    // A crafted file: a curve that is not four finite numbers is no curve.
    if (e.length != 4 || !e.every((v) => v is num && v.isFinite)) return p;
    double y(Object? v) => (v as num).toDouble().clamp(-10.0, 10.0);
    return _cubicBezier((e[0] as num).toDouble().clamp(0.0, 1.0), y(e[1]), (e[2] as num).toDouble().clamp(0.0, 1.0), y(e[3]), p);
  }
  final b = _named[e];
  return b == null ? p : _cubicBezier(b[0], b[1], b[2], b[3], p);
}

class _Frame {
  final double offset;
  final List<double> value;
  final Object? e;
  const _Frame(this.offset, this.value, [this.e]);
}

List<double> _sample(List<_Frame> frames, List<double> base, double p) {
  if (frames.isEmpty) return base;
  final list = [...frames];
  // WAAPI fills a missing 0% or 100% frame with the layer's own value.
  if (list.first.offset > 0) list.insert(0, _Frame(0, base));
  if (list.last.offset < 1) list.add(_Frame(1, base));
  for (var i = 0; i < list.length - 1; i++) {
    final a = list[i], b = list[i + 1];
    if (p <= b.offset || i == list.length - 2) {
      final span = b.offset - a.offset;
      final local = span > 0 ? (p - a.offset) / span : 1.0;
      // A lap easing that overshoots goes past its ends, straight on, as in WAAPI.
      final k = a.e == null || a.e == 'linear' ? local : easeProgress(a.e, local.clamp(0.0, 1.0));
      return [for (var j = 0; j < a.value.length; j++) a.value[j] + (b.value[j] - a.value[j]) * k];
    }
  }
  return list.last.value;
}

double? _num(Object? v) => v is num ? v.toDouble() : null;

/// The layer's state at [time] seconds of an animation lasting [duration]; [lap] eases the whole of it.
KeyframeState sampleKeyframes(List<Map<String, dynamic>> keyframes, double duration, double time, [Object? lap]) {
  final p = easeProgress(lap, duration > 0 ? (time / duration).clamp(0.0, 1.0) : 1.0);
  double offset(Map<String, dynamic> kf) => duration > 0 ? ((_num(kf['t']) ?? 0) / duration).clamp(0.0, 1.0) : 0.0;
  // Each frame always carries a transform (missing parts are identity); opacity
  // and blur only exist in the frames that declare them.
  final transform = [
    for (final kf in keyframes)
      _Frame(offset(kf), [_num(kf['x']) ?? 0, _num(kf['y']) ?? 0, _num(kf['r']) ?? 0, _num(kf['s']) ?? 1], kf['e']),
  ];
  final opacity = [for (final kf in keyframes) if (_num(kf['o']) != null) _Frame(offset(kf), [_num(kf['o'])!], kf['e'])];
  final blur = [for (final kf in keyframes) if (_num(kf['b']) != null) _Frame(offset(kf), [_num(kf['b'])!], kf['e'])];
  final t = _sample(transform, const [0, 0, 0, 1], p);
  // shortcut: a trim track without a 0 or 1 frame fills from 0 / 1, not from the static trim; pass it in if a file needs it.
  double? track(String key, double base) {
    final frames = [for (final kf in keyframes) if (_num(kf[key]) != null) _Frame(offset(kf), [_num(kf[key])!], kf['e'])];
    return frames.isEmpty ? null : _sample(frames, [base], p)[0];
  }
  return KeyframeState(
    x: t[0],
    y: t[1],
    r: t[2],
    s: t[3],
    o: _sample(opacity, const [1], p)[0],
    b: math.max(0, _sample(blur, const [0], p)[0]),
    ts: track('ts', 0),
    te: track('te', 1),
  );
}

/// [under] with a later animation at [time] on top: as in WAAPI, it takes over the
/// properties its frames state and leaves the rest alone.
KeyframeState overlayKeyframes(KeyframeState under, List<Map<String, dynamic>> keyframes, double duration, double time, [Object? lap]) {
  final top = sampleKeyframes(keyframes, duration, time, lap);
  bool states(String key) => keyframes.any((kf) => kf[key] is num);
  final moves = states('x') || states('y');
  return KeyframeState(
    x: moves ? top.x : under.x,
    y: moves ? top.y : under.y,
    r: states('r') ? top.r : under.r,
    s: states('s') ? top.s : under.s,
    o: states('o') ? top.o : under.o,
    b: states('b') ? top.b : under.b,
    ts: top.ts ?? under.ts,
    te: top.te ?? under.te,
  );
}
