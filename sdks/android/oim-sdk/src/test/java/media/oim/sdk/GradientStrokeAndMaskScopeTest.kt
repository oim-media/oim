/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import kotlin.math.roundToInt
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.drawGradientStroke
import media.oim.sdk.ui.windowMaskPath
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class GradientStrokeAndMaskScopeTest {

    private fun layer(extra: String) = OimBinaryCodec.parseDocumentJson(JSONObject("""
        { "oim": "2.0.0", "canvas": { "width": 400, "height": 300 }, "languages": ["en"],
          "layers": [{ "id": "a", "type": "shape", "box": { "x": 100, "y": 50, "width": 200, "height": 200 }, $extra }] }
    """.trimIndent())).layers.single()

    private fun gradient(type: String) =
        """{ "kind": "gradient", "gradient": { "type": "$type", "angle": 90, "stops": [{ "color": "#ff0000", "at": 0 }, { "color": "#0000ff", "at": 1 }] } }"""

    @Test
    fun aWindowMaskScopedToItsGroupFramesOnlyItsBox() {
        fun frame(mask: String) =
            windowMaskPath(layer(""""geometry": { "kind": "ellipse" }, "mask": $mask"""), Rect(100f, 50f, 300f, 250f), Size(400f, 300f)).getBounds()
                .let { b -> listOf(b.left, b.top, b.right, b.bottom).map { it.roundToInt() } }
        assertEquals(listOf(100, 50, 300, 250), frame("""{ "scope": "group" }"""))
        assertEquals(listOf(0, 0, 400, 300), frame("{}"))
    }

    @Test
    fun aShapeReadsTheGradientOfItsStroke() {
        fun stroke(paint: String, width: Int = 8) =
            layer(""""geometry": { "kind": "rect" }, "strokes": [{ "paint": $paint, "width": $width }]""").style.strokeGradient
        assertEquals(listOf("#ff0000", "#0000ff"), stroke(gradient("linear"))!!.stops.map { it.color })
        assertNull(stroke("""{ "kind": "color", "value": "#ff0000" }"""))
        assertNull(stroke(gradient("linear"), width = 0))
        assertNull(stroke(gradient("conic")))
    }

    @Test
    fun theGradientSpansTheBoxAndPaintsOnlyTheStroke() {
        val image = ImageBitmap(100, 100)
        val style = layer(""""geometry": { "kind": "rect" }, "strokes": [{ "paint": ${gradient("linear")}, "width": 8 }]""").style
        CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, Canvas(image), Size(100f, 100f)) {
            drawGradientStroke(style.strokeGradient!!, emptyMap(), 8f) {
                drawRect(Color.Black, topLeft = Offset(4f, 4f), size = Size(92f, 92f), style = Stroke(8f))
            }
        }
        val px = image.asAndroidBitmap()
        assertEquals(0, android.graphics.Color.alpha(px.getPixel(50, 50)))
        assertEquals(1f, android.graphics.Color.red(px.getPixel(2, 50)) / 255f, 0.05f)
        assertEquals(1f, android.graphics.Color.blue(px.getPixel(97, 50)) / 255f, 0.05f)
    }
}
