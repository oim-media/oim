/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Color as AndroidColor
import android.graphics.Matrix as AndroidMatrix
import android.graphics.Paint as AndroidPaint
import android.graphics.Path as AndroidPath
import android.graphics.Shader
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.Canvas as ComposeCanvas
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import media.oim.sdk.model.OimGradientFill
import media.oim.sdk.model.OimPatternFill
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

private fun normalizeHexMatch(raw: String?): String? {
    val s = raw?.trim()?.lowercase() ?: return null
    if (!s.startsWith("#")) return s
    return when (s.length) {
        4 -> "#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}"
        5 -> "#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}${s[4]}${s[4]}"
        else -> s
    }
}

private fun resolveTilePathColor(
    rawColor: String?,
    pattern: OimPatternFill,
    bgColor: Color,
    fgColor: Color,
    secondaryColor: Color,
    palette: Map<String, String>
): Color? {
    if (rawColor.isNullOrBlank()) return null
    val trimmed = rawColor.trim()
    if (trimmed.equals("none", ignoreCase = true) || trimmed.equals("transparent", ignoreCase = true)) {
        return null
    }
    val norm = normalizeHexMatch(trimmed)
    if (norm != null) {
        if (norm == normalizeHexMatch(pattern.rawBg)) return bgColor
        pattern.rawColors.forEachIndexed { idx, rawPal ->
            if (norm == normalizeHexMatch(rawPal)) {
                return when (idx) {
                    0 -> fgColor
                    1 -> secondaryColor
                    else -> resolveOimColorString(pattern.colors.getOrNull(idx), palette, secondaryColor)
                }
            }
        }
    }
    return resolveOimColorString(trimmed, palette, fgColor)
}

private fun renderPatternTileBitmap(
    pattern: OimPatternFill,
    vbX: Float,
    vbY: Float,
    vbW: Float,
    vbH: Float,
    bmpW: Int,
    bmpH: Int,
    bgColor: Color,
    fgColor: Color,
    secondaryColor: Color,
    palette: Map<String, String>
): Bitmap {
    val bmp = Bitmap.createBitmap(bmpW, bmpH, Bitmap.Config.ARGB_8888)
    val canvas = AndroidCanvas(bmp)
    val scaleX = bmpW.toFloat() / vbW
    val scaleY = bmpH.toFloat() / vbH
    val fillPaint = AndroidPaint(AndroidPaint.ANTI_ALIAS_FLAG).apply {
        style = AndroidPaint.Style.FILL
    }
    val strokePaint = AndroidPaint(AndroidPaint.ANTI_ALIAS_FLAG).apply {
        style = AndroidPaint.Style.STROKE
    }
    val matrix = AndroidMatrix()
    val matrixValues = FloatArray(9)

    for (item in pattern.tilePaths) {
        val parsedPath = try {
            parsedCopy(item.d).asAndroidPath()
        } catch (_: Exception) {
            null
        } ?: continue

        matrix.reset()
        val tr = item.transform
        if (tr != null && tr.size == 6) {
            matrix.setValues(
                floatArrayOf(
                    tr[0], tr[2], tr[4],
                    tr[1], tr[3], tr[5],
                    0f, 0f, 1f
                )
            )
        }
        matrix.postTranslate(-vbX, -vbY)
        matrix.postScale(scaleX, scaleY)
        parsedPath.transform(matrix)
        parsedPath.fillType = if (item.fillRule.equals("evenodd", ignoreCase = true)) {
            AndroidPath.FillType.EVEN_ODD
        } else {
            AndroidPath.FillType.WINDING
        }

        val itemAlpha = item.opacity.coerceIn(0f, 1f)
        val hasStroke = !item.stroke.isNullOrBlank() &&
            !item.stroke.equals("none", ignoreCase = true) &&
            !item.stroke.equals("transparent", ignoreCase = true)
        val fillResolved = if (item.fill == null && !hasStroke) {
            fgColor
        } else {
            resolveTilePathColor(item.fill, pattern, bgColor, fgColor, secondaryColor, palette)
        }

        if (fillResolved != null && fillResolved.alpha > 0f && itemAlpha > 0f) {
            fillPaint.color = fillResolved.copy(alpha = (fillResolved.alpha * itemAlpha).coerceIn(0f, 1f)).toArgb()
            canvas.drawPath(parsedPath, fillPaint)
        }

        if (hasStroke && itemAlpha > 0f) {
            val strokeResolved = resolveTilePathColor(item.stroke, pattern, bgColor, fgColor, secondaryColor, palette)
            if (strokeResolved != null && strokeResolved.alpha > 0f) {
                matrix.getValues(matrixValues)
                val det = matrixValues[0] * matrixValues[4] - matrixValues[1] * matrixValues[3]
                val strokeScale = sqrt(abs(det)).coerceAtLeast(0.01f)
                strokePaint.color = strokeResolved.copy(alpha = (strokeResolved.alpha * itemAlpha).coerceIn(0f, 1f)).toArgb()
                strokePaint.strokeWidth = ((item.strokeWidth ?: 1f) * strokeScale).coerceAtLeast(0.75f)
                strokePaint.strokeCap = when (item.cap?.lowercase()) {
                    "round" -> AndroidPaint.Cap.ROUND
                    "square" -> AndroidPaint.Cap.SQUARE
                    else -> AndroidPaint.Cap.BUTT
                }
                strokePaint.strokeJoin = when (item.join?.lowercase()) {
                    "round" -> AndroidPaint.Join.ROUND
                    "bevel" -> AndroidPaint.Join.BEVEL
                    else -> AndroidPaint.Join.MITER
                }
                canvas.drawPath(parsedPath, strokePaint)
            }
        }
    }
    return bmp
}

internal fun resolveOimColorString(
    raw: String?,
    palette: Map<String, String>,
    fallback: Color
): Color {
    if (raw.isNullOrBlank()) return fallback
    val trimmed = raw.trim()
    if (trimmed.equals("transparent", ignoreCase = true) || trimmed.equals("none", ignoreCase = true)) {
        return Color.Transparent
    }
    if (trimmed.startsWith("var(")) {
        val inner = trimmed.removePrefix("var(").removeSuffix(")")
        val commaIdx = inner.indexOf(',')
        val varName = (if (commaIdx >= 0) inner.substring(0, commaIdx) else inner).trim().removePrefix("--")
        val roleHit = palette[varName] ?: palette[varName.removePrefix("oim-color-")]
        if (roleHit != null) return resolveOimColorString(roleHit, palette, fallback)
        if (commaIdx >= 0) return resolveOimColorString(inner.substring(commaIdx + 1).trim(), palette, fallback)
        return fallback
    }
    if (trimmed.startsWith("rgb", ignoreCase = true)) {
        val nums = trimmed.substringAfter('(').substringBefore(')').split(',').map { it.trim().toFloatOrNull() }
        if (nums.size >= 3 && nums[0] != null && nums[1] != null && nums[2] != null) {
            val r = nums[0]!!.toInt().coerceIn(0, 255)
            val g = nums[1]!!.toInt().coerceIn(0, 255)
            val b = nums[2]!!.toInt().coerceIn(0, 255)
            val a = ((nums.getOrNull(3) ?: 1f) * 255f).roundToInt().coerceIn(0, 255)
            return Color(r, g, b, a)
        }
    }
    return try {
        Color(AndroidColor.parseColor(trimmed))
    } catch (_: Exception) {
        fallback
    }
}

/** The gradient as a brush sized to whatever it paints: a box, or the glyphs of a text. */
internal fun oimGradientBrush(gradient: OimGradientFill, palette: Map<String, String>): Brush? {
    val stops = gradient.stops.mapIndexed { idx, stop ->
        val pos = stop.position ?: if (gradient.stops.size > 1) idx.toFloat() / (gradient.stops.size - 1) else 0f
        val c = resolveOimColorString(stop.color, palette, Color.Transparent)
        pos.coerceIn(0f, 1f) to c
    }
    if (stops.isEmpty()) return null
    val colorStops = if (stops.size == 1) arrayOf(0f to stops[0].second, 1f to stops[0].second) else stops.toTypedArray()
    return object : ShaderBrush() {
        override fun createShader(size: Size): Shader {
            val brush = if (gradient.type == "radial") {
                // CSS's default radial is an ellipse reaching the corners: radii w/√2 and h/√2.
                val w = size.width.coerceAtLeast(1f)
                val h = size.height.coerceAtLeast(1f)
                val shader = (Brush.radialGradient(
                    colorStops = colorStops,
                    center = Offset(w / 2f, h / 2f),
                    radius = w * 0.70710677f
                ) as ShaderBrush).createShader(size)
                shader.setLocalMatrix(AndroidMatrix().apply { setScale(1f, h / w, w / 2f, h / 2f) })
                return shader
            } else {
                val rad = Math.toRadians((gradient.angleDeg - 90f).toDouble())
                val dx = cos(rad).toFloat()
                val dy = sin(rad).toFloat()
                val halfLen = (kotlin.math.abs(size.width * dx) + kotlin.math.abs(size.height * dy)) / 2f
                val cx = size.width / 2f
                val cy = size.height / 2f
                Brush.linearGradient(
                    colorStops = colorStops,
                    start = Offset(cx - dx * halfLen, cy - dy * halfLen),
                    end = Offset(cx + dx * halfLen, cy + dy * halfLen)
                )
            }
            return (brush as ShaderBrush).createShader(size)
        }
    }
}

@Composable
internal fun OimGradientBox(
    gradient: OimGradientFill,
    palette: Map<String, String>,
    modifier: Modifier = Modifier
) {
    val brush = oimGradientBrush(gradient, palette) ?: return
    Canvas(modifier = modifier) { drawRect(brush = brush) }
}

@Composable
internal fun OimPatternCanvas(
    pattern: OimPatternFill,
    palette: Map<String, String>,
    canvasWidthPx: Float,
    naturalWidth: Int,
    modifier: Modifier = Modifier
) {
    val bgColor = resolveOimColorString(pattern.bg, palette, Color.Transparent)
    val spread = remember(pattern) { patternSpread(pattern) }
    val motionDir = pattern.motionDirection.orEmpty()
    val oscillates = motionDir == "zoom-in" || motionDir == "zoom-out" || motionDir == "pulse"
    val animProgress = if (pattern.motionPeriodSec > 0f && motionDir.isNotBlank()) {
        val periodMs = (pattern.motionPeriodSec * 1000f).toInt().coerceIn(300, 30000)
        val transition = rememberInfiniteTransition(label = "oim_pattern_${pattern.preset}")
        val value by transition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                // A period goes there and back; a lap crosses the whole tile, so a wider one takes longer (patternLap).
                animation = tween(durationMillis = if (oscillates) periodMs / 2 else periodMs * spread, easing = LinearEasing),
                repeatMode = if (oscillates) RepeatMode.Reverse else RepeatMode.Restart
            ),
            label = "pattern_phase"
        )
        value
    } else {
        0f
    }

    val scaleFactor = (canvasWidthPx / naturalWidth.coerceAtLeast(1).toFloat()).coerceAtLeast(0.1f)
    val alphaMod = if (motionDir == "pulse") 1f - 0.35f * animProgress else 1f
    val zoomMod = when (motionDir) {
        "zoom-in" -> 1f + 0.15f * animProgress
        "zoom-out" -> 1.15f - 0.15f * animProgress
        else -> 1f
    }

    val drawn = pattern.tilePaths.isNotEmpty()
    val vb = pattern.tileViewBox?.takeIf { drawn && it.size == 4 }
    val side = (PATTERN_TILE * spread).toFloat()
    val tileW = (vb?.get(2) ?: side).coerceAtLeast(1f) * pattern.scale * scaleFactor
    val tileH = (vb?.get(3) ?: side).coerceAtLeast(1f) * pattern.scale * scaleFactor
    val maxPx = if (spread > 1) 2048 else 1024
    val bmpW = tileW.roundToInt().coerceIn(16, maxPx)
    val bmpH = tileH.roundToInt().coerceIn(16, maxPx)
    val tileShader = remember(pattern, palette, bmpW, bmpH) {
        val bitmap = if (drawn) {
            val fgColor = resolveOimColorString(pattern.colors.firstOrNull(), palette, Color(0x66FFFFFF))
            renderPatternTileBitmap(
                pattern = pattern,
                vbX = vb?.get(0) ?: 0f,
                vbY = vb?.get(1) ?: 0f,
                vbW = (vb?.get(2) ?: side).coerceAtLeast(1f),
                vbH = (vb?.get(3) ?: side).coerceAtLeast(1f),
                bmpW = bmpW,
                bmpH = bmpH,
                bgColor = bgColor,
                fgColor = fgColor,
                secondaryColor = resolveOimColorString(pattern.colors.getOrNull(1), palette, fgColor.copy(alpha = 0.5f)),
                palette = palette
            )
        } else {
            patternFiguresBitmap(pattern, palette, spread, bmpW)
        }
        BitmapShader(bitmap, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
    }
    val shaderPaint = remember { AndroidPaint(AndroidPaint.ANTI_ALIAS_FLAG or AndroidPaint.FILTER_BITMAP_FLAG) }
    val shaderMatrix = remember { AndroidMatrix() }

    Box(modifier = modifier.then(if (bgColor.alpha > 0f) Modifier.background(bgColor) else Modifier)) {
        Canvas(modifier = Modifier.matchParentSize()) {
            clipRect {
                // The bitmap is whole pixels, and smaller than a very large tile: it is drawn at the tile's own size.
                val w = tileW * zoomMod
                val h = tileH * zoomMod
                shaderMatrix.setScale(w / bmpW, h / bmpH)
                shaderMatrix.postTranslate(
                    when (motionDir) {
                        "right" -> animProgress * w
                        "left" -> -animProgress * w
                        else -> 0f
                    },
                    when (motionDir) {
                        "down" -> animProgress * h
                        "up" -> -animProgress * h
                        else -> 0f
                    }
                )
                tileShader.setLocalMatrix(shaderMatrix)
                shaderPaint.shader = tileShader
                shaderPaint.alpha = (alphaMod * 255f).roundToInt().coerceIn(0, 255)
                drawContext.canvas.nativeCanvas.drawRect(0f, 0f, size.width, size.height, shaderPaint)
            }
        }
    }
}

/**
 * The gradient in [shape], blurred like CSS `filter: blur(sigmaPx)` and left to spill past the box.
 * Software blur (Modifier.blur needs API 31 and is lost when a view is drawn to a bitmap), at a reduced
 * resolution: a blur this wide hides it, and the kernel stays within blurBitmapGaussian's 64px cap.
 * Cached until the size changes, so a looping scale on the layer does not recompute it.
 */
internal fun Modifier.blurredGradient(
    gradient: OimGradientFill,
    palette: Map<String, String>,
    shape: Shape,
    sigmaPx: Float
): Modifier = drawWithCache {
    // Sized to the layer: drawn as is, a ShaderBrush would size itself to the smaller bitmap.
    val brush = (oimGradientBrush(gradient, palette) as? ShaderBrush)?.let { ShaderBrush(it.createShader(size)) }
    val pad = kotlin.math.ceil(sigmaPx * 3f).toInt()
    val down = kotlin.math.ceil(sigmaPx / 16f).toInt().coerceAtLeast(1)
    val fullW = size.width.toInt() + pad * 2
    val fullH = size.height.toInt() + pad * 2
    val bmp = Bitmap.createBitmap((fullW / down).coerceAtLeast(1), (fullH / down).coerceAtLeast(1), Bitmap.Config.ARGB_8888)
    if (brush != null) {
        val outline = shape.createOutline(size, layoutDirection, this)
        CanvasDrawScope().draw(this, layoutDirection, ComposeCanvas(bmp.asImageBitmap()), Size(bmp.width.toFloat(), bmp.height.toFloat())) {
            scale(1f / down, pivot = Offset.Zero) {
                translate(pad.toFloat(), pad.toFloat()) { drawOutline(outline, brush) }
            }
        }
    }
    val blurred = blurBitmapGaussian(bmp, sigmaPx / down)
    if (blurred !== bmp) bmp.recycle()
    val image = blurred.asImageBitmap()
    onDrawBehind {
        drawImage(image, dstOffset = IntOffset(-pad, -pad), dstSize = IntSize(fullW, fullH))
    }
}
