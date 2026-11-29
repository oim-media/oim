/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.graphics.takeOrElse
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// The SDK draws with Compose foundation only, like the web player draws with the platform: no design
// library is imposed on the app that embeds it, and the host's theme never leaks into a work's text.

/** Text without Material: what is not given stays unset, so the work's own style decides. */
@Composable
internal fun Text(
    text: AnnotatedString,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    fontSize: TextUnit = TextUnit.Unspecified,
    fontStyle: FontStyle? = null,
    fontWeight: FontWeight? = null,
    fontFamily: FontFamily? = null,
    letterSpacing: TextUnit = TextUnit.Unspecified,
    textAlign: TextAlign? = null,
    lineHeight: TextUnit = TextUnit.Unspecified,
    overflow: TextOverflow = TextOverflow.Clip,
    softWrap: Boolean = true,
    maxLines: Int = Int.MAX_VALUE,
    onTextLayout: (TextLayoutResult) -> Unit = {},
    style: TextStyle = TextStyle.Default,
) {
    val merged = style.merge(
        color = color.takeOrElse { style.color.takeOrElse { Color.Black } },
        fontSize = fontSize,
        fontWeight = fontWeight,
        textAlign = textAlign ?: style.textAlign,
        lineHeight = lineHeight,
        fontFamily = fontFamily,
        fontStyle = fontStyle,
        letterSpacing = letterSpacing,
    )
    // A brush paints the glyphs; a colour would override it.
    val finalStyle = if (style.brush != null && !color.isSpecified) merged.copy(brush = style.brush) else merged
    BasicText(text, modifier, finalStyle, onTextLayout, overflow, softWrap, maxLines)
}

@Composable
internal fun Text(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    fontSize: TextUnit = TextUnit.Unspecified,
    fontStyle: FontStyle? = null,
    fontWeight: FontWeight? = null,
    fontFamily: FontFamily? = null,
    letterSpacing: TextUnit = TextUnit.Unspecified,
    textAlign: TextAlign? = null,
    lineHeight: TextUnit = TextUnit.Unspecified,
    overflow: TextOverflow = TextOverflow.Clip,
    softWrap: Boolean = true,
    maxLines: Int = Int.MAX_VALUE,
    onTextLayout: (TextLayoutResult) -> Unit = {},
    style: TextStyle = TextStyle.Default,
) = Text(
    AnnotatedString(text), modifier, color, fontSize, fontStyle, fontWeight, fontFamily, letterSpacing,
    textAlign, lineHeight, overflow, softWrap, maxLines, onTextLayout, style,
)

/** A tinted vector at 24 dp unless the modifier sizes it. */
@Composable
internal fun Icon(imageVector: ImageVector, contentDescription: String?, modifier: Modifier = Modifier, tint: Color = Color.Black) {
    Image(
        imageVector = imageVector,
        contentDescription = contentDescription,
        modifier = Modifier.size(24.dp).then(modifier),
        colorFilter = if (tint.isSpecified) ColorFilter.tint(tint) else null,
    )
}

/** A shaped, filled and bordered box: what the SDK used Material's Surface for. */
@Composable
internal fun Surface(
    modifier: Modifier = Modifier,
    shape: Shape = RectangleShape,
    color: Color = Color.Transparent,
    border: BorderStroke? = null,
    @Suppress("UNUSED_PARAMETER") tonalElevation: Dp = 0.dp,
    content: @Composable () -> Unit,
) {
    val bordered = if (border != null) Modifier.border(border, shape) else Modifier
    Box(modifier.clip(shape).background(color, shape).then(bordered), propagateMinConstraints = true) { content() }
}

/** A 48 dp touch target, centred content. */
@Composable
internal fun IconButton(onClick: () -> Unit, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(modifier.size(48.dp).clickable(role = Role.Button, onClick = onClick), contentAlignment = Alignment.Center) { content() }
}

/** The few type sizes the SDK's own labels use (Material's baseline scale, without Material). */
internal object OimType {
    val titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 24.sp, fontWeight = FontWeight.Medium)
    val titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium)
    val bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 16.sp)
    val labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium)
}

/** The frame line around a work, neutral on light and dark hosts. */
internal val OimFrameOutline = Color(0xFF79747E)

/** The three icons the SDK draws (Material Symbols paths, Apache-2.0). */
internal object OimIcons {
    private fun icon(name: String, d: androidx.compose.ui.graphics.vector.PathBuilder.() -> Unit) =
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).path(fill = SolidColor(Color.Black), pathBuilder = d).build()

    val Close: ImageVector by lazy {
        icon("Close") {
            moveTo(19f, 6.41f); lineTo(17.59f, 5f); lineTo(12f, 10.59f); lineTo(6.41f, 5f); lineTo(5f, 6.41f)
            lineTo(10.59f, 12f); lineTo(5f, 17.59f); lineTo(6.41f, 19f); lineTo(12f, 13.41f); lineTo(17.59f, 19f)
            lineTo(19f, 17.59f); lineTo(13.41f, 12f); close()
        }
    }

    val TouchApp: ImageVector by lazy {
        icon("TouchApp") {
            moveTo(9f, 11.24f); verticalLineTo(7.5f); curveTo(9f, 6.12f, 10.12f, 5f, 11.5f, 5f); reflectiveCurveTo(14f, 6.12f, 14f, 7.5f)
            verticalLineToRelative(3.74f); curveToRelative(1.21f, -0.81f, 2f, -2.18f, 2f, -3.74f)
            curveTo(16f, 5.01f, 13.99f, 3f, 11.5f, 3f); reflectiveCurveTo(7f, 5.01f, 7f, 7.5f); curveToRelative(0f, 1.56f, 0.79f, 2.93f, 2f, 3.74f); close()
            moveTo(18.84f, 15.87f); lineToRelative(-4.54f, -2.26f); curveToRelative(-0.17f, -0.07f, -0.35f, -0.11f, -0.54f, -0.11f)
            horizontalLineTo(13f); verticalLineToRelative(-6f); curveToRelative(0f, -0.83f, -0.67f, -1.5f, -1.5f, -1.5f)
            reflectiveCurveTo(10f, 6.67f, 10f, 7.5f); verticalLineToRelative(10.74f); lineToRelative(-3.43f, -0.72f)
            curveToRelative(-0.08f, -0.01f, -0.15f, -0.03f, -0.24f, -0.03f); curveToRelative(-0.31f, 0f, -0.59f, 0.13f, -0.79f, 0.33f)
            lineToRelative(-0.79f, 0.8f); lineToRelative(4.94f, 4.94f); curveToRelative(0.27f, 0.27f, 0.65f, 0.44f, 1.06f, 0.44f)
            horizontalLineToRelative(6.79f); curveToRelative(0.75f, 0f, 1.33f, -0.55f, 1.44f, -1.28f); lineToRelative(0.75f, -5.27f)
            curveToRelative(0.01f, -0.07f, 0.02f, -0.14f, 0.02f, -0.2f); curveToRelative(0f, -0.62f, -0.38f, -1.16f, -0.91f, -1.38f); close()
        }
    }

    val GppBad: ImageVector by lazy {
        icon("GppBad") {
            moveTo(12f, 2f); lineTo(4f, 5f); verticalLineToRelative(6.09f); curveToRelative(0f, 5.05f, 3.41f, 9.76f, 8f, 10.91f)
            curveToRelative(4.59f, -1.15f, 8f, -5.86f, 8f, -10.91f); verticalLineTo(5f); lineTo(12f, 2f); close()
            moveTo(15.5f, 14.09f); lineToRelative(-1.41f, 1.41f); lineTo(12f, 13.42f); lineTo(9.91f, 15.5f); lineTo(8.5f, 14.09f)
            lineTo(10.59f, 12f); lineTo(8.5f, 9.91f); lineTo(9.91f, 8.5f); lineTo(12f, 10.59f); lineToRelative(2.09f, -2.09f)
            lineToRelative(1.41f, 1.41f); lineTo(13.42f, 12f); lineTo(15.5f, 14.09f); close()
        }
    }
}
