// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

// A layer's `style.animation`: structured keyframes, the loop presets and the
// hovers, as the web player plays them (`animation-frames.ts` in core).

import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/widgets.dart';
import 'geo_shapes.dart';
import 'keyframes.dart';

/// The loop presets as keyframes, with the web's default durations and easing (over the whole lap).
/// They move in screen pixels, like the web's: [unit] is the logical pixels of a design one.
/// `glow` animates a text shadow on the web; it is not played here yet.
List<Map<String, dynamic>>? loopPresetKeyframes(String name, double d, [double unit = 1]) {
  switch (name) {
    case 'pulse':
      return [
        {'t': 0, 's': 1, 'o': 1},
        {'t': d / 2, 's': 0.95, 'o': 0.8},
        {'t': d, 's': 1, 'o': 1},
      ];
    case 'float':
    case 'bounce':
      return [
        {'t': 0, 'y': 0},
        {'t': d / 2, 'y': (name == 'float' ? -6 : -8) / unit},
        {'t': d, 'y': 0},
      ];
    case 'spin':
      return [
        {'t': 0, 'r': 0},
        {'t': d, 'r': 360},
      ];
  }
  return null;
}

const _loopDefaults = {'pulse': 2.0, 'float': 3.0, 'bounce': 1.2, 'spin': 4.0};

/// One animation ready to sample: a set of keyframes or a named loop.
class _Cycle {
  final List<Map<String, dynamic>> frames;
  final double duration, delay;
  final Object? easing;
  const _Cycle(this.frames, this.duration, this.delay, this.easing);

  static _Cycle? of(Map anim, double unit) {
    final d = (anim['duration'] as num?)?.toDouble();
    final delay = (anim['delay'] as num?)?.toDouble() ?? 0;
    final kfs = anim['keyframes'];
    if (kfs is List && kfs.length >= 2) {
      final duration = d == null || d == 0 ? 8.0 : d;
      return duration <= 0 ? null : _Cycle(kfs.cast<Map<String, dynamic>>(), duration, delay, anim['easing']);
    }
    final loop = anim['loop'];
    if (loop is! String || !_loopDefaults.containsKey(loop)) return null;
    final duration = d != null && d > 0 ? d : _loopDefaults[loop]!;
    return _Cycle(loopPresetKeyframes(loop, duration, unit)!, duration, delay, anim['easing'] ?? (loop == 'spin' ? 'linear' : 'ease-in-out'));
  }
}

/// A controller's value as the seconds since it started.
class _Clock extends Simulation {
  @override
  double x(double time) => time;
  @override
  double dx(double time) => 1;
  @override
  bool isDone(double time) => false;
}

class OimMotion extends StatefulWidget {
  final Map<String, dynamic> animation;
  final bool disableAnimations;

  /// Logical pixels per design pixel: keyframes move and blur in the design's.
  final double unit;

  /// Bumped by each `play` action aimed at the layer: the animation runs once from its start.
  final int playCount;

  /// A group's own centre, when its widget fills the canvas: it turns and grows around it, and only its layers feel the pointer.
  final Alignment? pivot;
  final Widget child;
  const OimMotion({
    super.key,
    required this.animation,
    required this.disableAnimations,
    this.unit = 1,
    this.playCount = 0,
    this.pivot,
    required this.child,
  });

  @override
  State<OimMotion> createState() => _OimMotionState();
}

class _OimMotionState extends State<OimMotion> with TickerProviderStateMixin {
  AnimationController? _controller;
  _Cycle? _cycle;

  /// The loop that starts behind the entrance. With it, one clock times both, so they cannot drift.
  _Cycle? _then;
  bool _hovered = false;

  /// Bumped as the pointer comes and goes: each one plays the hover's keyframes, or takes them back.
  int _hoverPlays = 0;
  Timer? _delayTimer;

  @override
  void initState() {
    super.initState();
    _setup();
  }

  @override
  void didUpdateWidget(OimMotion old) {
    super.didUpdateWidget(old);
    // A named loop's frames are in screen pixels, so they follow the player's size.
    final resized = old.unit != widget.unit && [widget.animation, widget.animation['then']].any((a) => a is Map && a['loop'] != null);
    if (old.animation != widget.animation || old.disableAnimations != widget.disableAnimations || resized) {
      _delayTimer?.cancel();
      _controller?.dispose();
      _controller = null;
      _setup();
    } else if (old.playCount != widget.playCount) {
      _play();
    }
  }

  /// A `play` action: the keyframes once from the start (web `_playTimeline`).
  void _play() {
    // An entrance with a loop behind it starts on its own; nothing plays it again, as on the web.
    final cycle = _cycle;
    if (widget.disableAnimations || cycle == null || _then != null) return;
    _delayTimer?.cancel();
    final c = _controller ??= AnimationController(vsync: this, duration: Duration(microseconds: (cycle.duration * 1e6).round()));
    // As the web's toggle: once runs forward then back; forever loops, then eases back to rest.
    switch (widget.animation['repeat']) {
      case 'forever':
        if (c.isAnimating) {
          c.animateBack(0, duration: Duration(microseconds: math.min(300000, (c.value * cycle.duration * 1e6).round())));
        } else {
          c.repeat();
        }
      case 'once':
        if (c.value > 0 && c.status != AnimationStatus.reverse) {
          c.reverse();
        } else {
          c.forward();
        }
      default:
        c.forward(from: 0);
    }
  }

  void _setup() {
    _cycle = null;
    _then = null;
    if (widget.disableAnimations) return;
    final anim = widget.animation;
    final cycle = _cycle = _Cycle.of(anim, widget.unit);
    // `trigger: "action"` rests on the first keyframe until a play action.
    if (cycle == null || anim['trigger'] == 'action') return;
    _then = anim['then'] is Map ? _Cycle.of(anim['then'] as Map, widget.unit) : null;
    if (_then != null) {
      _controller = AnimationController.unbounded(vsync: this)..animateWith(_Clock());
      return;
    }
    final c = AnimationController(vsync: this, duration: Duration(microseconds: (cycle.duration * 1e6).round()));
    _controller = c;
    // The CSS delay applies once; afterwards the loop repeats without it.
    if (cycle.delay > 0) {
      _delayTimer = Timer(Duration(microseconds: (cycle.delay * 1e6).round()), () {
        if (_controller == c) _start(c);
      });
    } else {
      _start(c);
    }
  }

  /// A keyframed `repeat: "once"` plays one time and stays on its last keyframe.
  void _start(AnimationController c) =>
      widget.animation['repeat'] == 'once' && widget.animation['keyframes'] is List ? c.forward() : c.repeat();

  @override
  void dispose() {
    _delayTimer?.cancel();
    _controller?.dispose();
    super.dispose();
  }

  KeyframeState _stateOf(_Cycle c) {
    final at = _controller?.value ?? 0;
    final then = _then;
    if (then == null) return sampleKeyframes(c.frames, c.duration, at * c.duration, c.easing);
    final entrance = sampleKeyframes(c.frames, c.duration, at - c.delay, c.easing);
    final since = at - then.delay;
    return since < 0 ? entrance : overlayKeyframes(entrance, then.frames, then.duration, since % then.duration, then.easing);
  }

  Widget _paint(KeyframeState s, Widget child) {
    final unit = widget.unit;
    var w = s.ts == null && s.te == null ? child : OimTrimScope(start: s.ts, end: s.te, child: child);
    if (s.b > 0) {
      w = ImageFiltered(imageFilter: ui.ImageFilter.blur(sigmaX: s.b * unit, sigmaY: s.b * unit, tileMode: TileMode.decal), child: w);
    }
    final o = s.o.clamp(0.0, 1.0);
    if (o < 1) w = Opacity(opacity: o, child: w);
    final m = Matrix4.identity()
      ..translateByDouble(s.x * unit, s.y * unit, 0, 1)
      ..rotateZ(s.r * math.pi / 180)
      ..scaleByDouble(s.s, s.s, 1, 1);
    return Transform(alignment: widget.pivot ?? Alignment.center, transform: m, child: w);
  }

  /// `on: "hover"` with keyframes: they play as the pointer arrives and back as it leaves.
  Widget _hoverTracks(Widget child) {
    final cycle = widget.animation['hoverCycle'];
    if (widget.disableAnimations || cycle is! Map<String, dynamic>) return child;
    return MouseRegion(
      hitTestBehavior: widget.pivot == null ? null : HitTestBehavior.deferToChild,
      onEnter: (_) => setState(() => _hoverPlays++),
      onExit: (_) => setState(() => _hoverPlays++),
      child: OimMotion(animation: cycle, disableAnimations: false, unit: widget.unit, playCount: _hoverPlays, pivot: widget.pivot, child: child),
    );
  }

  Widget _hover(Widget child) {
    final kind = widget.animation['hover'];
    if (widget.disableAnimations || kind is! String || !const {'grow', 'shrink', 'lift'}.contains(kind)) return child;
    return MouseRegion(
      hitTestBehavior: widget.pivot == null ? null : HitTestBehavior.deferToChild,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: TweenAnimationBuilder<double>(
        tween: Tween(end: _hovered ? 1 : 0),
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeInOut,
        child: child,
        builder: (context, k, c) {
          final scale = kind == 'grow' ? 1 + 0.08 * k : (kind == 'shrink' ? 1 - 0.08 * k : 1.0);
          final dy = kind == 'lift' ? -6 * k : 0.0;
          return Transform(
            alignment: widget.pivot ?? Alignment.center,
            transform: Matrix4.identity()
              ..translateByDouble(0.0, dy, 0, 1)
              ..scaleByDouble(scale, scale, 1, 1),
            child: c,
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    Widget w = widget.child;
    final cycle = _cycle;
    if (cycle != null) {
      final c = _controller;
      w = c == null ? _paint(_stateOf(cycle), w) : AnimatedBuilder(animation: c, child: w, builder: (_, child) => _paint(_stateOf(cycle), child!));
    }
    return _hover(_hoverTracks(w));
  }
}
