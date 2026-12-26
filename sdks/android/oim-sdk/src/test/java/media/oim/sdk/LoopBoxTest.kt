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

    /**
     * The colours at [points] of the canvas, [ms] after the loop starts (half a lap by default): before the layer,
     * its two halves, after it. [readDown] reads them from top to bottom, for a layer that [transform] turns.
     */
    private fun along(
        direction: String, still: Boolean, transform: String = "", readDown: Boolean = direction.contains("top"),
        ms: Long = 1000, points: List<Int> = listOf(75, 125, 175, 225), mirror: Boolean = false,
        moving: String = """"motion":{"loop":{"speedPxSec":50,"direction":"$direction","mirror":$mirror}}"""
    ): String {
        val vertical = direction.contains("top")
        val json = """{"oim":"2.0.0","canvas":{"width":300,"height":300,"fills":[{"kind":"color","value":"#ffffff"}]},"languages":["es"],
            "layers":[{"id":"a","type":"shape","box":{"x":100,"y":100,"width":100,"height":100$transform},"geometry":{"kind":"rect"},
            "fills":[{"kind":"gradient","gradient":{"type":"linear","angle":${if (vertical) 180 else 90},"stops":[
            {"color":"#ff0000","position":0},{"color":"#ff0000","position":50},{"color":"#0000ff","position":50},{"color":"#0000ff","position":100}]}}],
            $moving}]}"""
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
        compose.mainClock.advanceTimeBy(ms)
        val image = Bitmap.createBitmap(300, 300, Bitmap.Config.ARGB_8888)
        compose.runOnUiThread { compose.activity.findViewById<android.view.View>(android.R.id.content).draw(android.graphics.Canvas(image)) }
        return points.joinToString(" ") { at ->
            val px = if (readDown) image.getPixel(150, at) else image.getPixel(at, 150)
            when (px and 0xffffff) { 0xffffff -> "white"; 0xff0000 -> "red"; 0x0000ff -> "blue"; else -> "#%06x".format(px and 0xffffff) }
        }
    }

    /** Comes in from 100 px to the right in 1 s; then turns 100 px to the left and back, a turn every 2 s. */
    private val comesInAndLoops = """"animations":[
        {"on":"load","repeat":"once","duration":1000,"tracks":[{"property":"x","keyframes":[{"t":0,"v":100},{"t":1,"v":0}]}]},
        {"on":"load","repeat":"forever","duration":2000,"delay":1000,"tracks":[{"property":"x","keyframes":[{"t":0,"v":0},{"t":0.5,"v":-100},{"t":1,"v":0}]}]}]"""
    private fun entrance(ms: Long, still: Boolean = false) = along("", still, ms = ms, points = listOf(25, 75, 125, 175, 225, 275), moving = comesInAndLoops)

    @Test fun aLayerComesInFirst() = assertEquals("white white white red blue white", entrance(ms = 500))

    @Test fun andThenLoops() = assertEquals("red blue white white white white", entrance(ms = 2000))

    @Test fun theLoopDoesNotStopNorTheEntranceComeBack() = assertEquals("red blue white white white white", entrance(ms = 6000))

    @Test fun withoutAnimationsItRestsInItsPlace() = assertEquals("white white red blue white white", entrance(ms = 2000, still = true))

    @Test fun aVerticalLoopStaysInItsBox() = assertEquals("white blue red white", along("bottom_to_top", still = false))

    @Test fun aHorizontalLoopStaysInItsBox() = assertEquals("white blue red white", along("left_to_right", still = false))

    @Test fun aVerticalLoopRestsWithoutAnimations() = assertEquals("white red blue white", along("top_to_bottom", still = true))

    @Test fun aHorizontalLoopRestsWithoutAnimations() = assertEquals("white red blue white", along("right_to_left", still = true))

    // A fifth of a lap forward: the end of the layer has come in at its start.
    private val fifth = listOf(75, 110, 150, 185, 225)

    @Test fun aLoopRunsForward() = assertEquals("white blue red blue white", along("left_to_right", still = false, ms = 400, points = fifth))

    @Test fun aTurnedLoopRunsAndStaysInItsTurnedBox() =
        assertEquals("white blue red blue white", along("left_to_right", still = false, transform = ""","rotation":90""", readDown = true, ms = 400, points = fifth))

    @Test fun aTurnedMirroredLoopShowsItsMirroredCopy() =
        assertEquals("white red red blue white", along("left_to_right", still = false, transform = ""","rotation":90""", readDown = true, ms = 400, points = fifth, mirror = true))

    @Test fun aTurnedLoopDoesNotLeaveItsBoxSideways() =
        assertEquals("white red red red white", along("left_to_right", still = false, transform = ""","rotation":90""", ms = 400, points = fifth))

    @Test fun aFlippedLoopRunsBackward() =
        assertEquals("white blue red blue white", along("left_to_right", still = false, transform = ""","flipX":true""", ms = 400, points = fifth.map { 300 - it }))
}
