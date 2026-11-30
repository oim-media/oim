/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import androidx.compose.ui.geometry.Size
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.cutoutPath
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34])
class FeatheredCutoutTest {

    private fun cutout(mask: String) = OimBinaryCodec.parseDocumentJson(JSONObject("""
        { "oim": "2.0.0", "canvas": { "width": 400, "height": 300 }, "languages": ["en"],
          "layers": [{ "id": "c", "type": "shape", "geometry": { "kind": "ellipse" }, "mask": $mask,
                       "box": { "x": 100, "y": 50, "width": 200, "height": 200 } }] }
    """.trimIndent())).layers.single()

    @Test
    fun parserReadsTheFeather() {
        assertEquals(6f, cutout("""{ "mode": "cutout", "feather": 6 }""").style.maskFeather, 0f)
        assertEquals(0f, cutout("""{ "mode": "cutout" }""").style.maskFeather, 0f)
    }

    @Test
    fun paddedOutlineReachesPastTheCanvasByThePad() {
        val bounds = cutoutPath(cutout("""{ "mode": "cutout", "feather": 6 }"""), Size(400f, 300f), 400, 300, pad = 18f).getBounds()
        assertEquals(-18f, bounds.left, 0.01f)
        assertEquals(318f, bounds.bottom, 0.01f)
    }
}
