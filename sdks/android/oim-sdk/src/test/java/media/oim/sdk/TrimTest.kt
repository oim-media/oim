/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import android.graphics.Path
import android.graphics.PathMeasure
import androidx.compose.ui.graphics.asAndroidPath
import media.oim.sdk.animation.OimKeyframeSampler
import media.oim.sdk.model.OimKeyframe
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.rectOutline
import media.oim.sdk.ui.strokePieces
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
class TrimTest {

    private fun line(x0: Float, x1: Float, y: Float = 0f) = Path().apply { moveTo(x0, y); lineTo(x1, y) }
    private fun length(p: Path) = PathMeasure(p, false).length

    @Test
    fun trimKeepsTheMiddleShareOfTheLength() {
        val pieces = strokePieces(line(0f, 100f), 0.25f, 0.75f, null, 0f)
        assertEquals(1, pieces.size)
        assertEquals(50f, length(pieces[0]), 0.5f)
    }

    @Test
    fun trimRunsOverTheTotalLengthOfEveryContour() {
        val two = line(0f, 100f).apply { addPath(line(0f, 100f, 10f)) }
        val pieces = strokePieces(two, 0f, 0.75f, null, 0f)
        assertEquals(2, pieces.size)
        assertEquals(50f, length(pieces[1]), 0.5f)
    }

    @Test
    fun aZeroLengthDashLeavesAPointEveryGapAsSvgDoes() {
        // dasharray "0 25": zero-length dashes, drawn as dots by a round or square cap and not at all by a butt cap.
        val pieces = strokePieces(line(0f, 100f), 0f, 1f, 0f, 25f)
        assertEquals(4, pieces.size)
        pieces.forEach { assertEquals(0f, length(it), 0.01f) }
        assertEquals(1, strokePieces(line(0f, 100f), 0f, 1f, 0f, 0f).size) // all zero: solid
    }

    @Test
    fun aRoundCapDrawsTheZeroLengthDashesAsDots() {
        fun inkAt(cap: android.graphics.Paint.Cap): Int {
            val bmp = android.graphics.Bitmap.createBitmap(120, 20, android.graphics.Bitmap.Config.ARGB_8888)
            val c = android.graphics.Canvas(bmp)
            val paint = android.graphics.Paint().apply { style = android.graphics.Paint.Style.STROKE; strokeWidth = 8f; strokeCap = cap }
            strokePieces(android.graphics.Path().apply { moveTo(10f, 10f); lineTo(110f, 10f) }, 0f, 1f, 0f, 25f).forEach { c.drawPath(it, paint) }
            return bmp.getPixel(10, 10) ushr 24
        }
        assertEquals(255, inkAt(android.graphics.Paint.Cap.ROUND))
        assertEquals(0, inkAt(android.graphics.Paint.Cap.BUTT))
    }

    @Test
    fun dashesCutTheTrimmedStroke() {
        assertEquals(2, strokePieces(line(0f, 100f), 0f, 1f, 30f, 20f).size)
        assertEquals(1, strokePieces(line(0f, 100f), 0f, 0.4f, 30f, 20f).size)
    }

    @Test
    fun rectOutlineStartsAfterTheTopLeftCornerInsetByHalfTheStroke() {
        val p = rectOutline(500f, 300f, 2f, 8f).asAndroidPath()
        val pos = FloatArray(2)
        PathMeasure(p, false).getPosTan(0f, pos, null)
        assertEquals(10f, pos[0], 0.01f)
        assertEquals(2f, pos[1], 0.01f)
    }

    @Test
    fun parserReadsTrimStrokeStyleAndTrimTracks() {
        val doc = OimBinaryCodec.parseDocumentJson(JSONObject("""
            { "oim": "2.0.0", "canvas": { "width": 1200, "height": 900 }, "languages": ["es"],
              "layers": [{ "id": "r", "type": "shape", "geometry": { "kind": "rect", "trim": { "start": 0.1, "end": 0.6 } },
                "box": { "x": 0, "y": 0, "width": 10, "height": 10 },
                "strokes": [{ "paint": { "kind": "solid", "color": "#ff0000" }, "width": 2, "style": "dashed" }],
                "animations": [{ "on": "load", "duration": 1000, "tracks": [
                  { "property": "trimEnd", "keyframes": [{ "t": 0, "v": 0 }, { "t": 1, "v": 1 }] }] }] }] }
        """.trimIndent()))
        val style = doc.layers.single().style
        assertEquals(0.1f, style.trimStart, 1e-6f)
        assertEquals(0.6f, style.trimEnd, 1e-6f)
        assertEquals("dashed", style.strokeStyle)
        assertEquals(listOf(0.0, 1.0), doc.layers.single().animation.keyframes.map { it.te })
    }

    @Test
    fun samplerGivesATrimOnlyWhileATrackSetsIt() {
        val tracked = listOf(OimKeyframe(t = 0.0, te = 0.0), OimKeyframe(t = 1.0, te = 1.0))
        assertEquals(0.5f, OimKeyframeSampler.sampleKeyframes(tracked, 1.0, 0.5).te!!, 0.05f)
        assertNull(OimKeyframeSampler.sampleKeyframes(listOf(OimKeyframe(t = 0.0, o = 1.0)), 1.0, 0.5).te)
    }
}
