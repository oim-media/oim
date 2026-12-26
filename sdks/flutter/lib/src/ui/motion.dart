// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

// A layer's `style.animation`: structured keyframes, the loop presets and the
// hover presets, as the web player plays them (ImageEngine.ts and the
// `oim-loop-*` / `oim-hover-*` rules in render/styles.ts).

import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/widgets.dart';
import 'geo_shapes.dart';
import 'keyframes.dart';

/// The loop presets as keyframes, with the web's default durations.
/// `glow` animates a text shadow on the web; it is not played here yet.
List<Map<String, dynamic>>? loopPresetKeyframes(String name, double d) {
  const io = 'ease-in-out';
  switch (name) {
    case 'pulse':
      return [
        {'t': 0, 's': 1, 'o': 1, 'e': io},
        {'t': d / 2, 's': 0.95, 'o': 0.8, 'e': io},
        {'t': d, 's': 1, 'o': 1},
      ];
    case 'float':
    case 'bounce':
      final dy = name == 'float' ? -6 : -8;
      return [
        {'t': 0, 'y': 0, 'e': io},
        {'t': d / 2, 'y': dy, 'e': io},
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
  final Widget child;
  const OimMotion({
    super.key,
    required this.animation,
    required this.disableAnimations,
    this.unit = 1,
    this.playCount = 0,
    required this.child,
  });

  @override
  State<OimMotion> createState() => _OimMotionState();
}

class _OimMotionState extends State<OimMotion> with TickerProviderStateMixin {
  AnimationController? _controller;
  List<Map<String, dynamic>> _frames = const [];
  double _duration = 0;
  double _delay = 0;

  /// The loop that starts behind the entrance. With it, one clock times both, so they cannot drift.
  Map<String, dynamic>? _then;
  bool _hovered = false;
  Timer? _delayTimer;

  @override
  void initState() {
    super.initState();
    _setup();
  }

  @override
  void didUpdateWidget(OimMotion old) {
    super.didUpdateWidget(old);
    if (old.animation != widget.animation || old.disableAnimations != widget.disableAnimations) {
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
    if (widget.disableAnimations || _frames.isEmpty || _duration <= 0 || _then != null) return;
    _delayTimer?.cancel();
    final c = _controller ??= AnimationController(vsync: this, duration: Duration(microseconds: (_duration * 1e6).round()));
    // As the web's toggle: once runs forward then back; forever loops, then eases back to rest.
    switch (widget.animation['repeat']) {
      case 'forever':
        if (c.isAnimating) {
          c.animateBack(0, duration: Duration(microseconds: math.min(300000, (c.value * _duration * 1e6).round())));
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
    _frames = const [];
    _then = null;
    if (widget.disableAnimations) return;
    final anim = widget.animation;
    final kfs = anim['keyframes'];
    final d = (anim['duration'] as num?)?.toDouble();
    _delay = 0;
    if (kfs is List && kfs.length >= 2) {
      _duration = (d == null || d == 0) ? 8 : d;
      if (_duration <= 0) return;
      _frames = kfs.cast<Map<String, dynamic>>();
      // `trigger: "action"` rests on the first keyframe until a play action.
      if (anim['trigger'] == 'action') return;
      _delay = (anim['delay'] as num?)?.toDouble() ?? 0;
      _then = anim['then'] as Map<String, dynamic>?;
      if (_then != null) {
        _controller = AnimationController.unbounded(vsync: this)..animateWith(_Clock());
        return;
      }
    } else {
      final loop = anim['loop'];
      if (loop is! String || !_loopDefaults.containsKey(loop)) return;
      _duration = (d != null && d > 0) ? d : _loopDefaults[loop]!;
      _delay = (anim['delay'] as num?)?.toDouble() ?? 0;
      _frames = loopPresetKeyframes(loop, _duration)!;
    }
    final c = AnimationController(vsync: this, duration: Duration(microseconds: (_duration * 1e6).round()));
    _controller = c;
    // The CSS delay applies once; afterwards the loop repeats without it.
    if (_delay > 0) {
      _delayTimer = Timer(Duration(microseconds: (_delay * 1e6).round()), () {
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

  KeyframeState get _state {
    final at = _controller?.value ?? 0;
    final then = _then;
    if (then == null) return sampleKeyframes(_frames, _duration, at * _duration);
    final entrance = sampleKeyframes(_frames, _duration, at - _delay);
    final since = at - (then['delay'] as double);
    final turn = then['duration'] as double;
    return since < 0 || turn <= 0 ? entrance : overlayKeyframes(entrance, then['keyframes'] as List<Map<String, dynamic>>, turn, since % turn);
  }

  Widget _paint(KeyframeState s, Widget child) {
    // The named loops move in screen pixels, like the web's CSS ones.
    final unit = widget.animation['keyframes'] is List ? widget.unit : 1.0;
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
    return Transform(alignment: Alignment.center, transform: m, child: w);
  }

  Widget _hover(Widget child) {
    final kind = widget.animation['hover'];
    if (widget.disableAnimations || kind is! String || !const {'grow', 'shrink', 'lift'}.contains(kind)) return child;
    return MouseRegion(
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
            alignment: Alignment.center,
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
    if (_frames.isNotEmpty) {
      final c = _controller;
      w = c == null
          ? _paint(sampleKeyframes(_frames, _duration, 0), w)
          : AnimatedBuilder(animation: c, child: w, builder: (_, child) => _paint(_state, child!));
    }
    return _hover(w);
  }
}
