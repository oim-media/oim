/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import android.graphics.Bitmap
import android.graphics.PathMeasure
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import media.oim.sdk.animation.OimKeyframeSampler
import media.oim.sdk.animation.OimTextAnimator
import media.oim.sdk.model.OimKeyframe
import media.oim.sdk.model.OimLayer
import media.oim.sdk.model.SecurityStatus
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.OimPlayerView
import media.oim.sdk.ui.presetSilhouette
import media.oim.sdk.ui.strokePieces
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** The animations of a 2.0 file, read and drawn as the web player does. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h600dp-mdpi")
class MotionTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private fun document(layers: String) = OimBinaryCodec.parseDocumentJson(JSONObject(
        """{"oim":"2.0.0","canvas":{"width":300,"height":300,"fills":[{"kind":"color","value":"#ffffff"}]},"languages":["es"],"layers":[$layers]}"""
    ))

    /** A red square of 100 at (100, 100). */
    private fun red(more: String = "", x: Int = 100, y: Int = 100, w: Int = 100) =
        """{"id":"a","type":"shape","box":{"x":$x,"y":$y,"width":$w,"height":100},"geometry":{"kind":"rect"},"fills":[{"kind":"color","value":"#ff0000"}]$more}"""

    private fun text(animation: String, content: String = "Hola que tal") =
        """{"id":"t","type":"text","box":{"x":20,"y":20,"width":260,"height":200},"fills":[{"kind":"color","value":"#000000"}],
            "text":{"content":{"es":"$content"},"font":{"size":40}},"animations":[$animation]}"""

    private fun anims(vararg a: String) = ""","animations":[${a.joinToString(",")}]"""

    private fun layer(json: String): OimLayer = document(json).layers.last()

    /** The canvas [ms] after it opens; [andStill], the same one afterwards without animations. */
    private fun shot(layers: String, ms: Long, still: Boolean = false, andStill: ((Bitmap) -> Unit)? = null): Bitmap {
        var off by mutableStateOf(still)
        val signed = OimBinaryCodec.decodeAndVerify(
            File(checkNotNull(System.getProperty("oim.spec.dir")), "vectors-2").listFiles { f -> f.name.endsWith(".oim.png") }!!.minBy { it.length() }.readBytes(), "vector"
        )
        val asset = signed.copy(document = document(layers), verification = signed.verification.copy(status = SecurityStatus.VERIFIED_TRUSTED, isRefused = false))
        compose.mainClock.autoAdvance = false
        compose.setContent {
            Box(Modifier.size(300.dp).background(Color.White)) {
                OimPlayerView(
                    asset = asset, language = "es", modifier = Modifier.size(300.dp, 300.dp), parallaxEnabled = false,
                    cornerRadius = 0.dp, showFrameBorder = false, disableAnimations = off
                )
            }
        }
        compose.mainClock.advanceTimeByFrame()
        compose.mainClock.advanceTimeBy(ms)
        val first = picture()
        if (andStill != null) {
            off = true
            compose.mainClock.advanceTimeBy(100)
            andStill(picture())
        }
        return first
    }

    private fun picture(): Bitmap {
        compose.waitForIdle()
        val image = Bitmap.createBitmap(300, 300, Bitmap.Config.ARGB_8888)
        compose.runOnUiThread { compose.activity.findViewById<android.view.View>(android.R.id.content).draw(android.graphics.Canvas(image)) }
        return image
    }

    private fun Bitmap.at(x: Int, y: Int) = "%06x".format(getPixel(x, y) and 0xffffff)
    private fun Bitmap.ink() = (0 until width).flatMap { x -> (0 until height).filter { y -> getPixel(x, y) and 0xff < 128 }.map { y -> x to y } }

    @Test fun aPresetComesInAsOnTheWeb() {
        val a = layer(red(anims("""{"on":"load","preset":"slide-up","duration":800}"""))).animation
        assertEquals(listOf(OimKeyframe(t = 0.0, o = 0.0, y = 12.0), OimKeyframe(t = 0.8, o = 1.0, y = 0.0)), a.keyframes)
        assertEquals(listOf("once", "ease-out", 800), listOf(a.repeat, a.easingKeyword, a.durationMs))
    }

    @Test fun theLapEasingMayOvershoot() {
        val linear = layer(red(anims("""{"on":"load","duration":1000,"tracks":[{"property":"x","keyframes":[{"t":0,"v":0},{"t":1,"v":100}]}]}"""))).animation
        assertEquals(50f, OimKeyframeSampler.sample(linear, 0.5).x, 0.1f)
        assertEquals(31.5f, OimKeyframeSampler.sample(linear.copy(easingKeyword = "ease-in"), 0.5).x, 1f)
        assertTrue(OimKeyframeSampler.sample(linear.copy(easingKeyword = null, cubicBezier = listOf(0.34, 1.56, 0.64, 1.0)), 0.7).x > 100f)
    }

    @Test fun aCurveThatIsNotFiniteIsNoCurve() {
        fun curve(e: String) = layer(red(anims("""{"on":"load","preset":"fade","duration":500,"easing":[$e]}"""))).animation.cubicBezier
        assertNull(curve("0,\"1e999\",1,1"))
        assertEquals(listOf(0.0, 10.0, 1.0, -10.0), curve("-3,1e300,7,-1e300"))
    }

    @Test fun aStrokeNeverNeedsTooManyDashes() {
        val line = android.graphics.Path().apply { lineTo(1000f, 0f) }
        assertEquals("too short: solid", 1, strokePieces(line, 0f, 1f, 0.001f, 0.001f).size)
        assertEquals("too short dots: solid", 1, strokePieces(line, 0f, 1f, 0f, 0.001f).size)
        assertEquals(100, strokePieces(line, 0f, 1f, 6f, 4f).size)
    }

    @Test fun withoutATargetATextComesInWhole() {
        val whole = layer(text("""{"on":"load","preset":"slide-up","duration":800}"""))
        assertNull(whole.style.textAnimationType)
        assertEquals(2, whole.animation.keyframes.size)
        // `stagger` is in ms and wins; `params.speed` is in seconds.
        val units = layer(text("""{"on":"load","target":"chars","preset":"slide-up","duration":0,"stagger":150,"params":{"speed":0.4}}""")).style
        assertEquals(listOf("slide-up", 0.15), listOf(units.textAnimationType, units.textAnimationSpeed))
        assertEquals(1.2, layer(text("""{"on":"load","target":"chars","preset":"slide-up","duration":0,"params":{"speed":1.2}}""")).style.textAnimationSpeed!!, 0.0)
        val glitch = layer(text("""{"on":"load","target":"chars","preset":"glitch-slice","duration":0,"params":{"intensity":20}}""")).style
        assertEquals(20.0, glitch.textAnimationIntensity!!, 0.0)
        assertFalse(layer(text("""{"on":"load","target":"chars","preset":"typewriter","duration":0,"params":{"cursor":false}}""")).style.typewriterCursor)
    }

    @Test fun anActionKeepsItsOwnAnimation() {
        val turn = """"duration":1000,"tracks":[{"property":"rotation","keyframes":[{"t":0,"v":0},{"t":1,"v":90}]}]}"""
        val a = layer(red(anims("""{"on":"load","preset":"fade","duration":500}""", """{"on":"press",$turn"""))).animation
        assertEquals("load", a.trigger)
        assertTrue(a.onAction!!.press)
    }

    @Test fun enterDoesNotPlayOnLoad() =
        assertEquals("ff0000", shot(red(anims("""{"on":"enter","preset":"fade","duration":1000}""")), 100).at(150, 150))

    @Test fun pulseShrinksAndFadesHalfWay() {
        val half = shot(red(anims("""{"on":"loop","preset":"pulse","duration":0}""")), 1000)
        // 95 % of its size and 80 % of its opacity.
        assertEquals("ffffff", half.at(101, 150))
        assertEquals(51.0, (half.getPixel(150, 150) and 0xff).toDouble(), 3.0)
    }

    @Test fun aNamedLoopRestsWithoutAnimations() =
        assertEquals("ff0000", shot(red(anims("""{"on":"loop","preset":"pulse","duration":0}""")), 1000, still = true).at(101, 150))

    @Test fun anAnimatedOpacityTakesThePlaceOfTheLayers() {
        val loop = anims("""{"on":"loop","duration":1000,"tracks":[{"property":"opacity","keyframes":[{"t":0,"v":1},{"t":1,"v":1}]}]}""")
        assertEquals("ff0000", shot(red(""","opacity":0.5$loop"""), 100).at(150, 150))
    }

    @Test fun aGroupTurnsAroundItsOwnCentre() {
        val turn = anims("""{"on":"loop","duration":4000,"tracks":[{"property":"rotation","keyframes":[{"t":0,"v":0},{"t":1,"v":360}]}]}""")
        val half = shot("""{"id":"g","type":"group","box":{"x":0,"y":0,"width":200,"height":100},"children":[${red(x = 0, y = 0, w = 50)}]$turn}""", 2000)
        // Half a turn: from the left end of the group to its right end.
        assertEquals(listOf("ffffff", "ff0000"), listOf(half.at(25, 50), half.at(175, 50)))
    }

    @Test fun aGroupInsideATurnedGroupKeepsItsCentre() {
        val inner = """{"id":"in","type":"group","box":{"x":0,"y":0,"width":100,"height":100},"children":[${red(x = 0, y = 0)}]}"""
        val groups = layer("""{"id":"g","type":"group","box":{"x":0,"y":0,"width":300,"height":100,"rotation":180},"children":[$inner]}""").groups
        assertEquals(listOf(150.0, 250.0), groups.map { Math.round(it.centerX * 10) / 10.0 })
        assertEquals(listOf(50.0, 50.0), groups.map { Math.round(it.centerY * 10) / 10.0 })
    }

    @Test fun lettersEndWhereTheStillTextIs() {
        val json = text("""{"on":"load","target":"chars","preset":"fade-chars","duration":0,"stagger":50}""", "Hola que tal estamos hoy")
        var still = emptySet<Pair<Int, Int>>()
        // The last letter (1150 to 1500 ms) is almost in: they are still drawn one by one.
        val drawn = shot(json, 1450) { still = it.ink().toSet() }.ink().toSet()
        assertTrue("the text is drawn", drawn.size > 500)
        assertTrue("on more than one line", drawn.maxOf { it.second } - drawn.minOf { it.second } > 60)
        assertTrue("${(drawn - still).size + (still - drawn).size} pixels of ${still.size} differ", (drawn - still).size + (still - drawn).size < still.size / 50)
    }

    @Test fun aLetterMovesOnItsOwn() {
        val start = shot(text("""{"on":"load","target":"chars","preset":"fade-chars","duration":0,"stagger":1000}"""), 900).ink()
        // Only the first letter is in: its ink stays by the left edge.
        assertTrue("some ink", start.isNotEmpty())
        assertTrue("only the first letter", start.maxOf { it.first } < 60)
    }

    @Test fun withoutAnimationsATextIsThere() {
        val ink = shot(text("""{"on":"load","target":"chars","preset":"typewriter","duration":0,"delay":5000}"""), 100, still = true).ink()
        assertTrue(ink.size > 200)
    }

    @Test fun theWaveGoesDownFirst() {
        val lap = 2 * Math.PI / OimTextAnimator.WAVE_ANGULAR_FREQUENCY
        assertEquals(5f, OimTextAnimator.waveOffsetPx(0, 0.25 * lap, 0.05), 0.05f)
        assertEquals(-5f, OimTextAnimator.waveOffsetPx(0, 0.75 * lap, 0.05), 0.05f)
        assertEquals("before its delay it waits", 0f, OimTextAnimator.waveOffsetPx(0, 0.5, 0.05, delay = 1.0), 0f)
    }

    @Test fun theCursorBlinks() = assertEquals(
        listOf(true, false, true, false), listOf(0.1, 0.5, 0.9, 1.3).map(OimTextAnimator::typewriterCursorVisible)
    )

    @Test fun aFiguresStrokeStaysInItsBoxAndStartsOnTheLeft() {
        val path = presetSilhouette("circle", 100f, 60f, inset = 4f)!!
        val b = path.getBounds()
        assertEquals(listOf(4f, 4f, 96f, 56f), listOf(b.left, b.top, b.right, b.bottom).map { Math.round(it * 10) / 10f })
        val at = FloatArray(2)
        val m = PathMeasure(path.asAndroidPath(), false)
        m.getPosTan(0f, at, null)
        assertEquals(4f, at[0], 0.1f)
        m.getPosTan(m.length / 4, at, null)
        assertTrue("clockwise: over the top", at[1] < 10f)
    }
}
