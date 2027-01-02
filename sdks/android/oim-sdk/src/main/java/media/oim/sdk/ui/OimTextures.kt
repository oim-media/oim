/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Matrix
import android.graphics.Shader
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.toArgb
import media.oim.sdk.model.OimTextureEffect
import java.lang.ref.WeakReference
import java.util.WeakHashMap
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * One texture preset: tile size, default blend/intensity and a generator of per-pixel coverage (0..1, row-major).
 * Mirrors core effects/catalog.ts. Adding a preset is one entry in [OimTextures.catalog].
 */
class OimTextureDef(
    val tileWidth: Int,
    val tileHeight: Int,
    val defaultBlend: String,
    val defaultIntensity: Float,
    generate: () -> FloatArray
) {
    /** Generated once. It takes long enough to freeze the screen: the parser asks for it, away from the main thread. */
    val coverage: FloatArray by lazy(generate)
}

object OimTextures {
    // shortcut: seeded value noise stands in for feTurbulence (same character, not pixel parity); upgrade only if a vector needs it.
    private fun hash(x: Int, y: Int, seed: Int): Float {
        var h = x * 374761393 + y * 668265263 + seed * 1274126177
        h = (h xor (h ushr 13)) * 1274126177
        h = h xor (h ushr 16)
        return (h and 0xFFFFFF) / 16777215f
    }

    private fun smooth(t: Float) = t * t * (3 - 2 * t)

    /** Value noise on a px x py lattice that wraps at the edges, so the tile repeats without a seam. */
    private fun valueNoise(u: Float, v: Float, px: Int, py: Int, seed: Int): Float {
        val x = u * px
        val y = v * py
        val x0 = floor(x).toInt()
        val y0 = floor(y).toInt()
        val fx = smooth(x - x0)
        val fy = smooth(y - y0)
        // u and v are in 0..1, so only the next cell can fall off the edge.
        fun at(i: Int, j: Int) = hash(if (i >= px) 0 else i, if (j >= py) 0 else j, seed)
        val top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx
        val bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx
        return top + (bot - top) * fy
    }

    /** Fractal noise in 0..1 for one channel; frequencies are per tile pixel, like feTurbulence baseFrequency. */
    private fun fractal(x: Int, y: Int, size: Int, fx: Float, fy: Float, octaves: Int, seed: Int): Float {
        var sum = 0f
        var amp = 1f
        var norm = 0f
        var px = (size * fx).roundToInt().coerceAtLeast(1)
        var py = (size * fy).roundToInt().coerceAtLeast(1)
        for (o in 0 until octaves) {
            sum += amp * valueNoise((x + 0.5f) / size, (y + 0.5f) / size, px, py, seed + o * 7919)
            norm += amp
            amp *= 0.5f
            px *= 2
            py *= 2
        }
        return sum / norm
    }

    /** luminanceToAlpha of fractal-noise RGB: three independent channels. */
    private fun lumNoise(x: Int, y: Int, size: Int, fx: Float, fy: Float, octaves: Int, seed: Int): Float =
        0.2125f * fractal(x, y, size, fx, fy, octaves, seed) +
            0.7154f * fractal(x, y, size, fx, fy, octaves, seed + 101) +
            0.0721f * fractal(x, y, size, fx, fy, octaves, seed + 202)

    /** The film grain of a generated background: colour noise with its own alpha. SVG reads the noise as light. */
    internal val colorNoise: Bitmap by lazy {
        val n = 128
        fun noise(i: Int, ch: Int) = fractal(i % n, i / n, n, 0.8f, 0.8f, 3, 53 + ch * 101)
        fun light(i: Int, ch: Int) = (linearToSrgb(noise(i, ch).toDouble()) * 255).roundToInt()
        val pixels = IntArray(n * n) { i ->
            ((noise(i, 3) * 255).roundToInt() shl 24) or (light(i, 0) shl 16) or (light(i, 1) shl 8) or light(i, 2)
        }
        Bitmap.createBitmap(pixels, n, n, Bitmap.Config.ARGB_8888)
    }

    private fun grain(size: Int, fx: Float, fy: Float, octaves: Int, seed: Int): () -> FloatArray = {
        FloatArray(size * size) { i -> lumNoise(i % size, i / size, size, fx, fy, octaves, seed) }
    }

    /** One pass of the dust/scratches filter: noise whose alpha is stretched by `a' = gain * a - bias`. */
    private class Pass(val alpha: Float, val lum: Float)

    private fun dustPass(x: Int, y: Int, size: Int, fx: Float, fy: Float, octaves: Int, seed: Int, gain: Float, bias: Float): Pass {
        val alpha = (gain * fractal(x, y, size, fx, fy, octaves, seed + 303) - bias).coerceIn(0f, 1f)
        // Most pixels carry no dust: their light is never seen.
        return Pass(alpha, if (alpha > 0f) lumNoise(x, y, size, fx, fy, octaves, seed) else 0f)
    }

    private val dustScratches: () -> FloatArray = {
        val size = 256
        FloatArray(size * size) { i ->
            val x = i % size
            val y = i / size
            val scratches = dustPass(x, y, size, 0.04f, 0.9f, 3, 11, 18f, 15f)
            val dust = dustPass(x, y, size, 0.8f, 0.8f, 2, 29, 25f, 22f)
            // feMerge (dust over scratches), then luminanceToAlpha of the merged colour.
            val a = scratches.alpha + dust.alpha * (1 - scratches.alpha)
            if (a <= 0f) 0f else (scratches.lum * scratches.alpha + dust.lum * dust.alpha * (1 - scratches.alpha)) / a
        }
    }

    /** [cover] gets the pixel centre relative to the tile centre, plus the pixel row. */
    private fun geometric(size: Int, cover: (dx: Float, dy: Float, y: Int) -> Float): () -> FloatArray = {
        FloatArray(size * size) { i ->
            val x = i % size
            val y = i / size
            cover(x + 0.5f - size / 2f, y + 0.5f - size / 2f, y).coerceIn(0f, 1f)
        }
    }

    val catalog: Map<String, OimTextureDef> = mapOf(
        "film-grain-35mm" to OimTextureDef(128, 128, "overlay", 35f, grain(128, 0.75f, 0.75f, 3, 1)),
        "fine-noise" to OimTextureDef(128, 128, "overlay", 25f, grain(128, 0.95f, 0.95f, 2, 2)),
        "dust-scratches" to OimTextureDef(256, 256, "screen", 30f, dustScratches),
        "vintage-paper" to OimTextureDef(256, 256, "multiply", 25f, grain(256, 0.02f, 0.04f, 4, 3)),
        "rough-canvas" to OimTextureDef(128, 128, "overlay", 30f, grain(128, 0.35f, 0.35f, 3, 4)),
        // A dot of radius 2.5 in a 16px cell.
        "halftone-dots" to OimTextureDef(16, 16, "overlay", 25f, geometric(16) { dx, dy, _ -> 3f - hypot(dx, dy) }),
        // One pixel row out of every 8.
        "scanlines" to OimTextureDef(8, 8, "overlay", 20f, geometric(8) { _, _, y -> if (y < 1) 1f else 0f }),
        // Two 1.5px rings, radii 15 and 8, in a 32px cell.
        "concentric-rings" to OimTextureDef(
            32, 32, "soft-light", 25f,
            geometric(32) { dx, dy, _ ->
                val d = hypot(dx, dy)
                maxOf(1.25f - abs(d - 15f), 1.25f - abs(d - 8f))
            }
        )
    )

    /** ARGB pixels of a tile: [color] with alpha = coverage x [opacity] (0..1). Deterministic. */
    fun tilePixels(preset: String, color: Int, opacity: Float): IntArray? {
        val def = catalog[preset] ?: return null
        val a = ((color ushr 24) / 255f) * opacity.coerceIn(0.01f, 1f)
        val rgb = color and 0xFFFFFF
        val cov = def.coverage
        return IntArray(cov.size) { i -> ((cov[i] * a * 255f).roundToInt().coerceIn(0, 255) shl 24) or rgb }
    }

    private data class Key(val preset: String, val color: Int, val intensity: Float)

    private val cache = object : LinkedHashMap<Key, Bitmap>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Key, Bitmap>) = size > 24
    }

    /** One tile per (preset, colour, intensity), generated once. */
    fun tile(preset: String, color: Int, intensity: Float): Bitmap? = synchronized(cache) {
        val key = Key(preset, color, intensity)
        cache[key] ?: run {
            val def = catalog[preset] ?: return null
            val px = tilePixels(preset, color, intensity / 100f) ?: return null
            Bitmap.createBitmap(px, def.tileWidth, def.tileHeight, Bitmap.Config.ARGB_8888).also { cache[key] = it }
        }
    }

    private val pictures = WeakHashMap<String, WeakReference<List<Bitmap>>>()

    /**
     * The picture in [src] and its halvings, the largest first: reduced in one go, a texture of letters or paper
     * comes out jagged. Kept only while some layer paints it, and once for all that share it.
     */
    fun picture(src: String, decode: () -> Bitmap?): List<Bitmap>? = synchronized(pictures) {
        pictures[src]?.get() ?: decode()?.let { whole ->
            generateSequence(whole) { b ->
                if (minOf(b.width, b.height) < 2) null else Bitmap.createScaledBitmap(b, b.width / 2, b.height / 2, true)
            }.toList()
        }?.also { pictures[src] = WeakReference(it) }
    }

    /** The smallest of [sizes] that still covers [width] screen pixels. */
    internal fun sizeFor(sizes: List<Bitmap>, width: Float): Bitmap = sizes.lastOrNull { it.width >= width } ?: sizes.first()

    private fun blendOf(name: String) = when (name) {
        "multiply" -> BlendMode.Multiply
        "overlay" -> BlendMode.Overlay
        "soft-light" -> BlendMode.Softlight
        "screen" -> BlendMode.Screen
        else -> BlendMode.SrcOver
    }

    /**
     * Paints the texture over the layer's own pixels: inside the glyphs for text (the web's background-clip:text),
     * clipped to the layer's alpha for anything else. [tileScale] is canvas-to-screen px; the effect's scale multiplies it.
     * An effect with its own picture paints [picture], once it is decoded, instead of the preset.
     * shortcut: the mask is the whole layer content, so a drop shadow or glow of the same layer is textured too.
     */
    fun Modifier.oimTexture(effect: OimTextureEffect?, color: Color, tileScale: Float, isText: Boolean, picture: List<Bitmap>? = null): Modifier {
        if (effect == null) return this
        return drawWithContent {
            val s = effect.scale * tileScale
            val image = effect.image
            val tile = if (image == null) tile(effect.preset, color.toArgb(), effect.intensity) else picture?.let { sizeFor(it, image.width * s) }
            if (tile == null) {
                drawContent()
                return@drawWithContent
            }
            val shader = BitmapShader(tile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT).apply {
                setLocalMatrix(Matrix().apply {
                    if (image == null) setScale(s, s) else setScale(image.width * s / tile.width, image.height * s / tile.height)
                })
            }
            val texturePaint = Paint().apply {
                this.shader = shader
                blendMode = blendOf(effect.blend)
                // The web's non-text overlay applies the intensity twice (tile alpha and overlay opacity); text applies it once.
                // A picture applies it once in both: its pixels carry none.
                if (!isText || image != null) alpha = (effect.intensity / 100f).coerceIn(0f, 1f)
            }
            val maskPaint = Paint().apply { blendMode = BlendMode.DstIn }
            // Half a box of margin on each side: a blurred layer spills past its box, and the layer must not cut it.
            val bounds = Rect(-size.width / 2f, -size.height / 2f, size.width * 1.5f, size.height * 1.5f)
            drawIntoCanvas { canvas ->
                canvas.saveLayer(bounds, Paint())
                drawContent()
                canvas.drawRect(bounds, texturePaint)
                // Keep the blended result only where the layer has pixels.
                canvas.saveLayer(bounds, maskPaint)
                drawContent()
                canvas.restore()
                canvas.restore()
            }
        }
    }
}
