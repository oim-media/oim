/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.RectF
import media.oim.sdk.model.OimPatternFill
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.figureShapes
import media.oim.sdk.ui.patternFiguresBitmap
import media.oim.sdk.ui.patternLayout
import media.oim.sdk.ui.patternSpread
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class OimPatternTileTest {
    private fun JSONObject.numbers(key: String) = optJSONArray(key)?.let { a -> List(a.length()) { a.getDouble(it) } }.orEmpty()
    private fun JSONObject.texts(key: String) = optJSONArray(key)?.let { a -> List(a.length()) { a.getString(it) } }.orEmpty()

    /** The cases web and Flutter lay out too. Android has no single count or dispersion: 2.x files carry lists. */
    @Test
    fun `lays the tile out as the web does`() {
        val cases = JSONArray(File(checkNotNull(System.getProperty("oim.spec.dir")), "pattern-cases.json").readText())
        var checked = 0
        for (i in 0 until cases.length()) {
            val case = cases.getJSONObject(i)
            val o = case.getJSONObject("options")
            if (o.has("count") || o.has("dispersion")) continue
            val pattern = OimPatternFill(
                preset = o.getString("type"),
                colors = o.texts("colors").ifEmpty { listOf(o.getString("fgColor")) },
                scale = o.optDouble("scale", 1.0).toFloat(),
                svgs = o.texts("svgs"),
                sizes = o.numbers("sizes"),
                counts = o.numbers("counts"),
                dispersions = o.numbers("dispersions"),
                spread = o.optInt("spread", 1),
            )
            val got = patternLayout(pattern)
            val want = case.getJSONArray("figures")
            val name = case.getString("name")
            assertEquals(name, want.length(), got.size)
            for (f in got.indices) {
                val w = want.getJSONObject(f)
                assertEquals("$name $f x", w.getDouble("x"), got[f].x, 0.006)
                assertEquals("$name $f y", w.getDouble("y"), got[f].y, 0.006)
                assertEquals("$name $f scale", w.getDouble("scale"), got[f].scale, 1e-4)
                assertEquals("$name $f rotation", w.getDouble("rotation"), got[f].rotation, 0.006)
                assertEquals("$name $f color", w.getString("color"), got[f].color)
            }
            checked++
        }
        assertTrue("$checked cases", checked >= 4)
    }

    @Test
    fun `a crowded pattern spreads less, and a drawn tile not at all`() {
        assertEquals(4, patternSpread(OimPatternFill("stars", spread = 4)))
        assertEquals(2, patternSpread(OimPatternFill("stars", svgs = listOf("stars", "heart"), counts = listOf(60.0, 60.0), spread = 4)))
        assertEquals(1, patternSpread(OimPatternFill("stars")))
    }

    @Test
    fun `the fields of a file reach the pattern`() {
        val json = JSONObject(
            """{"oim":"2.0.0-draft.1","canvas":{"width":800,"height":600},"languages":["es"],"layers":[{"id":"fx","type":"shape",
            "box":{"x":0,"y":0,"width":800,"height":600},"fills":[{"kind":"pattern","pattern":{"svgs":["stars","🌟"],"sizes":[1,2],
            "counts":[8,4],"dispersions":[1,0.5],"spread":3}}]}]}"""
        )
        val pattern = checkNotNull(OimBinaryCodec.parseDocumentJson(json).layers[0].style.patternFill)
        assertEquals(listOf("stars", "🌟"), pattern.svgs)
        assertEquals(listOf(1.0, 2.0), pattern.sizes)
        assertEquals(listOf(8.0, 4.0), pattern.counts)
        assertEquals(listOf(1.0, 0.5), pattern.dispersions)
        assertEquals(3, pattern.spread)
    }

    @Test
    fun `an icon keeps the paint its root states, in the figure's box`() {
        val icon = """<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="4"><defs><circle r="9"/></defs>
            <line x1="0" y1="0" x2="48" y2="48"/><g stroke="#ff0000"><rect x="12" y="12" width="24" height="24" fill="#00f"/></g></svg>"""
        val shapes = checkNotNull(figureShapes(icon, "clouds"))
        assertEquals(listOf("none", "#00f"), shapes.map { it.fill })
        assertEquals(listOf("currentColor", "#ff0000"), shapes.map { it.stroke })
        assertEquals(listOf(2f, 2f), shapes.map { it.strokeWidth })
        val bounds = RectF().also { shapes[1].path.computeBounds(it, true) }
        assertEquals(RectF(6f, 6f, 18f, 18f), bounds)
        assertEquals("the ring of a bubble", listOf("currentColor", "none"), figureShapes("bubbles", "bubbles")?.map { it.stroke })
        assertNull("text is not markup", figureShapes("🌟", "clouds"))
        assertEquals("broken markup draws nothing", 0, figureShapes("<svg><path d='M0 0", "clouds")?.size)
    }

    private fun Bitmap.count(color: Int): Int {
        val px = IntArray(width * height).also { getPixels(it, 0, width, 0, 0, width, height) }
        return px.count { it == color }
    }

    @Test
    fun `each figure takes its own colour, a palette role included`() {
        val pattern = OimPatternFill(
            preset = "stars",
            colors = listOf("var(--accent, #000000)", "#00ff00"),
            svgs = listOf("stars", """<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><path d="M2 12H22"/></svg>"""),
            counts = listOf(6.0, 6.0),
        )
        for (spread in listOf(1, 3)) {
            val tile = patternFiguresBitmap(pattern, mapOf("accent" to "#ff0000"), spread, 160 * spread)
            assertTrue("stars at $spread", tile.count(Color.RED) > 300 * spread * spread)
            assertTrue("icon at $spread", tile.count(Color.GREEN) > 100 * spread * spread)
            assertEquals("fallback at $spread", 0, tile.count(Color.BLACK))
        }
    }
}
