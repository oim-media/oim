/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import media.oim.sdk.parser.OIM_GRADIENT_PRESETS
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.FILTER_PRESET_CSS
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class GradientPresetsTest {
    private val specDir = File(checkNotNull(System.getProperty("oim.spec.dir")) { "oim.spec.dir not set" })

    @Test
    fun presetTableMatchesTheSpecCopyOfCore() {
        val spec = JSONObject(File(specDir, "gradient-presets.json").readText())
        assertEquals(spec.toString(), OIM_GRADIENT_PRESETS.toString())
    }

    @Test
    fun filterTableMatchesTheSpecCopyOfCore() {
        val spec = JSONObject(File(specDir, "filter-presets.json").readText())
        val css = spec.keys().asSequence().associateWith { name ->
            val ops = spec.getJSONArray(name)
            (0 until ops.length()).map(ops::getJSONObject).joinToString(" ") {
                "${it.getString("op")}(${it.get("amount")}${if (it.getString("op") == "hue-rotate") "deg" else ""})"
            }
        }
        assertEquals(css, FILTER_PRESET_CSS)
    }

    @Test
    fun presetGradientFillsAShape() {
        val doc = OimBinaryCodec.parseDocumentJson(
            JSONObject(
                """
                {"oim":"2.0.0","canvas":{"width":100,"height":100},"languages":["en"],"layers":[
                  {"id":"s","type":"shape","geometry":{"kind":"rect"},"box":{"x":0,"y":0,"width":10,"height":10},
                   "fills":[{"kind":"gradient","preset":"neon-glow"}]}]}
                """.trimIndent()
            )
        )
        val g = checkNotNull(doc.layers.single().style.gradientFill)
        assertEquals(90f, g.angleDeg, 0.01f)
        assertEquals(listOf("#67E8F9", "#A5F3FC"), g.stops.map { it.color })
    }
}
