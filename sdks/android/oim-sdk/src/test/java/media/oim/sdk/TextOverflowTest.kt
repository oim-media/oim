/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import media.oim.sdk.model.SecurityStatus
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.OimPlayerView
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** Three lines of text in a box 40 px high, in the middle of a white canvas of 300 px. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h600dp-mdpi")
class TextOverflowTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    @Test fun `a text taller than its box overflows it above and below by the same`() {
        val json = """{"oim":"2.0.0","canvas":{"width":300,"height":300,"fills":[{"kind":"color","value":"#ffffff"}]},"languages":["es"],
            "layers":[{"id":"a","type":"text","box":{"x":50,"y":130,"width":200,"height":40},"fills":[{"kind":"color","value":"#000000"}],
            "text":{"content":{"es":"H\nH\nH"},"font":{"family":"sans-serif","size":40}}}]}"""
        val signed = OimBinaryCodec.decodeAndVerify(
            File(checkNotNull(System.getProperty("oim.spec.dir")), "vectors-2").listFiles { f -> f.name.endsWith(".oim.png") }!!.minBy { it.length() }.readBytes(), "vector"
        )
        val asset = signed.copy(
            document = OimBinaryCodec.parseDocumentJson(JSONObject(json)),
            verification = signed.verification.copy(status = SecurityStatus.VERIFIED_TRUSTED, isRefused = false)
        )
        compose.setContent {
            OimPlayerView(asset = asset, language = "es", modifier = Modifier.size(300.dp, 300.dp), cornerRadius = 0.dp, showFrameBorder = false, disableAnimations = true)
        }
        compose.waitForIdle()
        val image = Bitmap.createBitmap(300, 300, Bitmap.Config.ARGB_8888)
        compose.runOnUiThread { compose.activity.findViewById<android.view.View>(android.R.id.content).draw(android.graphics.Canvas(image)) }
        val inked = (0 until 300).filter { y -> (0 until 300).any { x -> image.getPixel(x, y) and 0xff < 100 } }
        assertTrue("three lines, from ${inked.first()} to ${inked.last()}", inked.last() - inked.first() > 110)
        assertEquals(150f, (inked.first() + inked.last()) / 2f, 5f)
    }
}
