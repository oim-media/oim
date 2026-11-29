// Copyright (c) 2026 Xue Studios LLC
// SPDX-License-Identifier: Apache-2.0

import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';

import 'texture.dart';

// A drawn texture paint (dots, lines, rings, grain): core `texture-css.ts` drawn on a canvas.
// 1.x files and the editor name the kinds in Spanish; 2.0 reads both.
const _kinds = {'dots': 'dots', 'puntos': 'dots', 'lines': 'lines', 'lineas': 'lines', 'rings': 'rings', 'anillos': 'rings', 'grain': 'grain', 'grano': 'grain'};

/// The kind of a texture paint, or null when no player draws it.
String? texturePaintKind(Map<dynamic, dynamic> t) => _kinds[t['type']];

/// The texture [t] (its `color` already a literal colour) at [opacity], lengths in canvas px times [unit].
class TexturePaintFill extends StatefulWidget {
  final Map<dynamic, dynamic> texture;
  final Color color;
  final double unit;
  const TexturePaintFill({super.key, required this.texture, required this.color, required this.unit});

  @override
  State<TexturePaintFill> createState() => _TexturePaintFillState();
}

class _TexturePaintFillState extends State<TexturePaintFill> {
  ui.Image? _grain;

  @override
  void initState() {
    super.initState();
    if (texturePaintKind(widget.texture) == 'grain') {
      final rgb = widget.color.toARGB32() & 0xffffff;
      final done = Completer<ui.Image>();
      final px = noiseTilePixels('paint-grain', rgb, widget.color.a, 128, 128);
      // The engine reads these pixels as premultiplied: unpremultiplied white would saturate to opaque.
      for (var i = 0; i < px.length; i += 4) {
        final a = px[i + 3];
        for (var c = 0; c < 3; c++) {
          px[i + c] = px[i + c] * a ~/ 255;
        }
      }
      ui.decodeImageFromPixels(px, 128, 128, ui.PixelFormat.rgba8888, done.complete);
      done.future.then((img) {
        if (mounted) setState(() => _grain = img);
      });
    }
  }

  @override
  Widget build(BuildContext context) => CustomPaint(painter: _TexturePainter(widget.texture, widget.color, widget.unit, _grain));
}

class _TexturePainter extends CustomPainter {
  final Map<dynamic, dynamic> t;
  final Color color;
  final double unit;
  final ui.Image? grain;
  _TexturePainter(this.t, this.color, this.unit, this.grain);

  double _num(Object? v, double d) => v is num ? v.toDouble() : d;

  @override
  void paint(Canvas canvas, Size size) {
    final kind = texturePaintKind(t);
    final step = math.max(2.0, _num(t['size'], 0) == 0 ? 20 : _num(t['size'], 20)) * unit;
    final paint = Paint()..color = color..isAntiAlias = true;
    canvas.save();
    canvas.clipRect(Offset.zero & size);
    switch (kind) {
      case 'dots':
        // radial-gradient(circle, c r, transparent r) in a step × step tile: a dot in each tile's centre.
        final r = math.max(0.5, _num(t['thickness'], 2)) * unit;
        for (var y = step / 2; y < size.height + step; y += step) {
          for (var x = step / 2; x < size.width + step; x += step) {
            canvas.drawCircle(Offset(x, y), r, paint);
          }
        }
      case 'grain':
        final img = grain;
        if (img != null) {
          final k = 128 * unit / img.width;
          canvas.drawRect(Offset.zero & size, Paint()..shader = ImageShader(img, TileMode.repeated, TileMode.repeated, Matrix4.diagonal3Values(k, k, 1).storage));
        }
      case 'rings':
        // repeating-radial-gradient from the centre: a band [step - w, step] every step + 1.
        final w = math.max(0.5, _num(t['thickness'], 1)) * unit;
        final period = step + unit;
        final c = size.center(Offset.zero);
        final far = math.sqrt(size.width * size.width + size.height * size.height) / 2;
        final ring = Paint()..color = color..style = PaintingStyle.stroke..strokeWidth = math.min(w, step);
        for (var r0 = math.max(0.0, step - w); r0 < far + period; r0 += period) {
          canvas.drawCircle(c, r0 + ring.strokeWidth / 2, ring);
        }
      case 'lines':
        final w = math.max(0.5, _num(t['thickness'], 1)) * unit;
        final angle = _num(t['angle'], 0);
        _lines(canvas, size, angle, w, step, paint);
        if (t['crossed'] == true) _lines(canvas, size, angle + 90, w, step, paint);
    }
    canvas.restore();
  }

  // repeating-linear-gradient(θ, c 0 w, transparent w step), 0° and 270° written 180° and 90°.
  void _lines(Canvas canvas, Size size, double deg, double w, double step, Paint paint) {
    var a = ((deg % 180) + 180) % 180;
    if (a == 0) a = 180;
    final th = a * math.pi / 180;
    final d = Offset(math.sin(th), -math.cos(th));
    final len = (size.width * d.dx).abs() + (size.height * d.dy).abs();
    final start = size.center(Offset.zero) - d * (len / 2);
    canvas.save();
    canvas.translate(start.dx, start.dy);
    canvas.rotate(math.atan2(d.dy, d.dx));
    final span = size.width + size.height;
    for (var p = 0.0; p < len; p += step) {
      canvas.drawRect(Rect.fromLTWH(p, -span, w, span * 2), paint);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_TexturePainter old) => old.t != t || old.color != color || old.unit != unit || old.grain != grain;
}
