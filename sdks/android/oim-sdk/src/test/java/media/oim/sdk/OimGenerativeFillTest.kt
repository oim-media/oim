/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import android.graphics.Color
import android.graphics.RectF
import media.oim.sdk.model.OimGenerativeFill
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.OimMulberry32
import media.oim.sdk.ui.blurBitmapGaussian
import media.oim.sdk.ui.buildLayerStackPaths
import media.oim.sdk.ui.buildGenerativeLayers
import media.oim.sdk.ui.generativeGrain
import media.oim.sdk.ui.interpolateOklabHex
import media.oim.sdk.ui.renderGenerativeBitmap
import media.oim.sdk.ui.resolveGenerativeColor
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.GraphicsMode
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class OimGenerativeFillTest {

    @Test
    fun mulberry32_isDeterministicAndWithinUnitInterval() {
        val a = OimMulberry32(7)
        val b = OimMulberry32(7)
        val seqA = List(10) { a.next() }
        val seqB = List(10) { b.next() }
        assertEquals(seqA, seqB)
        assertTrue(seqA.all { it >= 0.0 && it < 1.0 })
    }

    @Test
    fun oklabRamp_resolvesStopsDeterministically() {
        assertEquals("#f59e0b", resolveGenerativeColor("palette", listOf("#f59e0b", "#7c3aed"), "forward", 0, 5))
        assertEquals("#7c3aed", resolveGenerativeColor("palette", listOf("#f59e0b", "#7c3aed"), "forward", 4, 5))
        val mid = interpolateOklabHex("#f59e0b", "#7c3aed", 0.5)
        assertTrue(mid.startsWith("#") && mid.length == 7)
    }

    @Test
    fun buildLayerStackPaths_generatesConfiguredWaveLayers() {
        val fill = OimGenerativeFill(
            generatorId = "stacked-waves",
            seed = 7,
            params = mapOf("amplitude" to 0.5, "frequency" to 4, "layers" to 5),
            colorMode = "palette",
            colorStops = listOf("#f59e0b", "#7c3aed"),
            colorDirection = "forward",
            backgroundColorHex = "#0f172a",
            backgroundVisible = true
        )
        val paths = buildLayerStackPaths(fill, 600f, 400f)
        assertEquals(5, paths.size)
        assertEquals("#f59e0b", paths.first().colorHex)
        assertEquals("#7c3aed", paths.last().colorHex)
    }

    @Test
    fun parseDocumentJson_parsesGenerativeFillIntoLayerStyle() {
        val docJson = JSONObject(
            """
            {
              "oim": "2.0.0-draft.1",
              "canvas": { "width": 800, "height": 600 },
              "languages": ["es"],
              "layers": [
                {
                  "id": "waves",
                  "type": "shape",
                  "box": { "x": 100, "y": 100, "width": 600, "height": 400 },
                  "geometry": { "kind": "rect" },
                  "fills": [
                    {
                      "kind": "generative",
                      "generative": {
                        "generatorId": "stacked-waves",
                        "seed": 7,
                        "params": { "amplitude": 0.5, "frequency": 4, "layers": 5 },
                        "colors": {
                          "mode": "palette",
                          "direction": "forward",
                          "stops": ["#f59e0b", "#7c3aed"],
                          "background": "#0f172a",
                          "backgroundVisible": true
                        }
                      }
                    }
                  ]
                }
              ]
            }
            """.trimIndent()
        )
        val doc = OimBinaryCodec.parseDocumentJson(docJson)
        val gen = doc.layers.first().style.generativeFill
        assertNotNull(gen)
        assertEquals("stacked-waves", gen!!.generatorId)
        assertEquals(7, gen.seed)
        assertEquals("#0f172a", gen.backgroundColorHex)
        assertEquals(listOf("#f59e0b", "#7c3aed"), gen.colorStops)
    }

    // Expected values come from @oim-media/core renderGenerativeSVG(malla-suave, seed 7, 100x150).
    @Test
    fun mallaSuave_matchesCoreMeshAndRadial() {
        val fill = OimGenerativeFill(generatorId = "malla-suave", seed = 7, colorStops = listOf("#ff0000", "#0000ff"))
        val layers = buildGenerativeLayers(fill, 100f, 150f)!!
        assertEquals(2, layers.size)
        val mesh = layers[0]
        assertEquals(108, mesh.marks.size)
        val t1 = mesh.marks[1]
        assertEquals("#fd0b0f", t1.colorHex)
        assertEquals(12.597539609608551f, t1.points[2], 1e-3f)
        assertEquals(13.016318813121568f, t1.points[3], 1e-3f)
        assertEquals("#0000ff", mesh.marks.last().colorHex)
        val radial = layers[1]
        assertEquals("soft-light", radial.blend)
        assertEquals(0.7f, radial.opacity, 1e-6f)
        assertEquals(16, radial.marks.size)
        assertEquals("#0000ff", radial.marks[0].colorHex)
        assertEquals(143.171117141379f, radial.marks[0].points[0], 1e-3f)
        assertEquals(53.46842678737489f, radial.marks.last().points[0], 1e-3f)
        assertEquals("#f02935", radial.marks.last().colorHex)
        assertEquals(0.85f, radial.marks[0].alpha, 1e-6f)
    }

    /** packages/spec/generative-cases.json is what the web draws (core generative/cases.test.ts). */
    @Test
    fun everyGenerator_drawsWhatTheWebDraws() {
        val shared = JSONObject(File(checkNotNull(System.getProperty("oim.spec.dir")), "generative-cases.json").readText())
        val cases = shared.getJSONArray("cases")
        for (n in 0 until cases.length()) {
            val case = cases.getJSONObject(n)
            val config = case.getJSONObject("config")
            val colors = config.getJSONObject("colors")
            val params = config.getJSONObject("params")
            val fill = OimGenerativeFill(
                generatorId = config.getString("generatorId"),
                seed = config.getInt("seed"),
                params = params.keys().asSequence().associateWith { params.get(it) },
                colorMode = colors.getString("mode"),
                colorStops = List(colors.getJSONArray("stops").length()) { colors.getJSONArray("stops").getString(it) },
                colorDirection = colors.getString("direction")
            )
            val name = "case $n ${fill.generatorId}"
            val layers = buildGenerativeLayers(fill, shared.getInt("width").toFloat(), shared.getInt("height").toFloat())!!
            val wanted = case.getJSONArray("layers")
            assertEquals(name, wanted.length(), layers.size)
            assertEquals(name, case.optDouble("grain", 0.0).toFloat(), generativeGrain(fill), 1e-6f)
            layers.forEachIndexed { l, got ->
                val want = wanted.getJSONObject(l)
                assertEquals(name, want.optString("blend"), got.blend.orEmpty())
                assertEquals(name, want.optDouble("opacity", 1.0).toFloat(), got.opacity, 1e-6f)
                assertEquals(name, want.optDouble("blur", 0.0).toFloat(), got.blur, 0.051f)
                assertEquals(name, want.getInt("count"), got.marks.size)
                val marks = want.getJSONArray("marks")
                for (i in 0 until marks.length()) {
                    val m = marks.getJSONObject(i)
                    val g = got.marks[if (i < 5) i else got.marks.size - marks.length() + i]
                    val at = "$name layer $l mark $i"
                    val box = RectF().also { g.toPath().computeBounds(it, true) }
                    listOf(box.left, box.top, box.right, box.bottom).forEachIndexed { k, v ->
                        assertEquals("$at box $k", m.getJSONArray("box").getDouble(k), v.toDouble(), 0.11)
                    }
                    assertEquals(at, m.optDouble("alpha", 1.0), g.alpha.toDouble(), 1e-6)
                    assertEquals(at, m.optString("stroke"), g.strokeHex.orEmpty())
                    assertEquals(at, m.optDouble("strokeWidth", 0.0), g.strokeWidth.toDouble(), 1e-6)
                    val want2 = m.optJSONObject("fill")
                    assertEquals(at, if (want2 == null && !m.isNull("fill")) m.getString("fill") else null, g.colorHex)
                    assertEquals(at, want2 == null, g.gradient == null)
                    if (want2 != null) checkGradient(at, want2, g.gradient!!)
                }
            }
        }
    }

    private fun checkGradient(at: String, want: JSONObject, got: media.oim.sdk.ui.GenerativeGradient) {
        fun JSONArray.numbers() = List(length()) { getDouble(it) }
        assertEquals(at, want.getString("kind") == "radial", got.radial)
        want.getJSONArray("axis").numbers().zip(got.axis).forEach { (a, b) -> assertEquals(at, a, b * 100, 1e-6) }
        val stops = want.getJSONArray("stops")
        assertEquals(at, stops.length(), got.stops.size)
        got.stops.forEachIndexed { k, s ->
            assertEquals("$at stop $k", stops.getJSONArray(k).getDouble(0), s.offset * 100, 0.051)
            assertEquals("$at stop $k", stops.getJSONArray(k).getString(1), s.colorHex)
            assertEquals("$at stop $k", stops.getJSONArray(k).getDouble(2), s.alpha.toDouble(), 1e-6)
        }
    }

    private fun render(id: String, params: Map<String, Any>, stops: List<String>): android.graphics.Bitmap {
        val fill = OimGenerativeFill(generatorId = id, seed = 7, params = params, colorMode = "palette", colorStops = stops, backgroundColorHex = "#ffffff")
        return renderGenerativeBitmap(fill, buildGenerativeLayers(fill, 200f, 200f)!!, 200f, 200f, emptyMap(), 200, 200)
    }

    /** Half red and half green light is #bcbc00; mixed as sRGB values it is the darker #808000. */
    @Test
    fun anSvgBlur_mixesLight() {
        val halves = android.graphics.Bitmap.createBitmap(
            IntArray(80 * 80) { if (it % 80 < 40) Color.RED else Color.GREEN }, 80, 80, android.graphics.Bitmap.Config.ARGB_8888
        )
        assertEquals(188, Color.red(blurBitmapGaussian(halves, 5f, light = true).getPixel(40, 40)), 12)
        assertEquals(128, Color.red(blurBitmapGaussian(halves, 5f).getPixel(40, 40)), 12)
    }

    private fun assertEquals(want: Int, got: Int, within: Int) = assertTrue("$got is not near $want", kotlin.math.abs(want - got) <= within)

    /** The blurred layer is overdrawn, so it reaches the frame at its full strength. */
    @Test
    fun aBlurredField_reachesTheFrame() {
        val bitmap = render("field-rings", mapOf("blur" to 80), listOf("#000000", "#101010"))
        for ((x, y) in listOf(0 to 0, 199 to 0, 0 to 199, 199 to 199)) assertTrue("$x,$y", Color.red(bitmap.getPixel(x, y)) < 60)
    }

    /** SVG mixes a clear black and a white half way into a grey at half strength: 191 over white. */
    @Test
    fun aStopThatFades_bringsItsColourIn() {
        val bitmap = render("prism-bars", mapOf("spread" to 1), listOf("#000000") + List(5) { "#ffffff" })
        assertEquals(191, (0 until 200).minOf { Color.red(bitmap.getPixel(8, it)) }, 4)
    }

    @Test
    fun aHostileFile_neitherThrowsNorAsksForMillionsOfCells() {
        fun fill(id: String, vararg params: Pair<String, Any>) =
            OimGenerativeFill(generatorId = id, seed = 7, params = mapOf(*params), colorMode = "palette", colorStops = listOf("#000000"))
        for (id in listOf("low-poly-grid", "hollowed-boxes")) {
            assertEquals(8 * 400 * 2, buildGenerativeLayers(fill(id), 1f, 100_000f)!!.single().marks.size)
        }
        assertEquals(12, buildGenerativeLayers(fill("prism-bars", "count" to "NaN"), 100f, 100f)!!.single().marks.size)
        for (n in listOf("NaN", "1e999", Double.POSITIVE_INFINITY)) {
            assertEquals(5, buildLayerStackPaths(fill("stacked-waves", "layers" to n), 100f, 100f).size)
        }
    }

    @Test
    fun filmGrain_isLaidOverTheGeneratorThatAsksForIt() {
        val bitmap = render("polvo", emptyMap(), listOf("#808080", "#808080"))
        assertTrue((0 until 200).map { bitmap.getPixel(it, 100) }.toSet().size > 20)
    }
}
