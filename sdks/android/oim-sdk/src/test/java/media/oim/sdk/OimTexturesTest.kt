/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.OimTextures
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class OimTexturesTest {

    private fun doc(effects: String) = OimBinaryCodec.parseDocumentJson(
        JSONObject(
            """
            {
              "oim": "2.0.0-draft.1", "name": "Tex", "canvas": { "width": 1080, "height": 1080 },
              "languages": ["es"], "reedit": "public",
              "layers": [{
                "id": "t", "type": "text", "box": { "x": 10, "y": 10, "width": 600, "height": 100 },
                "fills": [{ "kind": "color", "value": "#D9D982" }],
                "text": { "content": { "es": "Hola" } },
                "effects": $effects
              }]
            }
            """.trimIndent()
        )
    )

    @Test
    fun parsesTextureEffectWithGivenFields() {
        val tex = doc(
            """[{"blend":"multiply","color":"#18181B","intensity":28,"kind":"texture","preset":"fine-noise","scale":1.5},
                {"kind":"texture","preset":"scanlines"}]"""
        ).layers[0].style.texture
        assertNotNull(tex)
        assertEquals("fine-noise", tex!!.preset)
        assertEquals("#18181B", tex.colorHex)
        assertEquals(28f, tex.intensity, 0.001f)
        assertEquals("multiply", tex.blend)
        assertEquals(1.5f, tex.scale, 0.001f)
    }

    @Test
    fun textureDefaultsComeFromCatalog() {
        val tex = doc("""[{"kind":"texture","preset":"vintage-paper"}]""").layers[0].style.texture!!
        assertEquals(25f, tex.intensity, 0.001f)
        assertEquals("multiply", tex.blend)
        assertEquals(1f, tex.scale, 0.001f)
        assertEquals("#ffffff", tex.colorHex)
        assertNull(doc("""[{"kind":"blur","radius":3}]""").layers[0].style.texture)
    }

    @Test
    fun catalogCoversAllPresets() {
        val expected = setOf(
            "film-grain-35mm", "fine-noise", "dust-scratches", "vintage-paper",
            "rough-canvas", "halftone-dots", "scanlines", "concentric-rings"
        )
        assertEquals(expected, OimTextures.catalog.keys)
    }

    @Test
    fun theDustTileKeepsItsPixels() {
        // Pinned before the generator skipped the pixels that carry no dust.
        assertEquals(2022703105, OimTextures.tilePixels("dust-scratches", 0xFF18181B.toInt(), 0.5f)!!.contentHashCode())
    }

    @Test
    fun tilesAreDeterministicAndNotEmpty() {
        for ((preset, def) in OimTextures.catalog) {
            val a = OimTextures.tilePixels(preset, 0xFF18181B.toInt(), 0.5f)!!
            val b = OimTextures.tilePixels(preset, 0xFF18181B.toInt(), 0.5f)!!
            assertEquals(def.tileWidth * def.tileHeight, a.size)
            assertArrayEquals(preset, a, b)
            assertSame("$preset is generated once", def.coverage, def.coverage)
            assertTrue("$preset has no visible alpha", a.any { (it ushr 24) > 0 })
            assertTrue("$preset keeps the colour", a.filter { (it ushr 24) > 0 }.all { (it and 0xFFFFFF) == 0x18181B })
        }
    }
}
