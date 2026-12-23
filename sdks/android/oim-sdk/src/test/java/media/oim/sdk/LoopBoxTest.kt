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
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** An endless loop on a 100x100 layer in the middle of a white canvas: its first half red, its second half blue. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h600dp-mdpi")
class LoopBoxTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    /** The colours along the loop, half a lap after it starts: before the layer, its two halves, after it. */
    private fun along(direction: String, still: Boolean): String {
        val vertical = direction.contains("top")
        val json = """{"oim":"2.0.0","canvas":{"width":300,"height":300,"fills":[{"kind":"color","value":"#ffffff"}]},"languages":["es"],
            "layers":[{"id":"a","type":"shape","box":{"x":100,"y":100,"width":100,"height":100},"geometry":{"kind":"rect"},
            "fills":[{"kind":"gradient","gradient":{"type":"linear","angle":${if (vertical) 180 else 90},"stops":[
            {"color":"#ff0000","position":0},{"color":"#ff0000","position":50},{"color":"#0000ff","position":50},{"color":"#0000ff","position":100}]}}],
            "motion":{"loop":{"speedPxSec":50,"direction":"$direction","mirror":false}}}]}"""
        val signed = OimBinaryCodec.decodeAndVerify(
            File(checkNotNull(System.getProperty("oim.spec.dir")), "vectors-2").listFiles { f -> f.name.endsWith(".oim.png") }!!.minBy { it.length() }.readBytes(), "vector"
        )
        val asset = signed.copy(
            document = OimBinaryCodec.parseDocumentJson(JSONObject(json)),
            verification = signed.verification.copy(status = SecurityStatus.VERIFIED_TRUSTED, isRefused = false)
        )
        compose.mainClock.autoAdvance = false
        compose.setContent {
            OimPlayerView(
                asset = asset, language = "es", modifier = Modifier.size(300.dp, 300.dp), parallaxEnabled = false,
                cornerRadius = 0.dp, showFrameBorder = false, disableAnimations = still
            )
        }
        compose.mainClock.advanceTimeByFrame()
        compose.mainClock.advanceTimeBy(1000)
        val image = Bitmap.createBitmap(300, 300, Bitmap.Config.ARGB_8888)
        compose.runOnUiThread { compose.activity.findViewById<android.view.View>(android.R.id.content).draw(android.graphics.Canvas(image)) }
        return listOf(75, 125, 175, 225).joinToString(" ") { at ->
            val px = if (vertical) image.getPixel(150, at) else image.getPixel(at, 150)
            when (px and 0xffffff) { 0xffffff -> "white"; 0xff0000 -> "red"; 0x0000ff -> "blue"; else -> "#%06x".format(px and 0xffffff) }
        }
    }

    @Test fun aVerticalLoopStaysInItsBox() = assertEquals("white blue red white", along("bottom_to_top", still = false))

    @Test fun aHorizontalLoopStaysInItsBox() = assertEquals("white blue red white", along("left_to_right", still = false))

    @Test fun aVerticalLoopRestsWithoutAnimations() = assertEquals("white red blue white", along("top_to_bottom", still = true))

    @Test fun aHorizontalLoopRestsWithoutAnimations() = assertEquals("white red blue white", along("right_to_left", still = true))
}
