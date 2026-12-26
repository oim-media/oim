/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import media.oim.sdk.model.OimGenerativeFill
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

internal class GenerativeStop(val offset: Double, val colorHex: String, val alpha: Float = 1f)

/**
 * A gradient over a mark's own box, as SVG's objectBoundingBox units.
 * Linear: x1, y1, x2, y2. Radial: cx, cy, r. In shares of the box.
 */
internal class GenerativeGradient(val axis: List<Double>, val stops: List<GenerativeStop>, val radial: Boolean = false) {
    fun shader(box: RectF, color: (String) -> Color): Shader {
        val colors = ArrayList<Int>()
        val at = ArrayList<Float>()
        fun add(t: Double, argb: Int) {
            at.add(max(at.lastOrNull() ?: 0f, t.toFloat()))
            colors.add(argb)
        }
        fun argb(s: GenerativeStop) = color(s.colorHex).let { it.copy(alpha = it.alpha * s.alpha).toArgb() }
        stops.forEachIndexed { i, s ->
            val before = stops.getOrNull(i - 1)
            // Skia mixes premultiplied colours and SVG does not: a stop that fades is cut into small steps.
            if (before != null && before.alpha != s.alpha) {
                for (k in 1 until 16) add(before.offset + (s.offset - before.offset) * k / 16, mixArgb(argb(before), argb(s), k / 16f))
            }
            add(s.offset, argb(s))
        }
        // A stop short of the end holds its colour; the platform needs two stops.
        if (at.last() < 1f) add(1.0, colors.last())
        val a = axis.map { it.toFloat() }
        val shader = if (radial) RadialGradient(a[0], a[1], a[2], colors.toIntArray(), at.toFloatArray(), Shader.TileMode.CLAMP)
        else LinearGradient(a[0], a[1], a[2], a[3], colors.toIntArray(), at.toFloatArray(), Shader.TileMode.CLAMP)
        shader.setLocalMatrix(Matrix().apply { setScale(box.width(), box.height()); postTranslate(box.left, box.top) })
        return shader
    }

    private fun mixArgb(a: Int, b: Int, t: Float): Int {
        fun ch(shift: Int) = (((a ushr shift) and 255) * (1 - t) + ((b ushr shift) and 255) * t).roundToInt() shl shift
        return ch(24) or ch(16) or ch(8) or ch(0)
    }
}

/** One shape of a generator: flat x,y pairs drawn closed, or a [curve]. [strokeHex] is drawn over the fill. */
internal class GenerativeMark(
    val points: FloatArray,
    val colorHex: String?,
    val alpha: Float = 1f,
    val curve: Path? = null,
    val gradient: GenerativeGradient? = null,
    val strokeHex: String? = null,
    val strokeWidth: Float = 0f,
    val join: Paint.Join = Paint.Join.MITER
) {
    fun toPath(): Path = curve ?: Path().apply {
        moveTo(points[0], points[1])
        for (i in 2 until points.size step 2) lineTo(points[i], points[i + 1])
        close()
    }

    fun draw(canvas: android.graphics.Canvas, color: (String) -> Color) {
        val path = toPath()
        val grouped = strokeHex != null && alpha < 1f
        if (grouped) canvas.saveLayerAlpha(null, (alpha * 255).roundToInt())
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        if (gradient != null) {
            paint.shader = gradient.shader(RectF().also { path.computeBounds(it, true) }, color)
            canvas.drawPath(path, paint)
            paint.shader = null
        } else if (colorHex != null) {
            val c = color(colorHex)
            paint.color = c.copy(alpha = if (grouped) c.alpha else c.alpha * alpha).toArgb()
            canvas.drawPath(path, paint)
        }
        if (strokeHex != null) {
            paint.color = color(strokeHex).toArgb()
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = strokeWidth
            paint.strokeJoin = join
            canvas.drawPath(path, paint)
        }
        if (grouped) canvas.restore()
    }
}

/** One catalogue layer: its marks plus the `<g>` blend, opacity and blur core wraps them in. */
internal class GenerativeLayer(val marks: List<GenerativeMark>, val blend: String? = null, val opacity: Float = 1f, val blur: Float = 0f)

private class Params(private val values: Map<String, Any>) {
    fun num(key: String, fallback: Double) = paramNumber(values, key, fallback)
    fun int(key: String, fallback: Double) = num(key, fallback).roundToInt()
    fun text(key: String) = values[key] as? String
    fun flag(key: String) = values[key] == true
}

private class Ctx(val w: Double, val h: Double, val rng: OimMulberry32, val ramp: (Int, Int) -> String)

/** A primitive's marks and the blur it asks for itself. */
private class Drawn(val marks: List<GenerativeMark>, val blur: Double = 0.0)

private class Part(
    val fixed: Map<String, Any> = emptyMap(),
    val blend: String? = null,
    val opacity: Float = 1f,
    val blur: Float = 0f,
    val draw: (Params, Ctx) -> Drawn
)

private class Range(val default: Double, val min: Double, val max: Double)

private class Generator(val parts: List<Part>, val ranges: Map<String, Range>, val enums: Map<String, Any> = emptyMap(), val grain: Float = 0f) {
    /** A parameter outside the schema is not read, as in core. */
    fun params(raw: Map<String, Any>): Map<String, Any> =
        ranges.mapValues { (k, r) -> paramNumber(raw, k, r.default).coerceIn(r.min, r.max) } + enums.mapValues { (k, d) -> raw[k] ?: d }
}

private fun r(default: Number, min: Number, max: Number) = Range(default.toDouble(), min.toDouble(), max.toDouble())

private val FIELD = mapOf("bands" to r(8, 3, 12), "blur" to r(32, 0, 80), "spread" to r(0.9, 0, 1))
private val BOTTOM = mapOf<String, Any>("anchor" to "bottom")
private fun kind(k: String) = mapOf<String, Any>("kind" to k)
private fun field(k: String, own: Map<String, Range>, enums: Map<String, Any> = emptyMap()) =
    Generator(listOf(Part(kind(k), draw = ::drawField)), FIELD + own, enums)

/** Every generator of `@oim-media/core/src/generative/catalog.ts` but the layer stacks. */
private val CATALOGUE: Map<String, Generator> = mapOf(
    "circle-scatter" to Generator(listOf(Part(draw = ::drawScatter)),
        mapOf("count" to r(3, 1, 40), "sizeMin" to r(60, 10, 100), "sizeMax" to r(180, 60, 300), "minDistance" to r(40, 0, 100))),
    "rose-petals" to Generator(listOf(Part(mapOf("element" to "petal"), draw = ::drawScatter)), mapOf("count" to r(12, 1, 40), "sizeMin" to r(30, 10, 100))),
    "blob-scene" to Generator(listOf(Part(draw = ::drawBlob)),
        mapOf("count" to r(2, 1, 6), "points" to r(8, 5, 14), "irregularity" to r(0.5, 0, 1)), mapOf("anchor" to "corner-tr")),
    "low-poly-grid" to Generator(listOf(Part(draw = ::drawMesh)), mapOf("resolution" to r(8, 3, 20), "distortion" to r(0.6, 0, 1), "borderWidth" to r(0.5, 0, 4))),
    "bullseye-gradient" to Generator(listOf(Part(draw = ::drawRadial)), mapOf("count" to r(16, 3, 48))),
    "wintery-sunburst" to Generator(listOf(Part(kind("rays"), draw = ::drawRadial)), mapOf("count" to r(16, 3, 48))),
    "radiant-gradient" to Generator(listOf(Part(kind("radial"), draw = ::drawGradient)), mapOf("softness" to r(0.8, 0, 1))),
    "blurry-gradient" to Generator(listOf(Part(draw = ::drawGradient)), mapOf("angle" to r(135, 0, 360))),
    "protruding-cubes" to Generator(listOf(Part(draw = ::drawIsoGrid)), mapOf("cols" to r(8, 4, 20), "extrude" to r(0.6, 0, 1))),
    "hollowed-boxes" to Generator(listOf(Part(mapOf("hollow" to true), draw = ::drawIsoGrid)), mapOf("cols" to r(8, 4, 20))),
    "luz-difusa" to Generator(listOf(Part(draw = ::drawGradient), Part(blend = "screen", opacity = 0.8f, blur = 20f, draw = ::drawRadial)),
        mapOf("angle" to r(135, 0, 360), "softness" to r(0.8, 0.1, 1)), grain = 0.15f),
    "malla-suave" to Generator(listOf(Part(mapOf("borderWidth" to 0), draw = ::drawMesh), Part(blend = "soft-light", opacity = 0.7f, draw = ::drawRadial)),
        mapOf("resolution" to r(6, 3, 12), "distortion" to r(0.5, 0, 1))),
    "reticula" to Generator(listOf(Part(draw = ::drawGradient), Part(mapOf("hollow" to true), blend = "screen", opacity = 0.85f, draw = ::drawIsoGrid)),
        mapOf("cols" to r(10, 4, 24), "angle" to r(120, 0, 360)), grain = 0.18f),
    "polvo" to Generator(listOf(Part(kind("radial"), draw = ::drawGradient), Part(blend = "lighten", opacity = 0.65f, draw = ::drawScatter)),
        mapOf("count" to r(35, 10, 80), "sizeMin" to r(4, 2, 20), "sizeMax" to r(20, 10, 50)), grain = 0.28f),
    "field-rings" to field("rings", mapOf("centerX" to r(0.5, 0, 1), "centerY" to r(0.5, 0, 1))),
    "field-waves" to field("waves", mapOf("frequency" to r(2, 1, 8), "amplitude" to r(0.3, 0, 1)), BOTTOM),
    "field-blobs" to field("blobs", mapOf("wobble" to r(0.4, 0, 1))),
    "field-fan" to field("fan", mapOf("count" to r(7, 3, 16)), BOTTOM),
    "field-portal" to field("portal", mapOf("radius" to r(0.5, 0, 1), "inset" to r(0.8, 0, 1))),
    "prism-bars" to Generator(listOf(Part(draw = ::drawBars)),
        mapOf("count" to r(12, 4, 32), "spread" to r(0.65, -1, 1), "softness" to r(0, 0, 40), "gap" to r(0, 0, 0.4)),
        mapOf("envelope" to "ramp", "orientation" to "vertical", "anchor" to "end", "flip" to false))
)

/** How strongly a generator's film grain is laid over it; 0 without one. */
internal fun generativeGrain(fill: OimGenerativeFill): Float = CATALOGUE[fill.generatorId]?.grain ?: 0f

/** The marks of a catalogue generator, its layers sharing one rng as core does; null for the layer stacks. */
internal fun buildGenerativeLayers(fill: OimGenerativeFill, width: Float, height: Float): List<GenerativeLayer>? {
    val spec = CATALOGUE[fill.generatorId] ?: return null
    val ctx = Ctx(width.toDouble(), height.toDouble(), OimMulberry32(generativeSeed(fill))) { i, total ->
        resolveGenerativeColor(fill.colorMode, fill.colorStops, fill.colorDirection, i, total)
    }
    val params = spec.params(fill.params)
    return spec.parts.map { part ->
        val drawn = part.draw(Params(part.fixed + params), ctx)
        GenerativeLayer(drawn.marks, part.blend, part.opacity, part.blur + drawn.blur.toFloat())
    }
}

private fun lerp(a: Double, b: Double, t: Double) = a + (b - a) * t

private class Pt(val x: Double, val y: Double) {
    operator fun plus(o: Pt) = Pt(x + o.x, y + o.y)
    fun mid(o: Pt) = Pt((x + o.x) / 2, (y + o.y) / 2)
}

private fun polar(angle: Double, r: Double) = Pt(cos(angle) * r, sin(angle) * r)
private fun flat(vararg p: Pt) = FloatArray(p.size * 2) { (if (it % 2 == 0) p[it / 2].x else p[it / 2].y).toFloat() }
private fun box(x: Double, y: Double, w: Double, h: Double) = flat(Pt(x, y), Pt(x + w, y), Pt(x + w, y + h), Pt(x, y + h))
private fun circle(c: Pt, r: Double) = Path().apply { addOval(RectF((c.x - r).toFloat(), (c.y - r).toFloat(), (c.x + r).toFloat(), (c.y + r).toFloat()), Path.Direction.CW) }
private val NONE = FloatArray(0)

/** Closed curve that starts at [from] and runs through the midpoints of [pts]. */
private fun smooth(from: Pt, pts: List<Pt>) = Path().apply {
    moveTo(from.x.toFloat(), from.y.toFloat())
    pts.forEachIndexed { i, p ->
        val m = p.mid(pts[(i + 1) % pts.size])
        quadTo(p.x.toFloat(), p.y.toFloat(), m.x.toFloat(), m.y.toFloat())
    }
    close()
}

/** primitives/scatter.ts */
private fun drawScatter(p: Params, c: Ctx): Drawn {
    val target = p.num("count", 3.0).coerceIn(1.0, 40.0)
    val sizeMin = max(10.0, p.num("sizeMin", 60.0))
    val sizeMax = max(sizeMin, p.num("sizeMax", 180.0))
    val gap = p.num("minDistance", 40.0)
    val placed = ArrayList<Pair<Pt, Double>>()
    var tries = 0
    while (placed.size < target && tries++ < target * 50) {
        val at = Pt(c.rng.next() * c.w, c.rng.next() * c.h)
        val radius = lerp(sizeMin, sizeMax, c.rng.next())
        if (placed.all { (o, or) -> hypot(at.x - o.x, at.y - o.y) >= or + radius + gap }) placed.add(at to radius)
    }
    return Drawn(placed.mapIndexed { i, (at, radius) ->
        val color = c.ramp(i, placed.size)
        if (p.text("element") != "petal") return@mapIndexed GenerativeMark(NONE, color, 0.85f, circle(at, radius))
        val x = at.x.toFloat()
        val y = at.y.toFloat()
        val s = radius.toFloat()
        val petal = Path().apply { moveTo(x, y); cubicTo(x + s, y - s * 1.5f, x + s * 2, y, x, y + s * 2); close() }
        GenerativeMark(NONE, color, 0.85f, petal, strokeHex = color, strokeWidth = 1f)
    })
}

/** primitives/blob.ts */
private fun drawBlob(p: Params, c: Ctx): Drawn {
    val count = p.num("count", 1.0).toInt()
    val n = p.num("points", 8.0).toInt()
    val irregularity = p.num("irregularity", 0.5)
    val base = max(100.0, min(c.w, c.h) * 0.45)
    val at = when (p.text("anchor")) {
        "corner-tl" -> Pt(0.0, 0.0)
        "corner-tr" -> Pt(c.w, 0.0)
        "corner-bl" -> Pt(0.0, c.h)
        "corner-br" -> Pt(c.w, c.h)
        else -> Pt(c.w / 2, c.h / 2)
    }
    return Drawn(List(count) { b ->
        val size = base * (1 - b * 0.15)
        val pts = List(n) { at + polar(it * PI * 2 / n, max(20.0, size + (c.rng.next() - 0.5) * size * irregularity)) }
        GenerativeMark(NONE, c.ramp(b, count), 0.9f - b * 0.1f, smooth(pts[0], pts))
    })
}

/** Capped as in core: a very tall, very thin box would ask for millions of cells. */
private fun gridRows(cols: Int, c: Ctx) = (cols * (c.h / c.w)).roundToInt().coerceIn(3, 400)

/** primitives/mesh.ts */
private fun drawMesh(p: Params, c: Ctx): Drawn {
    val cols = p.num("resolution", 8.0).toInt()
    val rows = gridRows(cols, c)
    val distortion = p.num("distortion", 0.6)
    val border = p.num("borderWidth", 0.5).toFloat()
    val stepX = c.w / cols
    val stepY = c.h / rows
    val grid = List(rows + 1) { r ->
        List(cols + 1) { k ->
            val edge = r == 0 || r == rows || k == 0 || k == cols
            val jx = if (edge) 0.0 else (c.rng.next() - 0.5) * stepX * distortion
            val jy = if (edge) 0.0 else (c.rng.next() - 0.5) * stepY * distortion
            Pt(k * stepX + jx, r * stepY + jy)
        }
    }
    val total = rows * cols * 2
    var index = 0
    val marks = ArrayList<GenerativeMark>(total)
    for (r in 0 until rows) for (k in 0 until cols) {
        val c1 = c.ramp(index++, total)
        val c2 = c.ramp(index++, total)
        // Both triangles of a cell take the first one's colour as their border.
        val stroke = c1.takeIf { border > 0 }
        marks.add(GenerativeMark(flat(grid[r][k], grid[r][k + 1], grid[r + 1][k]), c1, strokeHex = stroke, strokeWidth = border, join = Paint.Join.BEVEL))
        marks.add(GenerativeMark(flat(grid[r][k + 1], grid[r + 1][k + 1], grid[r + 1][k]), c2, strokeHex = stroke, strokeWidth = border, join = Paint.Join.BEVEL))
    }
    return Drawn(marks)
}

/** primitives/radial.ts */
private fun drawRadial(p: Params, c: Ctx): Drawn {
    val count = p.num("count", 16.0).toInt()
    val distortion = p.num("distortion", 0.0)
    val center = Pt(c.w / 2, c.h / 2)
    if (p.text("kind") == "rays") {
        val step = PI * 2 / count
        val reach = hypot(c.w, c.h)
        return Drawn(List(count) { i ->
            val end = (i + 0.5 + (c.rng.next() - 0.5) * distortion) * step
            GenerativeMark(flat(center, center + polar(i * step, reach), center + polar(end, reach)), c.ramp(i, count), 0.85f)
        })
    }
    return Drawn((count downTo 1).map { i ->
        val radius = hypot(center.x, center.y) * (i.toDouble() / count).pow(1.2)
        if (distortion <= 0) GenerativeMark(NONE, c.ramp(i, count), 0.85f, circle(center, radius))
        else GenerativeMark(
            flat(*Array(12) { center + polar(it * PI / 6, radius + (c.rng.next() - 0.5) * radius * distortion * 0.3) }), c.ramp(i, count), 0.85f
        )
    })
}

/** primitives/gradient.ts */
private fun drawGradient(p: Params, c: Ctx): Drawn {
    val radial = p.text("kind") == "radial"
    val angle = p.num("angle", 135.0) * PI / 180
    fun share(v: Double) = (50 + v * 50).roundToInt() / 100.0
    val axis = if (radial) listOf(0.5, 0.5, 0.7) else listOf(share(-cos(angle)), share(-sin(angle)), share(cos(angle)), share(sin(angle)))
    val stops = listOf(GenerativeStop(0.0, c.ramp(0, 2)), GenerativeStop((p.num("softness", 0.8) * 100).roundToInt() / 100.0, c.ramp(1, 2)))
    return Drawn(listOf(GenerativeMark(box(0.0, 0.0, c.w, c.h), null, gradient = GenerativeGradient(axis, stops, radial))))
}

/** primitives/iso-grid.ts */
private fun drawIsoGrid(p: Params, c: Ctx): Drawn {
    val cols = p.num("cols", 8.0).coerceIn(4.0, 20.0).toInt()
    val rows = gridRows(cols, c)
    val extrude = p.num("extrude", 0.6)
    val sx = c.w / cols
    val sy = c.h / rows
    val end = c.ramp(1, 2)
    val face = GenerativeGradient(listOf(0.0, 0.0, 1.0, 1.0), listOf(GenerativeStop(0.0, c.ramp(0, 2)), GenerativeStop(1.0, end)))
    val marks = ArrayList<GenerativeMark>()
    for (i in 0 until rows * cols) {
        val x = (i % cols) * sx
        val y = (i / cols) * sy
        val color = c.ramp(i, rows * cols)
        val o = (0.2 + c.rng.next() * 0.8) * 24 * extrude
        if (p.flag("hollow")) {
            val inset = sx * 0.2
            marks.add(GenerativeMark(box(x, y, sx, sy), null, strokeHex = end, strokeWidth = 1f))
            marks.add(GenerativeMark(box(x + inset, y + inset, sx - inset * 2, sy - inset * 2), color, 0.65f))
        } else {
            marks.add(GenerativeMark(box(x, y, sx, sy), null, gradient = face, strokeHex = end, strokeWidth = 1f))
            marks.add(GenerativeMark(flat(Pt(x, y), Pt(x + o, y - o), Pt(x + sx + o, y - o), Pt(x + sx, y)), color, 0.75f))
            marks.add(GenerativeMark(flat(Pt(x + sx, y), Pt(x + sx + o, y - o), Pt(x + sx + o, y + sy - o), Pt(x + sx, y + sy)), "#000000", 0.35f))
        }
    }
    return Drawn(marks)
}

/** primitives/field.ts */
private fun drawField(p: Params, c: Ctx): Drawn {
    val w = c.w
    val h = c.h
    val bands = p.int("bands", 8.0)
    val blur = p.num("blur", 32.0) * w / 1080
    val spread = p.num("spread", 0.9)
    val o = 2 * blur
    val anchor = p.text("anchor")
    val sideways = anchor == "left" || anchor == "right"
    val along = if (sideways) h else w
    val deep = if (sideways) w else h
    fun edge(u: Double, v: Double) = when (anchor) {
        "top" -> Pt(u, v)
        "left" -> Pt(v, u)
        "right" -> Pt(w - v, u)
        else -> Pt(u, h - v)
    }

    fun band(t: Double, color: String): GenerativeMark = when (p.text("kind")) {
        "waves" -> {
            val amp = p.num("amplitude", 0.3) * deep / bands
            val depth = (deep + o) * (1 - t * spread)
            val freq = p.num("frequency", 2.0)
            val phase = c.rng.next() * PI * 2
            val crest = Array(33) { s ->
                val u = lerp(-o, along + o, s / 32.0)
                edge(u, depth + amp * sin(u / along * freq * PI * 2 + phase))
            }
            GenerativeMark(flat(edge(-o, -o), *crest, edge(along + o, -o)), color)
        }
        "blobs" -> {
            val wobble = p.num("wobble", 0.4)
            val reach = (hypot(w, h) / 2 + o) * (1 + wobble / 2)
            val radius = lerp(reach, reach * (1 - spread), t)
            val pts = List(8) { Pt(w / 2, h / 2) + polar(it * PI / 4, radius * (1 + (c.rng.next() - 0.5) * wobble * 0.5)) }
            GenerativeMark(NONE, color, curve = smooth(pts.last().mid(pts[0]), pts))
        }
        "fan" -> {
            val count = p.int("count", 7.0)
            val reach = hypot(along, deep) + o
            val radius = lerp(reach, reach * (1 - spread), t)
            val tips = Array(count * 2 + 1) { k ->
                val a = PI * k / (count * 2)
                val tip = if (k % 2 == 1) radius else radius * 0.75
                edge(along / 2 - cos(a) * tip, -o + sin(a) * tip)
            }
            GenerativeMark(flat(edge(along / 2, -o), *tips), color)
        }
        "portal" -> {
            val inset = lerp(-o, p.num("inset", 0.8) * spread * min(w, h) / 2, t)
            val side = min(w, h) - inset * 2
            val radius = (min(p.num("radius", 0.5), 0.5) * side).toFloat()
            val frame = RectF(inset.toFloat(), inset.toFloat(), (w - inset).toFloat(), (h - inset).toFloat())
            GenerativeMark(NONE, color, curve = Path().apply { addRoundRect(frame, radius, radius, Path.Direction.CW) })
        }
        else -> {
            val center = Pt(p.num("centerX", 0.5) * w, p.num("centerY", 0.5) * h)
            val reach = hypot(max(center.x, w - center.x), max(center.y, h - center.y)) + o
            GenerativeMark(NONE, color, curve = circle(center, lerp(reach, reach * (1 - spread), t)))
        }
    }

    // The outermost band is the whole overdrawn canvas, so no figure leaves the corners bare.
    val frame = GenerativeMark(box(-o, -o, w + 2 * o, h + 2 * o), c.ramp(0, bands))
    return Drawn(listOf(frame) + (1 until bands).map { band(it.toDouble() / bands, c.ramp(it, bands)) }, blur)
}

private const val BAR_SAMPLES = 6

/** primitives/bars.ts */
private fun drawBars(p: Params, c: Ctx): Drawn {
    val bleed = 1.0
    val count = p.int("count", 12.0)
    val spread = p.num("spread", 0.65)
    val gap = p.num("gap", 0.0)
    val strength = abs(spread)
    val blur = p.num("softness", 0.0) * min(c.w, c.h) / 1080
    val pad = if (blur > 0) ceil(blur * 2) else 0.0
    val vertical = p.text("orientation") != "horizontal"
    val anchor = p.text("anchor")
    val reversed = p.flag("flip") != (spread < 0)
    val colors = List(BAR_SAMPLES) { c.ramp(it, BAR_SAMPLES) }
    val clear = GenerativeStop(0.0, colors[0], 0f)
    fun tenth(percent: Double) = (percent * 10).roundToInt() / 1000.0

    fun stops(share: Double): List<GenerativeStop> = buildList {
        val last = BAR_SAMPLES - 1.0
        if (anchor == "center") {
            val half = (share * 0.5).coerceIn(0.05, 0.5)
            val a = tenth((0.5 - half) * 100)
            val b = tenth((0.5 + half) * 100)
            if (a > 0) add(clear)
            for (s in 0 until BAR_SAMPLES) add(GenerativeStop(tenth(a * 100 + s / last * half * 100), colors[s], if (s == 0 && a > 0) 0f else 1f))
            for (s in BAR_SAMPLES - 2 downTo 0) add(GenerativeStop(tenth(50 + (last - s) / last * half * 100), colors[s], if (s == 0 && b < 1) 0f else 1f))
            if (b < 1) add(GenerativeStop(1.0, colors[0], 0f))
        } else {
            val from = tenth((1 - share.coerceIn(0.08, 1.0)) * 100)
            if (from > 0) add(clear)
            for (s in 0 until BAR_SAMPLES) add(GenerativeStop(tenth((from + s / last * (1 - from)) * 100), colors[s], if (s == 0 && from > 0) 0f else 1f))
        }
    }

    val start = if (anchor == "start") 1.0 else 0.0
    val axis = if (vertical) listOf(0.0, start, 0.0, 1 - start) else listOf(start, 0.0, 1 - start, 0.0)
    val step = ((if (vertical) c.w else c.h) + pad * 2) / count
    val thick = step * (1 - gap)
    return Drawn(List(count) { i ->
        val along = i / (count - 1.0)
        val u = if (reversed) 1 - along else along
        val random = c.rng.next()
        val e = when (p.text("envelope")) {
            "crest" -> 1 - abs(2 * u - 1)
            "valley" -> abs(2 * u - 1)
            "wave" -> 0.5 + 0.5 * sin(u * PI * 2 - PI / 2)
            "pulse" -> 0.15 + 0.85 * random
            else -> u
        }
        val share = if (p.text("envelope") == "flat") lerp(1.0, 0.55, strength * 0.4) else lerp(1 - strength * 0.8, 1.0, e)
        val at = -pad + i * step + (step - thick) / 2
        // Bars without a gap overlap a little, so no seam shows between them.
        val size = thick + if (i < count - 1 && gap == 0.0) 0.6 else 0.0
        val rect = if (vertical) box(at, -pad, size, c.h + bleed + pad * 2) else box(-pad, at, c.w + pad * 2, size)
        GenerativeMark(rect, null, gradient = GenerativeGradient(axis, stops(share)))
    }, blur)
}
