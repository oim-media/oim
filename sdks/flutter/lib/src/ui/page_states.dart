// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

// Runs the experimental `oim:states` in the player, as the web's scene/src/blocks/states.ts:
// a transition plays once and holds the end, an event halfway starts from the values on
// screen, nothing is queued.

import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/gestures.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/widgets.dart';
import '../v2/states.dart';
import 'color_util.dart';

/// Fires named events (`fire('flip')`) into the player it is given to.
class OimStatesController {
  void Function(String event)? _fire;

  void fire(String event) => _fire?.call(event);
}

// The player's side of the controller, out of the public API.
void attachStates(OimStatesController? c, void Function(String) fire) => c?._fire = fire;
void detachStates(OimStatesController? c, void Function(String) fire) {
  if (c?._fire == fire) c?._fire = null;
}

/// Where a state puts a layer: canvas units, a factor and degrees, on top of the layer's own box.
typedef StateMove = ({double dx, double dy, double scale, double rotation});

/// What a state paints. Opacity and fill are a share of the layer's own value (`own…`) plus a
/// premultiplied amount, so a tween needs no copy of the layer's own values, and a palette change shows.
typedef StateLook = ({double ownOpacity, double opacity, double ownFill, double r, double g, double b, double a, bool visible, Object? text});

double stateOpacity(StateLook l, double own) => (own * l.ownOpacity + l.opacity).clamp(0.0, 1.0);

/// sRGB, premultiplied: how CSS mixes colours.
Color stateFill(StateLook l, Color own) {
  final a = (own.a * l.ownFill + l.a).clamp(0.0, 1.0);
  if (a == 0) return const Color(0x00000000);
  double c(double o, double v) => ((o * own.a * l.ownFill + v) / a).clamp(0.0, 1.0);
  return Color.from(alpha: a, red: c(own.r, l.r), green: c(own.g, l.g), blue: c(own.b, l.b));
}

/// One layer the states move.
class StatedLayer {
  /// Every property any state sets: a state that leaves one out gives it back to the layer.
  final touched = <String>{};
  List<double> _from = _rest, _to = _rest, _now = _rest;
  bool _visible = true;
  Object? _text;
  late final move = ValueNotifier<StateMove>(_move);
  late final look = ValueNotifier<StateLook>(_look);

  // dx, dy, scale, rotation, ownOpacity, opacity, ownFill, r, g, b, a
  static const _rest = <double>[0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0];

  StateMove get _move => (dx: _now[0], dy: _now[1], scale: _now[2], rotation: _now[3]);
  StateLook get _look =>
      (ownOpacity: _now[4], opacity: _now[5], ownFill: _now[6], r: _now[7], g: _now[8], b: _now[9], a: _now[10], visible: _visible, text: _text);

  void _aim(OimStateProps? p) {
    _from = _now;
    final fill = parseCssColor(p?.fill);
    _to = [
      _tame(p?.x ?? 0), _tame(p?.y ?? 0), _tame(p?.scale ?? 1), _tame(p?.rotation ?? 0), //
      p?.opacity == null ? 1 : 0, _tame(p?.opacity ?? 0),
      ...fill == null ? const [1.0, 0.0, 0.0, 0.0, 0.0] : [0.0, fill.r * fill.a, fill.g * fill.a, fill.b * fill.a, fill.a],
    ];
    _visible = p?.visible ?? true;
    _text = p?.text;
  }

  /// Far off any canvas: keeps a file's huge numbers from reaching infinity or NaN.
  static double _tame(double v) => v.clamp(-1e6, 1e6);

  void _at(double t) {
    _now = t == 1 ? _to : [for (var i = 0; i < _to.length; i++) _tame(_from[i] + (_to[i] - _from[i]) * t)];
    move.value = _move;
    look.value = _look;
  }
}

class StatesRunner {
  final OimStates states;
  /// Reduced motion or `disableAnimations`: states jump.
  final bool Function() still;
  final void Function(String state) onState;
  /// False in the background or in a route out of sight: a timed state waits.
  final bool Function() awake;
  /// The pointer events each layer listens to.
  final Map<String, Set<String>> targets;
  final _layers = <String, StatedLayer>{};
  final AnimationController _c;
  Curve _curve = Curves.linear;
  String current;
  int? _handled;
  Timer? _wait;

  StatesRunner(this.states, {required TickerProvider vsync, required this.still, required this.onState, required this.awake})
      : current = states.initial,
        targets = pointerTargets(states),
        _c = AnimationController(vsync: vsync) {
    for (final s in states.list.values) {
      s.layers.forEach((id, p) => (_layers[id] ??= StatedLayer()).touched.addAll([
            if (p.opacity != null) 'opacity',
            if (p.fill != null) 'fill',
            if (p.text != null) 'text',
          ]));
    }
    _c.addListener(() => _paint(_c.value));
    _aim();
    _paint(1);
  }

  /// The layer [id], or null when no state moves it.
  StatedLayer? of(String id) => _layers[id];

  void _aim() => _layers.forEach((id, l) => l._aim(states.list[current]!.layers[id]));

  void _paint(double t) {
    final v = t >= 1 ? 1.0 : _curve.transform(t);
    for (final l in _layers.values) {
      l._at(v);
    }
  }

  void fire(String event, [String? layerId]) {
    final r = resolveEvent(states, current, event, layerId);
    if (r != null && r.to != current) _go(r);
  }

  void _go(({String to, double duration, String easing}) r) {
    _wait?.cancel();
    current = r.to;
    _c.stop();
    _aim();
    if (still() || r.duration == 0) {
      _paint(1);
    } else {
      _curve = stateCurve(r.easing);
      _c.duration = Duration(microseconds: (r.duration * 1e6).round());
      _c.forward(from: 0);
    }
    final after = states.list[current]!.after;
    if (after != null) {
      // Counted in quarters of a second, only those on screen; no AnimationController: it would draw
      // frames all along, and the system's reduced motion would cut it short.
      var left = (after.seconds * 4).ceil();
      _wait = Timer.periodic(const Duration(milliseconds: 250), (_) {
        if (awake() && --left <= 0) _go(resolveTarget(states, (to: after.to, duration: null, easing: null)));
      });
    }
    onState(current);
  }

  /// One tap presses one layer: the innermost that listens, which sees the pointer first.
  void press(int pointer, String layerId) {
    if (_handled == pointer) return;
    _handled = pointer;
    fire('press', layerId);
  }

  void dispose() {
    _wait?.cancel();
    _c.dispose();
    for (final l in _layers.values) {
      l.move.dispose();
      l.look.dispose();
    }
  }
}

/// A layer where its state puts it, about [pivot], and hidden when the state hides it.
class StateMoved extends StatelessWidget {
  final StatedLayer layer;
  final double unit;
  final AlignmentGeometry pivot;
  /// The layer's own rotation, in degrees: see [TurnedHits].
  final double turn;
  final Widget child;
  const StateMoved({super.key, required this.layer, required this.unit, required this.pivot, this.turn = 0, required this.child});

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
        valueListenable: layer.move,
        builder: (_, m, child) => Transform(
          alignment: pivot,
          transform: Matrix4.translationValues(m.dx * unit, m.dy * unit, 0)
            ..rotateZ(m.rotation * math.pi / 180)
            ..multiply(Matrix4.diagonal3Values(m.scale, m.scale, 1)),
          child: TurnedHits(degrees: turn, child: child!),
        ),
        child: ValueListenableBuilder(
          valueListenable: layer.look,
          // Always in the tree, only toggled: another wrapper would remount the layer.
          builder: (_, l, child) => IgnorePointer(ignoring: !l.visible, child: Opacity(opacity: l.visible ? 1 : 0, child: child)),
          child: child,
        ),
      );
}

/// A layer paints its rotation inside the widgets that take its pointer, whose boxes stay straight:
/// this turns the pointer instead, so a tap falls on the drawn figure.
class TurnedHits extends SingleChildRenderObjectWidget {
  final double degrees;
  const TurnedHits({super.key, required this.degrees, required Widget super.child});

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderTurnedHits(degrees);

  @override
  void updateRenderObject(BuildContext context, covariant RenderProxyBox renderObject) => (renderObject as _RenderTurnedHits).degrees = degrees;
}

class _RenderTurnedHits extends RenderProxyBox {
  double degrees;
  _RenderTurnedHits(this.degrees);

  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) {
    if (degrees == 0) return super.hitTest(result, position: position);
    final c = size.center(Offset.zero);
    return result.addWithPaintTransform(
      transform: Matrix4.translationValues(c.dx, c.dy, 0)
        ..rotateZ(degrees * math.pi / 180)
        ..multiply(Matrix4.translationValues(-c.dx, -c.dy, 0)),
      position: position,
      hitTest: (r, p) => super.hitTest(r, position: p),
    );
  }
}

/// A stack whose children paint and take the pointer outside its own box too: a state can bring
/// in a group that starts off the canvas.
class OpenStack extends Stack {
  const OpenStack({super.key, super.children}) : super(fit: StackFit.expand, clipBehavior: Clip.none);

  @override
  RenderStack createRenderObject(BuildContext context) =>
      _RenderOpenStack(textDirection: Directionality.maybeOf(context), fit: fit, clipBehavior: clipBehavior);
}

class _RenderOpenStack extends RenderStack {
  _RenderOpenStack({super.textDirection, super.fit, super.clipBehavior});

  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) {
    if (!hitTestChildren(result, position: position)) return false;
    result.add(BoxHitTestEntry(this, position));
    return true;
  }
}

/// The pointer events of one layer. The tap is read beside the gesture arena, not in it, so a
/// layer that also has its own actions runs both.
class StatePointers extends StatefulWidget {
  final Set<String> events;
  /// A group takes the pointer where its area or its children do; a layer, in its whole box.
  final bool group;
  final void Function(int pointer) onPress;
  final void Function(String event) onHover;
  final VoidCallback onSemanticTap;
  final Widget child;
  const StatePointers({
    super.key,
    required this.events,
    required this.group,
    required this.onPress,
    required this.onHover,
    required this.onSemanticTap,
    required this.child,
  });

  @override
  State<StatePointers> createState() => _StatePointersState();
}

class _StatePointersState extends State<StatePointers> {
  final _down = <int, Offset>{};
  bool _spoiled = false;

  @override
  Widget build(BuildContext context) {
    final behavior = widget.group ? HitTestBehavior.deferToChild : HitTestBehavior.opaque;
    final press = widget.events.contains('press');
    var w = widget.child;
    if (press) {
      w = Listener(
        behavior: behavior,
        onPointerDown: (e) {
          if (_down.isEmpty) _spoiled = false;
          // A second finger is a pinch, another button a menu.
          if (_down.isNotEmpty || e.buttons != kPrimaryButton) _spoiled = true;
          _down[e.pointer] = e.position;
        },
        onPointerMove: (e) {
          final from = _down[e.pointer];
          if (from != null && (e.position - from).distance > kTouchSlop) _spoiled = true;
        },
        onPointerUp: (e) {
          if (_down.remove(e.pointer) != null && !_spoiled) widget.onPress(e.pointer);
        },
        onPointerCancel: (e) => _down.remove(e.pointer),
        // Takes the tap from the host's own gestures, as every interactive layer does.
        child: GestureDetector(behavior: behavior, excludeFromSemantics: true, onTap: () {}, child: w),
      );
      w = Semantics(container: true, button: true, onTap: widget.onSemanticTap, child: w);
    }
    return MouseRegion(
      hitTestBehavior: behavior,
      cursor: press ? SystemMouseCursors.click : MouseCursor.defer,
      onEnter: (_) => widget.onHover('hover'),
      onExit: (_) => widget.onHover('leave'),
      child: w,
    );
  }
}
