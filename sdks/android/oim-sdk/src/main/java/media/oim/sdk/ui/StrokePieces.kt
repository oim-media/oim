/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

import android.graphics.PathMeasure
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.asComposePath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import android.graphics.Path as AndroidPath

internal fun isStyledStroke(start: Float, end: Float, style: String?): Boolean =
    start > 0f || end < 1f || style == "dashed" || style == "dotted"

/**
 * The pieces of [path] a stroke draws: the share [start]..[end] of its total length (SVG `pathLength` 1,
 * as the web trims), cut into [dashed]/[gap] dashes when given. Dashes restart on each contour (Flutter strokePieces).
 */
internal fun strokePieces(path: AndroidPath, start: Float, end: Float, dashed: Float?, gap: Float): List<AndroidPath> {
    val lengths = mutableListOf<Float>()
    PathMeasure(path, false).let { m -> do lengths += m.length while (m.nextContour()) }
    val total = lengths.sum()
    // Dashes so short that the path would need over 10000 are drawn solid (as Flutter): a crafted file must not stall the painter.
    val dash = dashed?.takeIf { (it + gap).isFinite() && it + gap > 0f && total / (it + gap) <= 10000f }
    val from = start.coerceIn(0f, 1f) * total
    val to = end.coerceIn(0f, 1f) * total
    val pieces = mutableListOf<AndroidPath>()
    if (to <= from) return pieces
    val m = PathMeasure(path, false)
    var offset = 0f
    for (len in lengths) {
        fun keep(a: Float, b: Float) {
            val lo = maxOf(a, from - offset)
            val hi = minOf(b, to - offset)
            if (hi > lo) pieces += AndroidPath().also { m.getSegment(lo, hi, it, true) }
        }
        // A zero-length dash, as SVG: a point the cap draws (a dot when round or square, nothing when butt).
        fun point(a: Float) {
            if (a < from - offset || a > to - offset) return
            val pos = FloatArray(2)
            m.getPosTan(a, pos, null)
            pieces += AndroidPath().apply { moveTo(pos[0], pos[1]); lineTo(pos[0], pos[1]) }
        }
        if (dash != null && dash <= 0f && gap > 0f) {
            var d = 0f
            while (d < len) {
                point(d)
                d += gap
            }
        } else if (dash == null || dash <= 0f) {
            keep(0f, len)
        } else {
            var d = 0f
            while (d < len) {
                keep(d, minOf(d + dash, len))
                d += dash + gap
            }
        }
        offset += len
        m.nextContour()
    }
    return pieces
}

/**
 * Strokes [path] trimmed to [start]..[end] and dashed as [style] says: a figure's dashes are the web's
 * 6,4 and 2,3 canvas px ([dashUnit] is one on screen); a rectangle's follow its width, as a CSS border's.
 */
internal fun DrawScope.drawStrokePieces(
    path: Path,
    color: Color,
    width: Float,
    start: Float,
    end: Float,
    style: String?,
    cap: StrokeCap = StrokeCap.Butt,
    join: StrokeJoin = StrokeJoin.Miter,
    dashUnit: Float? = null
) {
    if (!isStyledStroke(start, end, style)) {
        drawPath(path, color, style = Stroke(width, cap = cap, join = join))
        return
    }
    val (dash, gap) = when {
        style == "dashed" -> if (dashUnit != null) 6 * dashUnit to 4 * dashUnit else width * 3 to width * 2
        style == "dotted" -> if (dashUnit != null) 2 * dashUnit to 3 * dashUnit else width to width * 2
        else -> null to 0f
    }
    strokePieces(path.asAndroidPath(), start, end, dash, gap).forEach {
        drawPath(it.asComposePath(), color, style = Stroke(width, cap = cap, join = join))
    }
}

/** A rectangle's outline inset by [inset], rounded by [radius], starting after its top-left corner. */
internal fun rectOutline(w: Float, h: Float, inset: Float, radius: Float): Path = Path().apply {
    val l = inset
    val t = inset
    val r = w - inset
    val b = h - inset
    val rad = radius.coerceIn(0f, minOf(r - l, b - t) / 2f)
    fun corner(cx: Float, cy: Float, from: Float) {
        if (rad > 0f) arcTo(Rect(cx - rad, cy - rad, cx + rad, cy + rad), from, 90f, false)
    }
    moveTo(l + rad, t)
    lineTo(r - rad, t)
    corner(r - rad, t + rad, 270f)
    lineTo(r, b - rad)
    corner(r - rad, b - rad, 0f)
    lineTo(l + rad, b)
    corner(l + rad, b - rad, 90f)
    lineTo(l, t + rad)
    corner(l + rad, t + rad, 180f)
    close()
}
