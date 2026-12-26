/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.ui

import android.graphics.Bitmap
import android.os.Build
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import java.util.Locale

/** The colours of the viewer around a work: the work's own edge, and an ink that reads on it. */
data class StageColors(val stage: Color) {
    val ink: Color = if (contrast(stage, Color.White) >= contrast(stage, Color.Black)) Color.White else Color.Black
    val isLight: Boolean = ink == Color.Black

    /** The bars and panels: a step from the stage towards the ink, or away from it where the ink would stop reading. */
    val panel: Color = lerp(stage, ink, if (isLight) 0.07f else 0.13f).takeIf { contrast(it, ink) >= 5.5 }
        ?: lerp(stage, if (isLight) Color.White else Color.Black, 0.35f)
}

internal val DefaultStage = Color(0xFF0B0B0E)

internal fun contrast(a: Color, b: Color): Double {
    val (hi, lo) = listOf(a.luminance(), b.luminance()).sortedDescending()
    return (hi + 0.05) / (lo + 0.05)
}

/** Material colours for the menus and panels shown over a work. */
@Composable
fun StageTheme(colors: StageColors, content: @Composable () -> Unit) {
    val soft = colors.ink.copy(alpha = 0.82f)
    MaterialTheme(
        colorScheme = MaterialTheme.colorScheme.copy(
            primary = colors.ink,
            onPrimary = if (colors.isLight) Color.White else Color.Black,
            surface = colors.panel,
            surfaceContainer = colors.panel,
            surfaceContainerLow = colors.panel,
            surfaceContainerHighest = lerp(colors.panel, colors.ink, 0.12f),
            onSurface = colors.ink,
            onSurfaceVariant = soft,
            outline = soft,
            outlineVariant = colors.ink.copy(alpha = 0.18f)
        ),
        content = content
    )
}

/**
 * The colour that fills most of the four edges of [picture]; null when they are transparent. The mean of a night sky
 * and white snow would be a grey that is in neither.
 */
internal fun edgeColor(picture: Bitmap): Color? {
    val bitmap = if (Build.VERSION.SDK_INT >= 26 && picture.config == Bitmap.Config.HARDWARE) {
        picture.copy(Bitmap.Config.ARGB_8888, false) ?: return null
    } else picture
    val right = bitmap.width - 1
    val bottom = bitmap.height - 1
    val groups = HashMap<Int, MutableList<Int>>()
    for (i in 0..EDGE_STEPS) {
        val x = right * i / EDGE_STEPS
        val y = bottom * i / EDGE_STEPS
        for (pixel in intArrayOf(bitmap.getPixel(x, 0), bitmap.getPixel(x, bottom), bitmap.getPixel(0, y), bitmap.getPixel(right, y))) {
            if (pixel ushr 24 < 128) continue
            groups.getOrPut(pixel and 0xC0C0C0) { mutableListOf() } += pixel
        }
    }
    val most = groups.values.maxByOrNull { it.size } ?: return null
    fun mean(shift: Int) = most.sumOf { (it shr shift) and 0xFF } / most.size
    return Color(mean(16), mean(8), mean(0))
}

private const val EDGE_STEPS = 24

/** The largest size with [aspect] inside [width] by [height]. */
internal fun fitSize(aspect: Float, width: Float, height: Float): Pair<Float, Float> =
    if (width / aspect <= height) width to width / aspect else height * aspect to height

/** A wide work opens turned on a phone: it would be a strip across an upright screen. */
internal fun opensSideways(aspect: Float?, smallestWidthDp: Int): Boolean = aspect != null && aspect > 1.2f && smallestWidthDp < 600

/** `cristal-noche` as `Cristal noche`. */
internal fun paletteLabel(name: String): String =
    name.replace('-', ' ').replace('_', ' ').trim().replaceFirstChar { it.titlecase(Locale.ROOT) }

/** A language by its own name: `es` as `Español`. */
internal fun languageLabel(tag: String): String {
    val locale = Locale.forLanguageTag(tag)
    return locale.getDisplayName(locale).ifBlank { tag.uppercase(Locale.ROOT) }.replaceFirstChar { it.titlecase(locale) }
}

/** The colours that tell a palette apart: its background, its main colour and its accent. */
internal fun paletteSwatch(roles: Map<String, String>): List<String> =
    listOf("surface", "primary", "accent").mapNotNull { roles[it] }.ifEmpty { roles.values.take(3) }
