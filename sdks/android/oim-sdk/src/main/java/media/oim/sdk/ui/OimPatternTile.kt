/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

// The tile of a pattern fill, ported from generatePatternSVG in @oim-media/core
// (patterns.ts): the same seeded layout, checked against packages/spec/pattern-cases.json,
// painted on a bitmap instead of written as SVG.

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.toArgb
import media.oim.sdk.model.OimPatternFill
import org.xmlpull.v1.XmlPullParser
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

internal const val PATTERN_TILE = 160.0
private const val DEFAULT_COUNT = 15
private const val DEFAULT_DISPERSION = 0.5
private const val MAX_SPREAD = 4
private const val MAX_SPREAD_FIGURES = 600
private const val MAX_FIGURE_CHARS = 8000
/** The editor stops at 35 a tile; a hand-made file must not exhaust the phone's memory. */
private const val MAX_FIGURES_PER_KIND = 600

/** PATTERN_PRESET_SVGS, in their 24-unit box. */
private val PRESETS = mapOf(
    "clouds" to """<path d="M17.5 19A5.5 5.5 0 0 0 18 8.02a7.5 7.5 0 0 0-14.93 2.1A5.5 5.5 0 0 0 4.5 21h13a1 1 0 0 0 0-2z"/>""",
    "stars" to """<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>""",
    "heart" to """<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>""",
    "bubbles" to """<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="15" cy="9" r="2"/>""",
    "bolt" to """<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>""",
    "leaf" to """<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 3.5 1 8a7 7 0 0 1-9 10z"/>""",
    "drop" to """<path d="M12 22a7 7 0 0 0 7-7c0-4.3-7-13-7-13S5 10.7 5 15a7 7 0 0 0 7 7z"/>""",
    "moon" to """<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>""",
    "crown" to """<path d="M2 4l3 12h14l3-12-6 7-4-7-4 7-6-7z"/>""",
    "grid" to """<path d="M24 0 H0 V24" fill="none" stroke-width="1"/>""",
    "waves" to """<path d="M0 12 Q6 6 12 12 T24 12" fill="none" stroke-width="2" stroke-linecap="round"/>""",
    "stripes" to """<path d="M0 0 L24 24 M-12 12 L12 36 M12 -12 L36 12" fill="none" stroke-width="3"/>""",
    "dots" to """<circle cx="12" cy="12" r="6"/>""",
    "zigzags" to """<path d="M0 12 L6 18 L18 6 L24 12" fill="none" stroke-width="2" stroke-linejoin="round"/>""",
)
private val STROKE_ONLY = setOf("waves", "grid", "stripes", "zigzags")

/** seededRandom of patterns.ts. */
private fun seededRandom(seed: Double): Double {
    val x = sin(seed) * 10000.0
    return x - floor(x)
}

/** How many figures of each kind a 160-unit tile holds. */
private fun OimPatternFill.perTile(): List<Int> {
    val kinds = svgs.size.coerceAtLeast(1)
    return List(kinds) { i ->
        (counts.getOrNull(i)?.toInt() ?: max(1, (DEFAULT_COUNT.toDouble() / kinds).roundToInt())).coerceIn(0, MAX_FIGURES_PER_KIND)
    }
}

/** patternSpread of patterns.ts: tiles a side before the drawing repeats. A tile the file carries is already drawn. */
internal fun patternSpread(pattern: OimPatternFill): Int {
    if (pattern.tilePaths.isNotEmpty()) return 1
    val figures = pattern.perTile().sum()
    var spread = pattern.spread.coerceIn(1, MAX_SPREAD)
    while (spread > 1 && figures * spread * spread > MAX_SPREAD_FIGURES) spread--
    return spread
}

/** One placed figure; [color] is still the author's text, a palette role included. */
internal data class PatternFigure(val item: String, val x: Double, val y: Double, val scale: Double, val rotation: Double, val color: String)

/** Where every figure of the tile goes, the copies that cross an edge included. */
internal fun patternLayout(pattern: OimPatternFill, spread: Int = patternSpread(pattern)): List<PatternFigure> {
    val side = PATTERN_TILE * spread
    val scale = pattern.scale.toDouble()
    val items = pattern.svgs.ifEmpty { listOf(pattern.preset) }
    val colors = pattern.colors.ifEmpty { listOf("#000000") }
    val perTile = pattern.perTile()
    val ownLists = pattern.counts.isNotEmpty() || pattern.dispersions.isNotEmpty()
    fun sizeOf(figure: Int) = pattern.sizes.getOrNull(figure) ?: 1.0
    fun dispersionOf(figure: Int) = pattern.dispersions.getOrNull(figure) ?: DEFAULT_DISPERSION
    val out = mutableListOf<PatternFigure>()

    if (spread > 1) {
        for (f in spreadLayout(side, perTile, spread, ::dispersionOf)) {
            val color = if (ownLists || items.size > 1) colors.getOrNull(f.kind) ?: colors[0] else colors[f.index % colors.size]
            val k = f.scale * sizeOf(f.kind) * scale
            val reach = 17 * k + 2
            for (dx in EDGES) for (dy in EDGES) {
                val x = f.x + dx * side
                val y = f.y + dy * side
                if (x < -reach || x > side + reach || y < -reach || y > side + reach) continue
                out += PatternFigure(items[f.kind], x, y, k, f.rotation, color)
            }
        }
        return out
    }

    fun grid(count: Int, seedFrom: Int, kindOf: (Int) -> Int, colorOf: (Int) -> String) {
        if (count <= 0) return
        val cols = ceil(sqrt(count.toDouble())).toInt()
        val cell = side / cols
        for (i in 0 until count) {
            val kind = kindOf(i)
            // Without its own lists every figure takes the default, as there.
            val dispersion = if (ownLists) dispersionOf(kind) else DEFAULT_DISPERSION
            val seed = (seedFrom + i) * 23.456 + 1.23
            val x0 = ((i % cols) * cell + cell / 2 + (seededRandom(seed) - 0.5) * cell * dispersion * 1.5).coerceIn(5.0, side - 5)
            val y0 = ((i / cols) * cell + cell / 2 + (seededRandom(seed + 7.4) - 0.5) * cell * dispersion * 1.5).coerceIn(5.0, side - 5)
            val k = (0.8 + (seededRandom(seed + 13.9) - 0.5) * 0.7 * dispersion) * sizeOf(kind) * scale
            val rotation = seededRandom(seed + 19.3) * 360 * dispersion
            for ((dx, dy) in WRAPS) {
                val x = x0 + dx * side
                val y = y0 + dy * side
                if (x > -30 && x < side + 30 && y > -30 && y < side + 30) out += PatternFigure(items[kind], x, y, k, rotation, colorOf(i))
            }
        }
    }
    if (ownLists) {
        perTile.forEachIndexed { kind, count -> grid(count, kind * 100, { kind }) { colors.getOrNull(kind) ?: colors[0] } }
    } else {
        grid(DEFAULT_COUNT, 0, { it % items.size }) { colors[it % colors.size] }
    }
    return out
}

private val EDGES = listOf(-1, 0, 1)
/** The order generatePatternSVG writes the copies in, which is the order they overlap in. */
private val WRAPS = listOf(0 to 0, -1 to 0, 1 to 0, 0 to -1, 0 to 1, -1 to -1, -1 to 1, 1 to -1, 1 to 1)

private class Placed(val kind: Int, val index: Int, val x: Double, val y: Double, val scale: Double, val rotation: Double)

/** spreadLayout of patterns.ts: one shared grid, dealt in random order, each figure inside its own cell. */
private fun spreadLayout(side: Double, perTile: List<Int>, spread: Int, dispersionOf: (Int) -> Double): List<Placed> {
    val kinds = perTile.flatMapIndexed { kind, n -> List(n * spread * spread) { kind } }.toMutableList()
    for (i in kinds.lastIndex downTo 1) {
        val j = floor(seededRandom(i * 17.137 + 3.71) * (i + 1)).toInt()
        kinds[i] = kinds[j].also { kinds[j] = kinds[i] }
    }
    val total = kinds.size
    val rows = max(1, sqrt(total.toDouble()).roundToInt())
    val placed = ArrayList<Placed>(total)
    for (r in 0 until rows) {
        val first = r * total / rows
        val inRow = (r + 1) * total / rows - first
        for (c in 0 until inRow) {
            val index = first + c
            val dispersion = dispersionOf(kinds[index]).coerceIn(0.0, 1.0)
            val seed = index * 23.456 + 1.23
            var x = 0.0
            var y = 0.0
            var best = -1.0
            // Of a few random spots in its cell, the one farthest from the figures already placed.
            for (t in 0 until 8) {
                val px = (c + 0.5 + (seededRandom(seed + t * 3.17) - 0.5) * dispersion) * side / inRow
                val py = (r + 0.5 + (seededRandom(seed + 7.4 + t * 5.71) - 0.5) * dispersion) * side / rows
                var gap = Double.POSITIVE_INFINITY
                for (other in placed) {
                    val dx = abs(other.x - px)
                    val dy = abs(other.y - py)
                    val gx = min(dx, side - dx)
                    val gy = min(dy, side - dy)
                    gap = min(gap, gx * gx + gy * gy)
                }
                if (gap > best) {
                    x = px
                    y = py
                    best = gap
                }
            }
            placed += Placed(
                kinds[index], index, x, y,
                0.8 + (seededRandom(seed + 13.9) - 0.5) * 0.7 * dispersion,
                seededRandom(seed + 19.3) * 360 * dispersion
            )
        }
    }
    return placed
}

/** One element of a figure in its 24-unit box, with the paint it inherits. */
internal class FigureShape(
    val path: Path,
    val fill: String,
    val stroke: String,
    val strokeWidth: Float,
    val cap: Paint.Cap,
    val join: Paint.Join,
    val opacity: Float,
)

private val PAINT_ATTRS = listOf("fill", "fill-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin")
/** Elements that hold drawings for others to use: nothing inside them shows by itself. */
private val HIDDEN = setOf("defs", "clipPath", "mask", "symbol", "marker", "pattern", "linearGradient", "radialGradient")

/**
 * The shapes of a figure's markup (a preset, an SVG icon, `<path>` elements or a bare path `d`),
 * or null when it is text, such as an emoji. Markup that cannot be read draws nothing.
 * shortcut: `transform`, `style` and `<use>` inside an icon are ignored; add them when a file needs it.
 */
internal fun figureShapes(raw: String, preset: String): List<FigureShape>? {
    val item = if (raw.length in 1..MAX_FIGURE_CHARS) raw else preset
    val known = PRESETS[item]
    val custom = known == null && (item.contains("<svg") || item.contains("<path") || item.contains("<circle"))
    val markup = known ?: when {
        custom -> item
        item.startsWith("M") || item.startsWith("m") -> return listOfNotNull(pathOrNull(item)?.let { shapeOf(it, tilePaint(false)) })
        else -> return null
    }
    val shapes = mutableListOf<FigureShape>()
    try {
        val xml = android.util.Xml.newPullParser()
        xml.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        val from = markup.indexOf("<svg")
        xml.setInput(java.io.StringReader(if (from >= 0) markup.substring(from) else "<svg>$markup</svg>"))
        val inherited = ArrayDeque(listOf(tilePaint(item in STROKE_ONLY)))
        var fit: Matrix? = null
        var hidden = 0
        var event = xml.next()
        while (event != XmlPullParser.END_DOCUMENT) {
            if (event == XmlPullParser.START_TAG) {
                fun attr(name: String): String? = xml.getAttributeValue(null, name)
                val root = inherited.size == 1
                val paint = inherited.last().toMutableMap()
                // An icon starts from SVG's own stroke width; the tile's is 0.
                if (root && custom) paint["stroke-width"] = "1"
                for (name in PAINT_ATTRS) attr(name)?.let { paint[name] = it.trim() }
                attr("opacity")?.toFloatOrNull()?.let { paint["opacity"] = ((paint["opacity"]?.toFloat() ?: 1f) * it).toString() }
                if (root) fit = figureFit(attr("viewBox"), attr("width"), attr("height"))
                inherited.addLast(paint)
                if (hidden > 0 || xml.name in HIDDEN) hidden++
                if (hidden == 0) elementPath(xml.name, ::attr)?.let { shapes += shapeOf(it, paint) }
            } else if (event == XmlPullParser.END_TAG) {
                inherited.removeLast()
                if (hidden > 0) hidden--
            }
            event = xml.next()
        }
        fit?.let { m ->
            val k = FloatArray(9).also(m::getValues)[Matrix.MSCALE_X]
            return shapes.map { FigureShape(it.path.apply { transform(m) }, it.fill, it.stroke, it.strokeWidth * k, it.cap, it.join, it.opacity) }
        }
        return shapes
    } catch (_: Exception) {
        return emptyList()
    }
}

/** What the tile's group says around a figure. */
private fun tilePaint(strokeOnly: Boolean): Map<String, String> = mapOf(
    "fill" to if (strokeOnly) "none" else "currentColor",
    "stroke" to if (strokeOnly) "currentColor" else "none",
    "stroke-width" to if (strokeOnly) "1.5" else "0",
    "stroke-linecap" to "round",
    "stroke-linejoin" to "round",
)

private fun shapeOf(path: Path, paint: Map<String, String>) = FigureShape(
    path = path.apply { fillType = if (paint["fill-rule"] == "evenodd") Path.FillType.EVEN_ODD else Path.FillType.WINDING },
    fill = paint.getValue("fill"),
    stroke = paint.getValue("stroke"),
    strokeWidth = length(paint["stroke-width"]) ?: 0f,
    cap = when (paint["stroke-linecap"]) {
        "round" -> Paint.Cap.ROUND
        "square" -> Paint.Cap.SQUARE
        else -> Paint.Cap.BUTT
    },
    join = when (paint["stroke-linejoin"]) {
        "round" -> Paint.Join.ROUND
        "bevel" -> Paint.Join.BEVEL
        else -> Paint.Join.MITER
    },
    opacity = (paint["opacity"]?.toFloat() ?: 1f).coerceIn(0f, 1f),
)

private fun length(raw: String?): Float? = raw?.trim()?.removeSuffix("px")?.toFloatOrNull()?.takeIf { it.isFinite() }

private fun pathOrNull(d: String): Path? = try {
    parsedCopy(d).asAndroidPath()
} catch (_: Exception) {
    null
}

private fun elementPath(name: String, attr: (String) -> String?): Path? {
    fun num(key: String) = length(attr(key)) ?: 0f
    return when (name) {
        "path" -> attr("d")?.let(::pathOrNull)
        "circle" -> Path().apply { addCircle(num("cx"), num("cy"), num("r"), Path.Direction.CW) }
        "ellipse" -> Path().apply {
            addOval(RectF(num("cx") - num("rx"), num("cy") - num("ry"), num("cx") + num("rx"), num("cy") + num("ry")), Path.Direction.CW)
        }
        "rect" -> Path().apply {
            val rx = length(attr("rx")) ?: num("ry")
            val ry = length(attr("ry")) ?: num("rx")
            addRoundRect(RectF(num("x"), num("y"), num("x") + num("width"), num("y") + num("height")), rx, ry, Path.Direction.CW)
        }
        "line" -> Path().apply {
            moveTo(num("x1"), num("y1"))
            lineTo(num("x2"), num("y2"))
        }
        "polyline", "polygon" -> Path().apply {
            val at = attr("points").orEmpty().trim().split(Regex("[\\s,]+")).mapNotNull { it.toFloatOrNull() }
            for (i in 0 until at.size / 2) if (i == 0) moveTo(at[0], at[1]) else lineTo(at[i * 2], at[i * 2 + 1])
            if (name == "polygon") close()
        }
        else -> null
    }
}

/** Fits an icon's own box into the 24-unit one, centred; null when it is already that box. */
private fun figureFit(viewBox: String?, width: String?, height: String?): Matrix? {
    val view = viewBox?.trim()?.split(Regex("[\\s,]+"))?.map { it.toFloatOrNull() ?: return null } ?: listOf(0f, 0f, length(width) ?: return null, length(height) ?: return null)
    if (view.size != 4 || view.any { !it.isFinite() }) return null
    val (x, y, w, h) = view
    if (w <= 0f || h <= 0f || view == listOf(0f, 0f, 24f, 24f)) return null
    val k = 24f / max(w, h)
    return Matrix().apply {
        setScale(k, k)
        postTranslate((24f - w * k) / 2 - x * k, (24f - h * k) / 2 - y * k)
    }
}

/** The tile of a pattern drawn from its figures, [pixels] square. The background is painted under it. */
internal fun patternFiguresBitmap(pattern: OimPatternFill, palette: Map<String, String>, spread: Int, pixels: Int): Bitmap {
    val bitmap = Bitmap.createBitmap(pixels, pixels, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val k = (pixels / (PATTERN_TILE * spread)).toFloat()
    canvas.scale(k, k)
    val first = resolveOimColorString(pattern.colors.firstOrNull(), palette, Color.Black)
    val shapes = HashMap<String, List<FigureShape>?>()
    val inks = HashMap<String, Color>()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    for (f in patternLayout(pattern, spread)) {
        val ink = inks.getOrPut(f.color) { resolveOimColorString(f.color, palette, first) }
        val drawing = shapes.getOrPut(f.item) { figureShapes(f.item, pattern.preset) }
        canvas.save()
        canvas.translate(f.x.toFloat(), f.y.toFloat())
        canvas.scale(f.scale.toFloat(), f.scale.toFloat())
        canvas.rotate(f.rotation.toFloat())
        canvas.translate(-12f, -12f)
        if (drawing == null) {
            paint.style = Paint.Style.FILL
            paint.color = ink.toArgb()
            paint.textAlign = Paint.Align.CENTER
            paint.textSize = if (f.item.length > 4) 8f else if (f.item.length > 2) 11f else 16f
            canvas.drawText(f.item, 12f, 12f - (paint.ascent() + paint.descent()) / 2, paint)
        }
        for (shape in drawing.orEmpty()) {
            fun use(raw: String): Boolean {
                val color = if (raw.equals("currentColor", ignoreCase = true)) ink else resolveOimColorString(raw, palette, ink)
                paint.color = color.copy(alpha = color.alpha * shape.opacity).toArgb()
                return paint.alpha > 0
            }
            if (use(shape.fill)) {
                paint.style = Paint.Style.FILL
                canvas.drawPath(shape.path, paint)
            }
            if (shape.strokeWidth > 0f && use(shape.stroke)) {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = shape.strokeWidth
                paint.strokeCap = shape.cap
                paint.strokeJoin = shape.join
                canvas.drawPath(shape.path, paint)
            }
        }
        canvas.restore()
    }
    return bitmap
}
