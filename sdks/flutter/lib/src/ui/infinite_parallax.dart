/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import 'package:flutter/material.dart';

const _directions = {'left_to_right', 'right_to_left', 'top_to_bottom', 'bottom_to_top'};

/// Whether the loop runs along the height (web `isVerticalLoop`): its plan is then asked for with heights.
bool isVerticalLoop(String direction) => direction == 'top_to_bottom' || direction == 'bottom_to_top';

/// Configuration of an infinite moving background or parallax layer.
class InfiniteLayerConfig {
  final double speedPxSec;
  final String direction; // one of _directions
  final bool mirror;
  final bool pauseOnHover;

  const InfiniteLayerConfig({
    required this.speedPxSec,
    this.direction = 'right_to_left',
    this.mirror = true,
    this.pauseOnHover = false,
  });
}

/// Render and layout plan for an infinite layer.
///
/// Ported 1:1 from canonical `@oim-media/core/src/parallaxCss.ts` (`infiniteLayerPlan`).
class InfiniteLayerPlan {
  final bool duplicate;
  final int copies;
  final double unitPx;
  final double durationSeconds;
  final String direction;
  final bool mirror;
  final bool pauseOnHover;

  const InfiniteLayerPlan({
    required this.duplicate,
    required this.copies,
    required this.unitPx,
    required this.durationSeconds,
    required this.direction,
    required this.mirror,
    required this.pauseOnHover,
  });

  static const empty = InfiniteLayerPlan(
    duplicate: false,
    copies: 0,
    unitPx: 0.0,
    durationSeconds: 0.0,
    direction: 'right_to_left',
    mirror: false,
    pauseOnHover: false,
  );
}

/// Computes the exact infinite parallax plan for a moving layer.
///
/// Ensures seamless looping by constructing full unit tiles (`unitPx = pieceWidth * (mirror ? 2 : 1)`)
/// and repeating enough copies to cover the canvas (`canvasWidth`) throughout the entire lap.
InfiniteLayerPlan computeInfiniteLayerPlan(
  InfiniteLayerConfig cfg,
  double pieceWidthPx, [
  double? canvasWidthPx,
  double canvasScale = 1,
]) {
  if (cfg.speedPxSec <= 0 ||
      !cfg.speedPxSec.isFinite ||
      pieceWidthPx <= 0 ||
      !pieceWidthPx.isFinite) {
    return InfiniteLayerPlan.empty;
  }

  final piecesPerUnit = cfg.mirror ? 2 : 1;
  final unitPx = pieceWidthPx * piecesPerUnit;
  final canvas = (canvasWidthPx != null && canvasWidthPx.isFinite && canvasWidthPx > 0)
      ? canvasWidthPx
      : pieceWidthPx;

  int copies = (canvas / pieceWidthPx).ceil() + piecesPerUnit;
  if (cfg.mirror && copies % 2 != 0) {
    copies += 1;
  }

  // `speedPxSec` is in canvas pixels (the web scales it with the canvas); widths here are on-screen.
  final duration = unitPx / (cfg.speedPxSec * (canvasScale > 0 && canvasScale.isFinite ? canvasScale : 1));
  if (!duration.isFinite || duration <= 0) {
    return InfiniteLayerPlan.empty;
  }

  return InfiniteLayerPlan(
    duplicate: true,
    copies: copies,
    unitPx: unitPx,
    durationSeconds: duration,
    direction: cfg.direction,
    mirror: cfg.mirror,
    pauseOnHover: cfg.pauseOnHover,
  );
}

/// Parses a layer's own infinite parallax. Like the web, a group's `sceneLoop` moves nothing by
/// itself (it only makes the group clip); [parentSceneLoop] is accepted and ignored.
InfiniteLayerConfig? parseInfiniteParallax(
  Map<String, dynamic> slot,
  Map<String, dynamic> style, {
  Map<String, dynamic>? parentSceneLoop,
}) {
  final parallaxCfg = (slot['parallax'] as Map<String, dynamic>?) ??
      (style['parallax'] as Map<String, dynamic>?);

  if (parallaxCfg != null && parallaxCfg['enabled'] == true) {
    final inf = (parallaxCfg['infinite'] as Map<String, dynamic>?) ?? {};
    final loopDisabled = inf['enabled'] == false;
    if (loopDisabled) return null;

    final rawSpeed = parallaxCfg['speedPxSec'] ??
        inf['speedPxSec'] ??
        inf['speed_px_sec'] ??
        (parallaxCfg['mode'] == 'infinite_horizontal'
            ? (parallaxCfg['speed'] ?? 20)
            : 0);
    final speed = (rawSpeed as num?)?.toDouble() ?? 0.0;
    if (speed <= 0) return null;

    final direction = (parallaxCfg['direction'] ?? inf['direction'] ?? 'right_to_left').toString();
    final mirror = parallaxCfg['mirror'] ??
        parallaxCfg['seamlessTile'] ??
        inf['mirror'] ??
        inf['seamlessTile'] ??
        inf['seamless_tile'] ??
        true;
    final pauseOnHover = parallaxCfg['pauseOnHover'] ??
        inf['pauseOnHover'] ??
        inf['pause_on_hover'] ??
        false;

    return InfiniteLayerConfig(
      speedPxSec: speed,
      direction: _directions.contains(direction) ? direction : 'right_to_left',
      mirror: mirror == true,
      pauseOnHover: pauseOnHover == true,
    );
  }

  return null;
}

/// An animated track, horizontal or vertical, that loops child pieces infinitely.
class InfiniteParallaxTrack extends StatefulWidget {
  final InfiniteLayerPlan plan;
  final double pieceWidth;
  final double pieceHeight;
  final Widget child;
  final bool disableAnimations;

  const InfiniteParallaxTrack({
    super.key,
    required this.plan,
    required this.pieceWidth,
    required this.pieceHeight,
    required this.child,
    this.disableAnimations = false,
  });

  @override
  State<InfiniteParallaxTrack> createState() => _InfiniteParallaxTrackState();
}

class _InfiniteParallaxTrackState extends State<InfiniteParallaxTrack>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  bool _isHovered = false;

  @override
  void initState() {
    super.initState();
    final durationMs = (widget.plan.durationSeconds * 1000).round();
    _controller = AnimationController(
      vsync: this,
      duration: Duration(milliseconds: durationMs > 0 ? durationMs : 1000),
    );

    if (widget.plan.duplicate && !widget.disableAnimations) {
      _controller.repeat();
    }
  }

  @override
  void didUpdateWidget(InfiniteParallaxTrack oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.plan.durationSeconds != oldWidget.plan.durationSeconds) {
      final durationMs = (widget.plan.durationSeconds * 1000).round();
      _controller.duration = Duration(milliseconds: durationMs > 0 ? durationMs : 1000);
      if (widget.plan.duplicate && !widget.disableAnimations && !_isHovered) {
        _controller.repeat();
      }
    }

    if (widget.disableAnimations != oldWidget.disableAnimations) {
      if (widget.disableAnimations) {
        _controller.stop();
        _controller.value = 0.0;
      } else if (widget.plan.duplicate && !_isHovered) {
        _controller.repeat();
      }
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _onMouseEnter(PointerEvent event) {
    if (!widget.plan.pauseOnHover) return;
    setState(() => _isHovered = true);
    _controller.stop();
  }

  void _onMouseExit(PointerEvent event) {
    if (!widget.plan.pauseOnHover) return;
    setState(() => _isHovered = false);
    if (!widget.disableAnimations && widget.plan.duplicate) {
      _controller.repeat();
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    if (!plan.duplicate || plan.copies <= 0 || widget.disableAnimations) {
      return SizedBox(
        width: widget.pieceWidth,
        height: widget.pieceHeight,
        child: widget.child,
      );
    }

    final pieces = <Widget>[];
    final effectivePieceWidth = widget.pieceWidth;
    final vertical = isVerticalLoop(plan.direction);
    final stretch = vertical ? (widget.pieceHeight + 1) / widget.pieceHeight : (effectivePieceWidth + 1) / effectivePieceWidth;

    for (int i = 0; i < plan.copies; i++) {
      final isOdd = i % 2 == 1;
      Widget pieceContent;
      if (isOdd && plan.mirror) {
        pieceContent = Transform(
          alignment: Alignment.center,
          transform: Matrix4.diagonal3Values(vertical ? 1.0 : -1.0, vertical ? -1.0 : 1.0, 1.0),
          child: SizedBox(
            width: effectivePieceWidth,
            height: widget.pieceHeight,
            child: widget.child,
          ),
        );
      } else {
        pieceContent = SizedBox(
          width: effectivePieceWidth,
          height: widget.pieceHeight,
          child: widget.child,
        );
      }
      // Stretched 1 px under the next piece (web SEAM_OVERLAP_PX): pieces that only touch leave a
      // half-transparent column on a fractional pixel, a 1 px line travelling with the scene.
      pieces.add(Transform(
        alignment: vertical ? Alignment.topCenter : Alignment.centerLeft,
        transform: Matrix4.diagonal3Values(vertical ? 1.0 : stretch, vertical ? stretch : 1.0, 1.0),
        child: pieceContent,
      ));
    }

    Widget track = AnimatedBuilder(
      animation: _controller,
      builder: (context, child) {
        final val = _controller.value;
        final double shift;
        if (plan.direction == 'left_to_right' || plan.direction == 'top_to_bottom') {
          shift = -(1.0 - val) * plan.unitPx;
        } else {
          shift = -val * plan.unitPx;
        }

        return Transform.translate(
          offset: vertical ? Offset(0.0, shift) : Offset(shift, 0.0),
          child: OverflowBox(
            alignment: Alignment.topLeft,
            minWidth: vertical ? widget.pieceWidth : 0.0,
            maxWidth: vertical ? widget.pieceWidth : double.infinity,
            minHeight: vertical ? 0.0 : widget.pieceHeight,
            maxHeight: vertical ? double.infinity : widget.pieceHeight,
            child: Flex(
              direction: vertical ? Axis.vertical : Axis.horizontal,
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: pieces,
            ),
          ),
        );
      },
    );

    if (plan.pauseOnHover) {
      track = MouseRegion(
        onEnter: _onMouseEnter,
        onExit: _onMouseExit,
        child: track,
      );
    }

    return ClipRect(
      child: SizedBox(
        width: widget.pieceWidth,
        height: widget.pieceHeight,
        child: track,
      ),
    );
  }
}
