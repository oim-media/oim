/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/widgets.dart';

import 'color_util.dart';

const _mask = 0xFFFFFFFF;
int _imul(int a, int b) => (a * b) & _mask;

/// Deterministic Mulberry32, as `@oim-media/core/src/generative/rng.ts`.
class Mulberry32 {
  Mulberry32(int seed) : _state = seed & _mask;
  int _state;

  double next() {
    _state = (_state + 0x6d2b79f5) & _mask;
    var t = _imul(_state ^ (_state >> 15), 1 | _state);
    t = ((t + _imul(t ^ (t >> 7), 61 | t)) & _mask) ^ t;
    return ((t ^ (t >> 14)) & _mask) / 4294967296.0;
  }
}

double _toLinear(double c) => c > 0.04045 ? math.pow((c + 0.055) / 1.055, 2.4).toDouble() : c / 12.92;
double _toSrgb(double c) {
  c = c.clamp(0.0, 1.0);
  return c > 0.0031308 ? 1.055 * math.pow(c, 1 / 2.4) - 0.055 : 12.92 * c;
}

double _cbrt(double x) => x < 0 ? -math.pow(-x, 1 / 3).toDouble() : math.pow(x, 1 / 3).toDouble();

List<double> _rgb(String hex) {
  var h = hex.trim().replaceFirst('#', '');
  if (h.length == 3) h = h.split('').map((c) => '$c$c').join();
  final n = int.tryParse(h, radix: 16) ?? 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

List<double> _oklab(List<double> c) {
  final r = _toLinear(c[0]), g = _toLinear(c[1]), b = _toLinear(c[2]);
  final l = _cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  final m = _cbrt(0.2118591070 * r + 0.6806951351 * g + 0.1074457579 * b);
  final s = _cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

/// Perceptual OKLab mix, as `@oim-media/core/src/generative/ramp.ts`.
Color oklabMix(String a, String b, double t) {
  t = t.clamp(0.0, 1.0);
  final p = _oklab(_rgb(a)), q = _oklab(_rgb(b));
  final L = p[0] + (q[0] - p[0]) * t, A = p[1] + (q[1] - p[1]) * t, B = p[2] + (q[2] - p[2]) * t;
  final l = math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3).toDouble();
  final m = math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3).toDouble();
  final s = math.pow(L - 0.0894841775 * A - 1.2914855480 * B, 3).toDouble();
  int ch(double v) => (_toSrgb(v) * 255).round().clamp(0, 255);
  return Color.fromARGB(255, ch(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      ch(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), ch(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s));
}

Color _layerColor(String mode, List<String> stops, String direction, int i, int total) {
  if (stops.isEmpty) stops = const ['#3b82f6', '#0f172a'];
  if (total <= 1) return oklabMix(stops[0], stops[0], 0);
  var t = i / (total - 1);
  if (direction == 'reverse') t = 1 - t;
  if (direction == 'radial') t = (t - 0.5).abs() * 2;
  if (mode == 'monochrome' || stops.length <= 2) return oklabMix(stops.first, stops.last, t);
  final segs = stops.length - 1;
  final st = t * segs;
  // A ring counts one past the last colour: reversed, that is below 0.
  final k = math.max(0, math.min(st.floor(), segs - 1));
  return oklabMix(stops[k], stops[k + 1], st - k);
}

/// Core reads a missing or zero seed as 42.
int _seed(Map gen) => switch ((gen['seed'] as num?)?.toInt() ?? 0) { 0 => 42, final s => s };

/// generatorId → (interpolation, boundary, layers, frequency, amplitude), as the core catalogue.
const _specs = {
  'stacked-waves': ('wave', 'shared', 5, 4, 0.5),
  'layered-waves': ('wave', 'independent', 5, 4, 0.5),
  'stacked-peaks': ('peak', 'shared', 5, 4, 0.6),
  'layered-peaks': ('peak', 'independent', 5, 4, 0.5),
  'stacked-steps': ('step', 'shared', 5, 5, 0.5),
  'layered-steps': ('step', 'independent', 5, 4, 0.5),
  'zigzag-chevron': ('zigzag', 'independent', 6, 4, 0.5),
};

double _num(Map p, String k, num d) {
  final v = p[k];
  final n = v is num ? v.toDouble() : (v is String ? double.tryParse(v) : null);
  return n == null || !n.isFinite ? d.toDouble() : n;
}

/// The layer-stack paths of `@oim-media/core/src/generative/primitives/layer-stack.ts`, in a w x h box.
List<(Path, Color)> layerStackPaths(Map gen, double w, double h, {double bleed = 1}) {
  final spec = _specs[gen['generatorId']] ?? _specs['stacked-waves']!;
  final p = (gen['params'] as Map?) ?? const {};
  final colors = (gen['colors'] as Map?) ?? const {};
  final layers = _num(p, 'layers', spec.$3).toInt().clamp(1, 12);
  final freq = _num(p, 'frequency', spec.$4).toInt().clamp(2, 12);
  final amp = _num(p, 'amplitude', spec.$5).clamp(0.0, 1.0);
  final balance = _num(p, 'balance', 0.5).clamp(0.0, 1.0);
  final anchor = (p['anchor'] is String && (p['anchor'] as String).isNotEmpty) ? p['anchor'] as String : 'bottom';
  final vertical = anchor == 'bottom' || anchor == 'top';
  final main = vertical ? h : w, cross = vertical ? w : h;
  final span = main / (layers + 1);
  final bias = (balance - 0.5) * cross * 0.4;
  final rng = Mulberry32(_seed(gen));
  final step = cross / freq;
  final pts = <List<Offset>>[];
  for (var l = 0; l < layers; l++) {
    final row = <Offset>[];
    for (var f = 0; f <= freq; f++) {
      final c = f * step + (f > 0 && f < freq ? bias : 0);
      final off = math.max(10.0, math.min(main - 10, (l + 1) * span + (rng.next() - 0.5) * span * amp * 1.6));
      row.add(vertical ? Offset(c, anchor == 'bottom' ? h - off : off) : Offset(anchor == 'right' ? w - off : off, c));
    }
    pts.add(row);
  }
  final order = spec.$2 == 'independent' ? [for (var l = layers - 1; l >= 0; l--) l] : [for (var l = 0; l < layers; l++) l];
  final stops = ((colors['stops'] as List?) ?? const []).whereType<String>().toList();
  return [
    for (final l in order) () {
      final q = pts[l];
      final path = Path()..moveTo(q[0].dx, q[0].dy);
      for (var i = 0; i < q.length - 1; i++) {
        final a = q[i], b = q[i + 1];
        switch (spec.$1) {
          case 'step':
            vertical ? path.lineTo(b.dx, a.dy) : path.lineTo(a.dx, b.dy);
            path.lineTo(b.dx, b.dy);
          case 'peak':
            path.lineTo(b.dx, b.dy);
          case 'zigzag':
            final s = l.isEven ? 30.0 : -30.0;
            path.lineTo((a.dx + b.dx) / 2 + (vertical ? 0 : s), (a.dy + b.dy) / 2 + (vertical ? s : 0));
            path.lineTo(b.dx, b.dy);
          default:
            final cx = a.dx + (b.dx - a.dx) * 0.5;
            path.cubicTo(cx, a.dy, cx, b.dy, b.dx, b.dy);
        }
      }
      if (spec.$2 == 'shared' && l > 0) {
        final d = switch (anchor) { 'bottom' => Offset(0, bleed), 'top' => Offset(0, -bleed), 'right' => Offset(bleed, 0), _ => Offset(-bleed, 0) };
        for (final o in pts[l - 1].reversed) {
          path.lineTo(o.dx + d.dx, o.dy + d.dy);
        }
      } else {
        switch (anchor) {
          case 'bottom':
            path..lineTo(w, h + bleed)..lineTo(0, h + bleed);
          case 'top':
            path..lineTo(w, -bleed)..lineTo(0, -bleed);
          case 'right':
            path..lineTo(w + bleed, h)..lineTo(w + bleed, 0);
          default:
            path..lineTo(-bleed, h)..lineTo(-bleed, 0);
        }
      }
      path.close();
      return (path, _layerColor('${colors['mode'] ?? ''}', stops, '${colors['direction'] ?? ''}', l, layers));
    }(),
  ];
}


/// A gradient over a mark's own box, as SVG's objectBoundingBox units.
class GenerativeGradient {
  const GenerativeGradient(this.axis, this.stops, {this.radial = false});
  /// Linear: x1, y1, x2, y2. Radial: cx, cy, r. In shares of the box.
  final List<double> axis;
  final List<(double, Color)> stops;
  final bool radial;

  ui.Shader shader(Rect box) {
    final at = [for (final (t, _) in stops) t], colors = [for (final (_, c) in stops) c];
    final m = (Matrix4.translationValues(box.left, box.top, 0)..scaleByDouble(box.width, box.height, 1, 1)).storage;
    return radial
        ? ui.Gradient.radial(Offset(axis[0], axis[1]), axis[2], colors, at, TileMode.clamp, m)
        : ui.Gradient.linear(Offset(axis[0], axis[1]), Offset(axis[2], axis[3]), colors, at, TileMode.clamp, m);
  }
}

/// One shape of a generator: a polygon, or a [curve]. [stroke] is drawn over the fill.
class GenerativeMark {
  const GenerativeMark(this.points, this.color, {this.alpha = 1, this.curve, this.gradient, this.stroke, this.strokeWidth = 0, this.join = StrokeJoin.miter});
  final List<Offset> points;
  final Color? color;
  final double alpha;
  final Path? curve;
  final GenerativeGradient? gradient;
  final Color? stroke;
  final double strokeWidth;
  final StrokeJoin join;
  Path toPath() => curve ?? (Path()..addPolygon(points, true));

  void paint(Canvas canvas) {
    final path = toPath();
    final grouped = stroke != null && alpha < 1;
    if (grouped) canvas.saveLayer(null, Paint()..color = Color.fromRGBO(0, 0, 0, alpha));
    final a = grouped ? 1.0 : alpha;
    if (gradient != null) {
      canvas.drawPath(path, Paint()..shader = gradient!.shader(path.getBounds()));
    } else if (color != null) {
      canvas.drawPath(path, Paint()..color = color!.withValues(alpha: color!.a * a));
    }
    if (stroke != null) {
      canvas.drawPath(path, Paint()..color = stroke!..style = PaintingStyle.stroke..strokeWidth = strokeWidth..strokeJoin = join);
    }
    if (grouped) canvas.restore();
  }
}

/// One catalogue layer: its marks plus the `<g>` blend, opacity and blur core wraps them in.
class GenerativeLayer {
  const GenerativeLayer(this.marks, {this.blend, this.opacity = 1, this.blur = 0});
  final List<GenerativeMark> marks;
  final BlendMode? blend;
  final double opacity;
  final double blur;
}

typedef _Primitive = (List<GenerativeMark>, double blur) Function(Map p, _Ctx c);

class _Ctx {
  _Ctx(this.w, this.h, this.rng, this.ramp);
  final double w, h;
  final Mulberry32 rng;
  final Color Function(int i, int total) ramp;
}

class _Part {
  const _Part(this.draw, {this.fixed = const {}, this.blend, this.opacity = 1, this.blur = 0});
  final _Primitive draw;
  final Map<String, Object> fixed;
  final BlendMode? blend;
  final double opacity, blur;
}

class _Generator {
  const _Generator(this.parts, this.ranges, {this.enums = const {}, this.grain = 0});
  final List<_Part> parts;
  /// Parameter → (default, min, max). A parameter outside the schema is not read, as in core.
  final Map<String, (double, double, double)> ranges;
  final Map<String, Object> enums;
  final double grain;

  Map<String, Object> params(Map raw) => {
        for (final MapEntry(key: k, value: (d, min, max)) in ranges.entries) k: _num(raw, k, d).clamp(min, max).toDouble(),
        for (final MapEntry(key: k, value: d) in enums.entries) k: raw[k] ?? d,
      };
}

const _fieldRanges = {'bands': (8.0, 3.0, 12.0), 'blur': (32.0, 0.0, 80.0), 'spread': (0.9, 0.0, 1.0)};

/// Every generator of `@oim-media/core/src/generative/catalog.ts` but the layer stacks above.
final Map<String, _Generator> _catalogue = {
  'circle-scatter': const _Generator([_Part(_scatter)],
      {'count': (3, 1, 40), 'sizeMin': (60, 10, 100), 'sizeMax': (180, 60, 300), 'minDistance': (40, 0, 100)}),
  'rose-petals': const _Generator([_Part(_scatter, fixed: {'element': 'petal'})], {'count': (12, 1, 40), 'sizeMin': (30, 10, 100)}),
  'blob-scene': const _Generator([_Part(_blob)], {'count': (2, 1, 6), 'points': (8, 5, 14), 'irregularity': (0.5, 0, 1)}, enums: {'anchor': 'corner-tr'}),
  'low-poly-grid': const _Generator([_Part(_mesh)], {'resolution': (8, 3, 20), 'distortion': (0.6, 0, 1), 'borderWidth': (0.5, 0, 4)}),
  'bullseye-gradient': const _Generator([_Part(_radial)], {'count': (16, 3, 48)}),
  'wintery-sunburst': const _Generator([_Part(_radial, fixed: {'kind': 'rays'})], {'count': (16, 3, 48)}),
  'radiant-gradient': const _Generator([_Part(_gradient, fixed: {'kind': 'radial'})], {'softness': (0.8, 0, 1)}),
  'blurry-gradient': const _Generator([_Part(_gradient)], {'angle': (135, 0, 360)}),
  'protruding-cubes': const _Generator([_Part(_isoGrid)], {'cols': (8, 4, 20), 'extrude': (0.6, 0, 1)}),
  'hollowed-boxes': const _Generator([_Part(_isoGrid, fixed: {'hollow': true})], {'cols': (8, 4, 20)}),
  'luz-difusa': const _Generator(
      [_Part(_gradient), _Part(_radial, blend: BlendMode.screen, opacity: 0.8, blur: 20)], {'angle': (135, 0, 360), 'softness': (0.8, 0.1, 1)},
      grain: 0.15),
  'malla-suave': const _Generator([_Part(_mesh, fixed: {'borderWidth': 0}), _Part(_radial, blend: BlendMode.softLight, opacity: 0.7)],
      {'resolution': (6, 3, 12), 'distortion': (0.5, 0, 1)}),
  'reticula': const _Generator([_Part(_gradient), _Part(_isoGrid, fixed: {'hollow': true}, blend: BlendMode.screen, opacity: 0.85)],
      {'cols': (10, 4, 24), 'angle': (120, 0, 360)},
      grain: 0.18),
  'polvo': const _Generator([_Part(_gradient, fixed: {'kind': 'radial'}), _Part(_scatter, blend: BlendMode.lighten, opacity: 0.65)],
      {'count': (35, 10, 80), 'sizeMin': (4, 2, 20), 'sizeMax': (20, 10, 50)},
      grain: 0.28),
  'field-rings': const _Generator([_Part(_field)], {..._fieldRanges, 'centerX': (0.5, 0, 1), 'centerY': (0.5, 0, 1)}),
  'field-waves': const _Generator([_Part(_field, fixed: {'kind': 'waves'})], {..._fieldRanges, 'frequency': (2, 1, 8), 'amplitude': (0.3, 0, 1)}, enums: {'anchor': 'bottom'}),
  'field-blobs': const _Generator([_Part(_field, fixed: {'kind': 'blobs'})], {..._fieldRanges, 'wobble': (0.4, 0, 1)}),
  'field-fan': const _Generator([_Part(_field, fixed: {'kind': 'fan'})], {..._fieldRanges, 'count': (7, 3, 16)}, enums: {'anchor': 'bottom'}),
  'field-portal': const _Generator([_Part(_field, fixed: {'kind': 'portal'})], {..._fieldRanges, 'radius': (0.5, 0, 1), 'inset': (0.8, 0, 1)}),
  'prism-bars': const _Generator([_Part(_bars)], {'count': (12, 4, 32), 'spread': (0.65, -1, 1), 'softness': (0, 0, 40), 'gap': (0, 0, 0.4)},
      enums: {'envelope': 'ramp', 'orientation': 'vertical', 'anchor': 'end', 'flip': false}),
};

double _lerp(double a, double b, double t) => a + (b - a) * t;
double _hypot(double a, double b) => math.sqrt(a * a + b * b);
List<Offset> _box(double x, double y, double w, double h) => [Offset(x, y), Offset(x + w, y), Offset(x + w, y + h), Offset(x, y + h)];

/// primitives/scatter.ts
(List<GenerativeMark>, double) _scatter(Map p, _Ctx c) {
  final target = _num(p, 'count', 3).clamp(1.0, 40.0);
  final sizeMin = math.max(10.0, _num(p, 'sizeMin', 60)), sizeMax = math.max(sizeMin, _num(p, 'sizeMax', 180));
  final gap = _num(p, 'minDistance', 40);
  final placed = <(double, double, double)>[];
  for (var tries = 0; placed.length < target && tries < target * 50; tries++) {
    final x = c.rng.next() * c.w, y = c.rng.next() * c.h, r = _lerp(sizeMin, sizeMax, c.rng.next());
    if (placed.every((o) => _hypot(x - o.$1, y - o.$2) >= o.$3 + r + gap)) placed.add((x, y, r));
  }
  return ([
    for (final (i, (x, y, r)) in placed.indexed)
      p['element'] == 'petal'
          ? GenerativeMark(const [], c.ramp(i, placed.length),
              alpha: 0.85, stroke: c.ramp(i, placed.length), strokeWidth: 1,
              curve: Path()..moveTo(x, y)..cubicTo(x + r, y - r * 1.5, x + r * 2, y, x, y + r * 2)..close())
          : GenerativeMark(const [], c.ramp(i, placed.length), alpha: 0.85, curve: Path()..addOval(Rect.fromCircle(center: Offset(x, y), radius: r))),
  ], 0);
}

/// Closed curve that starts at [from] and runs through the midpoints of [pts].
Path _smooth(Offset from, List<Offset> pts) {
  final path = Path()..moveTo(from.dx, from.dy);
  for (var i = 0; i < pts.length; i++) {
    final m = (pts[i] + pts[(i + 1) % pts.length]) / 2;
    path.quadraticBezierTo(pts[i].dx, pts[i].dy, m.dx, m.dy);
  }
  return path..close();
}

/// primitives/blob.ts
(List<GenerativeMark>, double) _blob(Map p, _Ctx c) {
  final count = _num(p, 'count', 1).toInt(), n = _num(p, 'points', 8).toInt();
  final irregularity = _num(p, 'irregularity', 0.5);
  final base = math.max(100.0, math.min(c.w, c.h) * 0.45);
  final at = switch (p['anchor']) {
    'corner-tl' => Offset.zero,
    'corner-tr' => Offset(c.w, 0),
    'corner-bl' => Offset(0, c.h),
    'corner-br' => Offset(c.w, c.h),
    _ => Offset(c.w / 2, c.h / 2),
  };
  return ([
    for (var b = 0; b < count; b++)
      () {
        final size = base * (1 - b * 0.15);
        final pts = [
          for (var i = 0; i < n; i++) at + Offset.fromDirection(i * math.pi * 2 / n, math.max(20, size + (c.rng.next() - 0.5) * size * irregularity)),
        ];
        return GenerativeMark(const [], c.ramp(b, count), alpha: 0.9 - b * 0.1, curve: _smooth(pts[0], pts));
      }(),
  ], 0);
}

/// Capped as in core: a very tall, very thin box would ask for millions of cells.
int _gridRows(int cols, _Ctx c) => (cols * (c.h / c.w)).round().clamp(3, 400);

/// primitives/mesh.ts
(List<GenerativeMark>, double) _mesh(Map p, _Ctx c) {
  final cols = _num(p, 'resolution', 8).toInt(), rows = _gridRows(cols, c);
  final distortion = _num(p, 'distortion', 0.6), border = _num(p, 'borderWidth', 0.5);
  final sx = c.w / cols, sy = c.h / rows;
  final grid = [
    for (var r = 0; r <= rows; r++)
      [
        for (var k = 0; k <= cols; k++)
          () {
            final edge = r == 0 || r == rows || k == 0 || k == cols;
            final jx = edge ? 0.0 : (c.rng.next() - 0.5) * sx * distortion;
            final jy = edge ? 0.0 : (c.rng.next() - 0.5) * sy * distortion;
            return Offset(k * sx + jx, r * sy + jy);
          }(),
      ],
  ];
  final total = rows * cols * 2;
  var index = 0;
  final marks = <GenerativeMark>[];
  for (var r = 0; r < rows; r++) {
    for (var k = 0; k < cols; k++) {
      final p1 = grid[r][k], p2 = grid[r][k + 1], p3 = grid[r + 1][k], p4 = grid[r + 1][k + 1];
      final c1 = c.ramp(index++, total), c2 = c.ramp(index++, total);
      // Both triangles of a cell take the first one's colour as their border.
      final stroke = border > 0 ? c1 : null;
      marks
        ..add(GenerativeMark([p1, p2, p3], c1, stroke: stroke, strokeWidth: border, join: StrokeJoin.bevel))
        ..add(GenerativeMark([p2, p4, p3], c2, stroke: stroke, strokeWidth: border, join: StrokeJoin.bevel));
    }
  }
  return (marks, 0);
}

/// primitives/radial.ts
(List<GenerativeMark>, double) _radial(Map p, _Ctx c) {
  final count = _num(p, 'count', 16).toInt();
  final distortion = _num(p, 'distortion', 0);
  final center = Offset(c.w / 2, c.h / 2);
  if (p['kind'] == 'rays') {
    final step = math.pi * 2 / count, reach = _hypot(c.w, c.h);
    return ([
      for (var i = 0; i < count; i++)
        GenerativeMark([
          center,
          center + Offset.fromDirection(i * step, reach),
          center + Offset.fromDirection((i + 0.5 + (c.rng.next() - 0.5) * distortion) * step, reach),
        ], c.ramp(i, count), alpha: 0.85),
    ], 0);
  }
  return ([
    for (var i = count; i >= 1; i--)
      () {
        final r = center.distance * math.pow(i / count, 1.2);
        if (distortion <= 0) return GenerativeMark(const [], c.ramp(i, count), alpha: 0.85, curve: Path()..addOval(Rect.fromCircle(center: center, radius: r)));
        return GenerativeMark([
          for (var k = 0; k < 12; k++) center + Offset.fromDirection(k * math.pi / 6, r + (c.rng.next() - 0.5) * r * distortion * 0.3),
        ], c.ramp(i, count), alpha: 0.85);
      }(),
  ], 0);
}

/// primitives/gradient.ts
(List<GenerativeMark>, double) _gradient(Map p, _Ctx c) {
  final stops = [(0.0, c.ramp(0, 2)), ((_num(p, 'softness', 0.8) * 100).round() / 100, c.ramp(1, 2))];
  final rad = _num(p, 'angle', 135) * math.pi / 180;
  double pct(double v) => (50 + v * 50).round() / 100;
  final axis = p['kind'] == 'radial' ? const [0.5, 0.5, 0.7] : [pct(-math.cos(rad)), pct(-math.sin(rad)), pct(math.cos(rad)), pct(math.sin(rad))];
  return ([GenerativeMark(_box(0, 0, c.w, c.h), null, gradient: GenerativeGradient(axis, stops, radial: p['kind'] == 'radial'))], 0);
}

/// primitives/iso-grid.ts
(List<GenerativeMark>, double) _isoGrid(Map p, _Ctx c) {
  final cols = _num(p, 'cols', 8).clamp(4.0, 20.0).toInt(), rows = _gridRows(cols, c);
  final extrude = _num(p, 'extrude', 0.6), hollow = p['hollow'] == true;
  final sx = c.w / cols, sy = c.h / rows;
  final end = c.ramp(1, 2), face = GenerativeGradient(const [0, 0, 1, 1], [(0, c.ramp(0, 2)), (1, end)]);
  final marks = <GenerativeMark>[];
  for (var i = 0; i < rows * cols; i++) {
    final x = (i % cols) * sx, y = (i ~/ cols) * sy, color = c.ramp(i, rows * cols);
    final o = (0.2 + c.rng.next() * 0.8) * 24 * extrude;
    if (hollow) {
      final inset = sx * 0.2;
      marks
        ..add(GenerativeMark(_box(x, y, sx, sy), null, stroke: end, strokeWidth: 1))
        ..add(GenerativeMark(_box(x + inset, y + inset, sx - inset * 2, sy - inset * 2), color, alpha: 0.65));
    } else {
      marks
        ..add(GenerativeMark(_box(x, y, sx, sy), null, gradient: face, stroke: end, strokeWidth: 1))
        ..add(GenerativeMark([Offset(x, y), Offset(x + o, y - o), Offset(x + sx + o, y - o), Offset(x + sx, y)], color, alpha: 0.75))
        ..add(GenerativeMark([Offset(x + sx, y), Offset(x + sx + o, y - o), Offset(x + sx + o, y + sy - o), Offset(x + sx, y + sy)], const Color(0xFF000000), alpha: 0.35));
    }
  }
  return (marks, 0);
}

/// primitives/field.ts
(List<GenerativeMark>, double) _field(Map p, _Ctx c) {
  final w = c.w, h = c.h;
  final bands = _num(p, 'bands', 8).round();
  final blur = _num(p, 'blur', 32) * w / 1080, spread = _num(p, 'spread', 0.9), o = 2 * blur;
  final anchor = p['anchor'] ?? 'bottom', sideways = anchor == 'left' || anchor == 'right';
  final along = sideways ? h : w, deep = sideways ? w : h;
  Offset edge(double u, double v) => switch (anchor) { 'top' => Offset(u, v), 'left' => Offset(v, u), 'right' => Offset(w - v, u), _ => Offset(u, h - v) };
  Path poly(List<Offset> pts) => Path()..addPolygon(pts, true);

  Path shape(double t) {
    switch (p['kind']) {
      case 'waves':
        final amp = _num(p, 'amplitude', 0.3) * deep / bands, depth = (deep + o) * (1 - t * spread);
        final phase = c.rng.next() * math.pi * 2, freq = _num(p, 'frequency', 2);
        return poly([
          edge(-o, -o),
          for (var s = 0; s <= 32; s++)
            () {
              final u = _lerp(-o, along + o, s / 32);
              return edge(u, depth + amp * math.sin(u / along * freq * math.pi * 2 + phase));
            }(),
          edge(along + o, -o),
        ]);
      case 'blobs':
        final wobble = _num(p, 'wobble', 0.4), rMax = (_hypot(w, h) / 2 + o) * (1 + wobble / 2);
        final r = _lerp(rMax, rMax * (1 - spread), t);
        final pts = [for (var k = 0; k < 8; k++) Offset(w / 2, h / 2) + Offset.fromDirection(k * math.pi / 4, r * (1 + (c.rng.next() - 0.5) * wobble * 0.5))];
        return _smooth((pts.last + pts.first) / 2, pts);
      case 'fan':
        final count = _num(p, 'count', 7).round(), rMax = _hypot(along, deep) + o;
        final r = _lerp(rMax, rMax * (1 - spread), t);
        return poly([
          edge(along / 2, -o),
          for (var k = 0; k <= count * 2; k++)
            () {
              final a = math.pi * k / (count * 2), rr = k.isOdd ? r : r * 0.75;
              return edge(along / 2 - math.cos(a) * rr, -o + math.sin(a) * rr);
            }(),
        ]);
      case 'portal':
        final box = (Offset.zero & Size(w, h)).deflate(_lerp(-o, _num(p, 'inset', 0.8) * spread * math.min(w, h) / 2, t));
        final r = math.min(_num(p, 'radius', 0.5), 0.5) * box.shortestSide;
        return Path()..addRRect(RRect.fromRectAndRadius(box, Radius.circular(r)));
      default:
        final cx = _num(p, 'centerX', 0.5) * w, cy = _num(p, 'centerY', 0.5) * h;
        final rMax = _hypot(math.max(cx, w - cx), math.max(cy, h - cy)) + o;
        return Path()..addOval(Rect.fromCircle(center: Offset(cx, cy), radius: _lerp(rMax, rMax * (1 - spread), t)));
    }
  }

  // The outermost band is the whole overdrawn canvas, so no figure leaves the corners bare.
  return ([
    GenerativeMark(_box(-o, -o, w + 2 * o, h + 2 * o), c.ramp(0, bands)),
    for (var i = 1; i < bands; i++) GenerativeMark(const [], c.ramp(i, bands), curve: shape(i / bands)),
  ], blur);
}

/// primitives/bars.ts
(List<GenerativeMark>, double) _bars(Map p, _Ctx c) {
  const samples = 6, bleed = 1.0;
  final count = _num(p, 'count', 12).round();
  final spread = _num(p, 'spread', 0.65), gap = _num(p, 'gap', 0), strength = spread.abs();
  final blur = _num(p, 'softness', 0) * math.min(c.w, c.h) / 1080, pad = blur > 0 ? (blur * 2).ceilToDouble() : 0.0;
  final vertical = p['orientation'] != 'horizontal', anchor = p['anchor'];
  final reversed = (p['flip'] == true) != (spread < 0);
  final colors = [for (var s = 0; s < samples; s++) c.ramp(s, samples)];
  final clear = colors[0].withValues(alpha: 0);
  double tenth(double pct) => (pct * 10).round() / 1000;

  List<(double, Color)> stops(double share) {
    if (anchor == 'center') {
      final half = (share * 0.5).clamp(0.05, 0.5), a = tenth((0.5 - half) * 100), b = tenth((0.5 + half) * 100);
      return [
        if (a > 0) (0, clear),
        for (var s = 0; s < samples; s++) (tenth(a * 100 + s / (samples - 1) * half * 100), s == 0 && a > 0 ? clear : colors[s]),
        for (var s = samples - 2; s >= 0; s--) (tenth(50 + (samples - 1 - s) / (samples - 1) * half * 100), s == 0 && b < 1 ? clear : colors[s]),
        if (b < 1) (1, clear),
      ];
    }
    final from = tenth((1 - share.clamp(0.08, 1.0)) * 100);
    return [
      if (from > 0) (0, clear),
      for (var s = 0; s < samples; s++) (tenth((from + s / (samples - 1) * (1 - from)) * 100), s == 0 && from > 0 ? clear : colors[s]),
    ];
  }

  final axis = anchor == 'start' ? (vertical ? const [0.0, 1.0, 0.0, 0.0] : const [1.0, 0.0, 0.0, 0.0]) : (vertical ? const [0.0, 0.0, 0.0, 1.0] : const [0.0, 0.0, 1.0, 0.0]);
  final step = ((vertical ? c.w : c.h) + pad * 2) / count, thick = step * (1 - gap);
  return ([
    for (var i = 0; i < count; i++)
      () {
        final u = reversed ? 1 - i / (count - 1) : i / (count - 1), random = c.rng.next();
        final e = switch (p['envelope']) {
          'crest' => 1 - (2 * u - 1).abs(),
          'valley' => (2 * u - 1).abs(),
          'wave' => 0.5 + 0.5 * math.sin(u * math.pi * 2 - math.pi / 2),
          'pulse' => 0.15 + 0.85 * random,
          _ => u,
        };
        final share = p['envelope'] == 'flat' ? _lerp(1, 0.55, strength * 0.4) : _lerp(1 - strength * 0.8, 1, e);
        // Bars without a gap overlap a little, so no seam shows between them.
        final at = -pad + i * step + (step - thick) / 2, size = thick + (i < count - 1 && gap == 0 ? 0.6 : 0);
        return GenerativeMark(vertical ? _box(at, -pad, size, c.h + bleed + pad * 2) : _box(-pad, at, c.w + pad * 2, size), null,
            gradient: GenerativeGradient(axis, stops(share)));
      }(),
  ], blur);
}

/// The marks of a catalogue generator, its layers sharing one rng as core does;
/// null for generators that keep the layer-stack path.
List<GenerativeLayer>? generativeLayers(Map gen, double w, double h) {
  final spec = _catalogue[gen['generatorId']];
  if (spec == null) return null;
  final colors = (gen['colors'] as Map?) ?? const {};
  final stops = [for (final s in (colors['stops'] as List?) ?? const []) '$s'];
  final ctx = _Ctx(w, h, Mulberry32(_seed(gen)), (i, total) => _layerColor('${colors['mode'] ?? ''}', stops, '${colors['direction'] ?? ''}', i, total));
  final params = spec.params((gen['params'] as Map?) ?? const {});
  return [
    for (final part in spec.parts)
      () {
        final (marks, blur) = part.draw({...part.fixed, ...params}, ctx);
        return GenerativeLayer(marks, blend: part.blend, opacity: part.opacity, blur: part.blur + blur);
      }(),
  ];
}

/// How strongly a generator's film grain is laid over it; 0 without one.
double generativeGrain(Map gen) => _catalogue[gen['generatorId']]?.grain ?? 0;

/// The blur of an SVG filter: it mixes the light of the colours, not their sRGB values.
ui.ImageFilter _svgBlur(double sigma) => ui.ImageFilter.compose(
    outer: const ColorFilter.linearToSrgbGamma(),
    inner: ui.ImageFilter.compose(outer: ui.ImageFilter.blur(sigmaX: sigma, sigmaY: sigma, tileMode: TileMode.decal), inner: const ColorFilter.srgbToLinearGamma()));

/// A shape's generative fill (v2 `fills[].generative`), covering its box as the web's SVG does.
class GenerativeFillPainter extends CustomPainter {
  GenerativeFillPainter(this.gen, this.unit, {this.grain});
  final Map gen;
  /// The noise tile, for a generator with film grain.
  final ui.Image? grain;
  /// Device px per design px: the generator's fixed offsets (10, 30) are design px.
  final double unit;

  @override
  void paint(Canvas canvas, Size size) {
    const bleed = 1.0;
    final w = math.max(size.width / unit, 1.0), h = math.max(size.height / unit, 1.0);
    canvas.clipRect(Offset.zero & size);
    canvas.scale(unit);
    final colors = (gen['colors'] as Map?) ?? const {};
    final bg = colors['backgroundVisible'] != false ? parseCssColor(colors['background']) : null;
    if (bg != null) canvas.drawRect(Rect.fromLTWH(0, 0, w, h + bleed), Paint()..color = bg);
    final composite = generativeLayers(gen, w, h);
    if (composite != null) {
      for (final layer in composite) {
        final grouped = layer.blend != null || layer.opacity < 1 || layer.blur > 0;
        if (grouped) {
          final paint = Paint()..blendMode = layer.blend ?? BlendMode.srcOver..color = Color.fromRGBO(0, 0, 0, layer.opacity);
          if (layer.blur > 0) paint.imageFilter = _svgBlur(layer.blur);
          canvas.saveLayer(null, paint);
        }
        for (final m in layer.marks) {
          m.paint(canvas);
        }
        if (grouped) canvas.restore();
      }
      if (grain != null) {
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h + bleed), Paint()
          ..color = Color.fromRGBO(0, 0, 0, generativeGrain(gen))
          ..shader = ui.ImageShader(grain!, TileMode.repeated, TileMode.repeated, Matrix4.identity().storage));
      }
      return;
    }
    for (final (path, color) in layerStackPaths(gen, w, h, bleed: bleed)) {
      canvas.drawPath(path, Paint()..color = color);
      canvas.drawPath(path, Paint()..color = color..style = PaintingStyle.stroke..strokeWidth = 0.5..strokeJoin = StrokeJoin.round);
    }
  }

  @override
  bool shouldRepaint(GenerativeFillPainter old) => old.gen != gen || old.unit != unit || old.grain != grain;
}
