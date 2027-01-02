/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performMouseInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.unit.dp
import media.oim.sdk.model.OimLoadedAsset
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.OimPlayerView
import media.oim.sdk.ui.OimStatesController
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** The player with `oim:states`, read off its pixels: a 400x300 canvas at 1 px per unit. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h600dp-mdpi")
class PageStatesTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val controller = OimStatesController()
    private val seen = mutableListOf<String>()
    private var asset by mutableStateOf<OimLoadedAsset?>(null)
    private var language by mutableStateOf("es")

    private val real = File(checkNotNull(System.getProperty("oim.spec.dir")), "vectors-2").listFiles { f -> f.name.endsWith(".oim.png") }!!
        .minBy { it.length() }.let { OimBinaryCodec.decodeAndVerify(it.readBytes(), "vector") }

    private fun file(layers: String, states: String) = real.copy(
        sourceLabel = states,
        document = OimBinaryCodec.parseDocumentJson(
            JSONObject(
                """{"oim":"2.0.0","canvas":{"width":400,"height":300,"fills":[{"kind":"color","value":"#ffffff"}]},"languages":["es","en"],
                "layers":[$layers],"extensions":{"oim:states":$states}}"""
            )
        )
    )

    private fun shape(id: String, x: Int, y: Int, w: Int, h: Int, color: String = "#0000ff", more: String = "") =
        """{"id":"$id","type":"shape","box":{"x":$x,"y":$y,"width":$w,"height":$h},"geometry":{"kind":"rect"},"fills":[{"kind":"color","value":"$color"}]$more}"""

    /** `off` and `on`, each a press or a `flip` away; [on] is what the second state sets. */
    private fun toggle(on: String, off: String = "{}", event: String = "press") =
        """{"initial":"off","transition":{"duration":0.4,"easing":"linear"},"list":{
            "off":{"layers":$off,"on":{"$event":"on","flip":"on"}},"on":{"layers":$on,"on":{"$event":"off","flip":"off"}}}}"""

    private fun show(file: OimLoadedAsset, still: Boolean = false, disableActions: Boolean = false) {
        asset = file
        compose.setContent {
            Box(Modifier.size(400.dp, 300.dp)) {
                OimPlayerView(
                    asset = asset!!, language = language, modifier = Modifier.size(400.dp, 300.dp), parallaxEnabled = false, cornerRadius = 0.dp,
                    showFrameBorder = false, disableAnimations = still, disableActions = disableActions, statesController = controller,
                    onState = { seen += it }
                )
            }
        }
        compose.waitForIdle()
    }

    private fun frame(): Bitmap {
        val image = Bitmap.createBitmap(400, 300, Bitmap.Config.ARGB_8888)
        compose.runOnUiThread { compose.activity.findViewById<android.view.View>(android.R.id.content).draw(android.graphics.Canvas(image)) }
        return image
    }

    private fun at(x: Int, y: Int, image: Bitmap = frame()) = "%06x".format(image.getPixel(x, y) and 0xFFFFFF)
    private fun tap(x: Int, y: Int) {
        compose.onRoot().performTouchInput { click(Offset(x.toFloat(), y.toFloat())) }
        compose.waitForIdle()
    }
    private fun fire(event: String) = compose.runOnUiThread { controller.fire(event) }

    /** The first column of [color] in row [y]. */
    private fun left(y: Int, color: String = "0000ff"): Int = frame().let { f -> (0 until 400).firstOrNull { at(it, y, f) == color } ?: -1 }

    private val blue = "0000ff"
    private val white = "ffffff"
    private val knob = shape("knob", 10, 10, 20, 20)

    @Test
    fun aTapGoesToTheNextStateAndASecondOneComesBack() {
        show(file(knob, toggle("""{"knob":{"x":100}}""")))
        assertEquals(10, left(20))
        tap(20, 20)
        assertEquals(110, left(20))
        // The tap follows the layer to where the state put it.
        tap(20, 20)
        assertEquals(110, left(20))
        tap(120, 20)
        assertEquals(10, left(20))
        assertEquals(listOf("on", "off"), seen)
    }

    @Test
    fun theControllerAndALayersFireActionSendNamedEvents() {
        val button = shape("button", 100, 100, 40, 20, "#00ff00", ""","interactions":[{"on":"press","actions":[{"type":"fire","target":"button","value":"flip"}]}]""")
        show(file("$knob,$button", toggle("""{"knob":{"x":100}}""", event = "press@nobody")))
        fire("nope")
        compose.waitForIdle()
        assertEquals(10, left(20))
        fire("flip")
        compose.waitForIdle()
        assertEquals(110, left(20))
        tap(120, 110)
        assertEquals(10, left(20))
    }

    @Test
    fun anEventHalfwayGoesOnFromTheValuesOnScreen() {
        show(file(knob, toggle("""{"knob":{"x":100}}""")))
        compose.mainClock.autoAdvance = false
        fire("flip")
        compose.mainClock.advanceTimeBy(216)
        val half = left(20)
        assertEquals(60f, half.toFloat(), 8f)
        fire("flip")
        compose.mainClock.advanceTimeByFrame()
        assertEquals(half.toFloat(), left(20).toFloat(), 6f)
        compose.mainClock.advanceTimeBy(200)
        assertEquals((10 + half) / 2f, left(20).toFloat(), 6f)
        compose.mainClock.advanceTimeBy(400)
        assertEquals(10, left(20))
    }

    @Test
    fun disableAnimationsJumps() {
        show(file(knob, toggle("""{"knob":{"x":100}}""")), still = true)
        compose.mainClock.autoAdvance = false
        fire("flip")
        compose.mainClock.advanceTimeByFrame()
        assertEquals(110, left(20))
    }

    @Test
    fun disableActionsRunsNoStatesAndNoLayerActions() {
        val button = shape("button", 100, 100, 40, 20, "#00ff00", ""","interactions":[{"on":"press","actions":[{"type":"hide","target":"button"}]}]""")
        show(file("$knob,$button", toggle("""{"knob":{"x":100}}""", off = """{"knob":{"x":30}}""")), disableActions = true)
        assertEquals(10, left(20))
        tap(20, 20)
        tap(120, 110)
        assertEquals(10, left(20))
        assertEquals("00ff00", at(120, 110))
        assertEquals(emptyList<String>(), seen)
    }

    @Test
    fun oneTapRunsTheStatesAndTheLayersOwnActions() {
        val button = shape("knob", 10, 10, 20, 20, more = ""","interactions":[{"on":"press","actions":[{"type":"hide","target":"other"}]}]""")
        show(file("$button,${shape("other", 100, 100, 20, 20, "#00ff00")}", toggle("""{"knob":{"x":100}}""")))
        tap(20, 20)
        assertEquals(110, left(20))
        assertEquals(white, at(110, 110))
        assertEquals(listOf("on"), seen)
    }

    @Test
    fun aTapPassesThroughALayerWithoutInteractions() {
        show(file("${shape("track", 10, 10, 100, 30, "#00ff00")},$knob", toggle("""{"knob":{"x":50}}""", event = "press@track")))
        tap(20, 20)
        assertEquals(listOf("on"), seen)
        assertEquals(60, left(20))
    }

    private fun group(id: String, x: Int, y: Int, w: Int, h: Int, children: String, more: String = "") =
        """{"id":"$id","type":"group","box":{"x":$x,"y":$y,"width":$w,"height":$h},"children":[$children]$more}"""

    @Test
    fun aGroupGrowsAboutItsOwnBoxAndTakesTapsOnlyThere() {
        val pair = "${shape("a", 100, 100, 15, 20)},${shape("b", 135, 100, 15, 20)}"
        show(file(group("g", 100, 100, 50, 20, pair), toggle("""{"g":{"scale":2}}""", event = "press@g")))
        tap(300, 250)
        assertEquals(emptyList<String>(), seen)
        // Between its children, inside its box.
        tap(125, 110)
        assertEquals(listOf("on"), seen)
        // Centre 125,110: from 50x20 to 100x40.
        assertEquals(75, left(110))
        val f = frame()
        assertEquals(blue, at(174, 110, f))
        assertEquals(white, at(176, 110, f))
        assertEquals(blue, at(80, 91, f))
        assertEquals(white, at(125, 110, f))
    }

    @Test
    fun ofTwoNestedLayersThatListenTheInnerOneTakesTheTap() {
        val states = """{"initial":"x","list":{"x":{"on":{"press@g":"outer","press@a":"inner"}},"outer":{"on":{"press@a":"x"}},"inner":{"on":{"press@g":"x"}}}}"""
        show(file(group("g", 100, 100, 50, 20, shape("a", 100, 100, 15, 20)), states))
        tap(105, 110)
        assertEquals(listOf("inner"), seen)
    }

    @Test
    fun aGroupsOpacityReplacesItsOwnAndNotItsChildrens() {
        val half = shape("a", 100, 100, 50, 20, more = ""","opacity":0.5""")
        show(file(group("g", 100, 100, 50, 20, half, ""","opacity":0"""), toggle("""{"g":{"opacity":1}}""")))
        assertEquals(white, at(120, 110))
        fire("flip")
        compose.waitForIdle()
        val got = at(120, 110)
        assertEquals("ff", got.takeLast(2))
        assertEquals(128f, got.take(2).toInt(16).toFloat(), 2f)
    }

    @Test
    fun fillRecoloursAShapeAndATextThroughSrgbAndAGradientStays() {
        show(file(shape("s", 10, 10, 20, 20, "#000000"), toggle("""{"s":{"fill":"#ffffff"}}""")))
        compose.mainClock.autoAdvance = false
        fire("flip")
        // Compose's own colour mix (Oklab) would give 63 at half way.
        while (at(20, 20) == "000000") compose.mainClock.advanceTimeByFrame()
        val from = compose.mainClock.currentTime
        compose.mainClock.advanceTimeBy(184)
        assertEquals((compose.mainClock.currentTime - from + 16) / 400f * 255f, at(20, 20).take(2).toInt(16).toFloat(), 12f)
        compose.mainClock.autoAdvance = true
        compose.waitForIdle()
        assertEquals(white, at(20, 20))
        fire("flip")
        compose.waitForIdle()
        assertEquals("000000", at(20, 20))

        val text = """{"id":"s","type":"text","box":{"x":10,"y":10,"width":300,"height":80},"text":{"content":{"*":"HHHH"},"font":{"family":"Inter","size":60,"weight":800}},"fills":[{"kind":"color","value":"#000000"}]}"""
        compose.runOnUiThread { asset = file(text, toggle("""{"s":{"fill":"#ff0000"}}""", event = "press@s")) }
        compose.waitForIdle()
        fun has(color: String) = frame().let { f -> (10 until 200).any { x -> (10 until 90).any { y -> at(x, y, f) == color } } }
        assertEquals(true, has("000000"))
        fire("flip")
        compose.waitForIdle()
        assertEquals(true, has("ff0000"))
        assertEquals(false, has("000000"))

        val gradient = shape("s", 10, 10, 20, 20).replace("""{"kind":"color","value":"#0000ff"}""", """{"kind":"gradient","preset":"neon-glow"}""")
        compose.runOnUiThread { asset = file(gradient, toggle("""{"s":{"fill":"#ff0000"}}""", event = "press@t")) }
        compose.waitForIdle()
        val before = at(20, 20)
        assertNotEquals(white, before)
        fire("flip")
        compose.waitForIdle()
        assertEquals(before, at(20, 20))
    }

    @Test
    fun visibleHidesAndTakesNoTapAndAnActionsHideWins() {
        val hider = shape("hider", 100, 100, 20, 20, "#00ff00", ""","interactions":[{"on":"press","actions":[{"type":"hide","target":"knob"}]}]""")
        show(file("$knob,$hider", toggle("""{"knob":{"visible":false}}""", off = """{"knob":{"visible":true}}""")))
        assertEquals(blue, at(20, 20))
        fire("flip")
        compose.waitForIdle()
        assertEquals(white, at(20, 20))
        tap(20, 20)
        assertEquals(listOf("on"), seen)
        tap(110, 110)
        fire("flip")
        compose.waitForIdle()
        assertEquals(white, at(20, 20))
        tap(20, 20)
        assertEquals(listOf("on", "off"), seen)
    }

    @Test
    @OptIn(androidx.compose.ui.test.ExperimentalTestApi::class)
    fun hoverAndLeaveAnswerTheMouseNotATouch() {
        show(file(knob, """{"initial":"idle","list":{"idle":{"on":{"hover@knob":"over"}},"over":{"layers":{"knob":{"scale":1.2}},"on":{"leave@knob":"idle"}}}}"""))
        tap(20, 20)
        // A finger that slides off the layer and back enters it, but does not hover.
        compose.onRoot().performTouchInput {
            down(Offset(20f, 20f)); moveTo(Offset(300f, 200f)); moveTo(Offset(20f, 20f)); moveTo(Offset(300f, 200f)); up()
        }
        compose.waitForIdle()
        assertEquals(emptyList<String>(), seen)
        compose.onRoot().performMouseInput { moveTo(Offset(300f, 200f)); moveTo(Offset(20f, 20f)) }
        compose.waitForIdle()
        compose.onRoot().performMouseInput { moveTo(Offset(300f, 200f)) }
        compose.waitForIdle()
        assertEquals(listOf("over", "idle"), seen)
    }

    @Test
    fun anotherFileStartsAtItsOwnFirstStateAndALanguageKeepsIt() {
        show(file(knob, toggle("""{"knob":{"x":100}}""")))
        fire("flip")
        compose.waitForIdle()
        compose.runOnUiThread { language = "en" }
        compose.waitForIdle()
        assertEquals(110, left(20))
        compose.mainClock.autoAdvance = false
        fire("flip")
        compose.mainClock.advanceTimeBy(100)
        compose.runOnUiThread { asset = file(knob, toggle("""{"knob":{"x":5}}""", off = """{"knob":{"x":50}}""")) }
        compose.mainClock.autoAdvance = true
        compose.waitForIdle()
        assertEquals(60, left(20))
        fire("flip")
        compose.waitForIdle()
        assertEquals(15, left(20))
    }

    @Test
    fun aTurnedLayerOrGroupTakesTapsOnItsFigureNotOnItsBox() {
        val turned = """"box":{"x":100,"y":140,"width":200,"height":20,"rotation":90}"""
        val bar = shape("k", 100, 140, 200, 20)
        val box = """"box":{"x":100,"y":140,"width":200,"height":20}"""
        show(file(bar.replace(box, turned), toggle("""{"k":{"x":50}}""", event = "press@k")))
        tap(120, 150)
        assertEquals(emptyList<String>(), seen)
        tap(200, 230)
        assertEquals(listOf("on"), seen)
        tap(250, 70)
        assertEquals(listOf("on", "off"), seen)
        compose.runOnUiThread { asset = file(group("g", 100, 140, 200, 20, bar).replaceFirst(box, turned), toggle("""{"g":{"x":50}}""", event = "press@g")) }
        compose.waitForIdle()
        seen.clear()
        tap(120, 150)
        assertEquals(emptyList<String>(), seen)
        tap(200, 230)
        assertEquals(listOf("on"), seen)
    }

    @OptIn(androidx.compose.ui.test.ExperimentalTestApi::class)
    @Test
    fun crossingAGroupHoversItOnceAndLeavesOnlyOutsideIt() {
        val two = shape("a", 100, 100, 30, 40) + "," + shape("b", 130, 100, 30, 40) + "," + shape("c", 200, 100, 40, 40)
        show(file(group("g", 100, 100, 140, 40, two), """{"initial":"idle","list":{"idle":{"on":{"hover@g":"over"}},"over":{"layers":{"g":{"opacity":0.5}},"on":{"leave@g":"idle"}}}}"""))
        fun move(x: Float) = compose.onRoot().performMouseInput { moveTo(Offset(x, 120f)) }.also { compose.waitForIdle() }
        // Onto a child, the one beside it, the gap in the group's box, and a third child.
        move(20f); move(115f); move(145f); move(180f); move(220f); move(110f)
        assertEquals(listOf("over"), seen)
        move(300f)
        assertEquals(listOf("over", "idle"), seen)
    }

    @OptIn(androidx.compose.ui.test.ExperimentalTestApi::class)
    @Test
    fun crossingBetweenTwoLayersLeavesTheFirstBeforeItHoversTheSecond() {
        val states = """{"initial":"idle","list":{"idle":{"on":{"hover@a":"overA","hover@b":"overB"}},"overA":{"on":{"leave@a":"idle"}},"overB":{"on":{"leave@b":"idle"}}}}"""
        show(file(shape("a", 100, 100, 30, 40) + "," + shape("b", 130, 100, 30, 40), states))
        fun move(x: Float) = compose.onRoot().performMouseInput { moveTo(Offset(x, 120f)) }.also { compose.waitForIdle() }
        move(20f); move(115f); move(145f)
        assertEquals(listOf("overA", "idle", "overB"), seen)
    }

    @OptIn(androidx.compose.ui.test.ExperimentalTestApi::class)
    @Test
    fun aLayerHiddenUnderTheMouseHoversAgainWhenItComesBack() {
        val states = """{"initial":"idle","list":{"idle":{"on":{"hover@knob":"gone"}},"gone":{"layers":{"knob":{"visible":false}},"on":{"back":"idle"}}}}"""
        show(file(knob, states))
        fun move(x: Float) = compose.onRoot().performMouseInput { moveTo(Offset(x, 20f)) }.also { compose.waitForIdle() }
        move(300f); move(20f); move(300f)
        assertEquals(listOf("gone"), seen)
        fire("back")
        compose.waitForIdle()
        move(20f)
        assertEquals(listOf("gone", "idle", "gone"), seen)
    }

    @Test
    fun aPressableGroupOrAShadowedLayerIsOneButton() {
        val four = (0..3).joinToString(",") { shape("s$it", 100 + it * 20, 100, 15, 20, more = ""","a11y":{"alt":{"es":"n$it"}}""") }
        show(file(group("g", 100, 100, 80, 20, four), toggle("""{"g":{"x":50}}""", event = "press@g")))
        fun buttons() = compose.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
        buttons().assertCountEquals(1)
        buttons()[0].assertContentDescriptionEquals("n0 n1 n2 n3")
        buttons()[0].performClick()
        compose.waitForIdle()
        assertEquals(listOf("on"), seen)
        val shadow = """{"kind":"shadow","color":"#000000","x":2,"y":2,"blur":4}"""
        compose.runOnUiThread { asset = file(shape("k", 10, 10, 20, 20, more = ""","effects":[$shadow,$shadow,$shadow]"""), toggle("""{"k":{"x":50}}""", event = "press@k")) }
        compose.waitForIdle()
        buttons().assertCountEquals(1)
    }

    @Test
    fun aGroupForAnotherLanguageShowsNothingAndTakesNoTap() {
        val g = group("g", 100, 100, 50, 20, group("h", 100, 100, 50, 20, shape("a", 100, 100, 15, 20)), ""","languages":["en"]""")
        show(file(g, toggle("""{"g":{"x":50}}""", event = "press@g")))
        assertEquals(white, at(105, 110))
        tap(125, 110)
        assertEquals(emptyList<String>(), seen)
        compose.runOnUiThread { language = "en" }
        compose.waitForIdle()
        assertEquals(blue, at(105, 110))
        tap(125, 110)
        assertEquals(listOf("on"), seen)
    }

    @Test
    fun aHugeGroupOrLayerDoesNotCrashIt() {
        val g = group("g", 0, 0, 1_000_000, 1_000_000, shape("a", 10, 10, 20, 20))
        show(file("${shape("huge", 200, 200, 1_000_000, 1_000_000, "#00ff00")},$g", toggle("""{"g":{"x":50}}""", event = "press@g")))
        assertEquals("00ff00", at(399, 299))
        assertEquals(10, left(20))
        tap(300, 100)
        assertEquals(listOf("on"), seen)
        assertEquals(60, left(20))
    }

    @Test
    fun aBoxNumberThatIsNoneDoesNotCrashIt() {
        val good = shape("a", 10, 10, 20, 20)
        show(file(good, toggle("{}")))
        for (key in listOf("x", "y", "width", "height", "rotation")) for (bad in listOf("\"abc\"", "\"NaN\"", "\"-Infinity\"", "-1000000")) {
            fun broken(layer: String) = JSONObject(layer).apply { getJSONObject("box").put(key, JSONObject("""{"v":$bad}""").get("v")) }.toString()
            val g = broken(group("g", 0, 0, 50, 50, broken(shape("b", 200, 200, 20, 20, "#00ff00"))))
            val next = file("$good,$g", toggle("""{"g":{"x":50}}""", event = "press@g"))
            compose.runOnUiThread { asset = next }
            compose.waitForIdle()
            assertEquals("$key $bad", blue, at(15, 15))
        }
    }

    @Test
    fun aFilesHugeNumbersDoNotCrashIt() {
        val y = "9".repeat(20)
        val far = """{"initial":"off","transition":{"duration":0.4,"easing":"cubic-bezier(0,$y,1,-$y)"},"list":{
            "off":{"on":{"flip":"on"}},"on":{"layers":{"s":{"fill":"#ff0000","x":1e300,"scale":1e300,"opacity":-1e300},"g":{"scale":1e300},"h":{"scale":1e300}},"on":{"flip":"off"}}}}"""
        val nested = group("g", 0, 0, 100, 100, group("h", 0, 0, 100, 100, shape("s", 10, 10, 20, 20)))
        show(file(nested, far))
        compose.mainClock.autoAdvance = false
        // Interrupted again and again: each tween starts where the last one was.
        repeat(12) {
            fire("flip")
            compose.mainClock.advanceTimeBy(100)
            frame()
        }
        compose.mainClock.autoAdvance = true
        compose.waitForIdle()
        assertEquals(blue, at(20, 20))
    }

    /** `save` says what each test puts in it; [after] is what the second state adds. */
    private fun words(text: String, after: String = "") = file(
        """{"id":"label","type":"text","box":{"x":10,"y":10,"width":380,"height":60},"text":{"content":{"es":" ","en":"i"},"size":40},"fills":[{"kind":"color","value":"#000000"}]},
        ${shape("write", 10, 200, 40, 40, more = ""","interactions":[{"on":"press","actions":[{"type":"setText","target":"label","value":"MMM"}]}]""")}""",
        """{"initial":"off","list":{"off":{"on":{"flip":"on"}},"on":{"layers":{"label":{"text":$text}},"on":{"flip":"off"}$after}}}"""
    )

    /** How much of the label's row is not the background. */
    private fun ink(): Int = frame().let { f -> (0 until 400).sumOf { x -> (10 until 70).count { y -> at(x, y, f) != white } } }

    @Test
    fun aStatesWordsShowWhileInItInTheLanguageOnScreen() {
        show(words("""{"es":"M","en":"MMMMMM"}"""))
        assertEquals(0, ink())
        fire("flip")
        compose.waitForIdle()
        val one = ink()
        assertTrue(one > 0)
        compose.runOnUiThread { language = "en" }
        compose.waitForIdle()
        assertTrue("$one ${ink()}", ink() > one * 4)
        compose.runOnUiThread { language = "es" }
        fire("flip")
        compose.waitForIdle()
        assertEquals(0, ink())
    }

    @Test
    fun whatAnActionWritesInAStateShowsOnceItIsLeft() {
        show(words("\"M\""))
        fire("flip")
        compose.waitForIdle()
        val one = ink()
        tap(20, 220)
        assertEquals(one, ink())
        fire("flip")
        compose.waitForIdle()
        assertTrue(ink() > one * 2)
    }

    @Test
    fun aTimedStateLeavesByItselfUnlessAnEventDoesFirst() {
        show(words("\"M\"", ""","after":{"to":"off","seconds":2}"""), still = true)
        compose.mainClock.autoAdvance = false
        fire("flip")
        compose.mainClock.advanceTimeBy(1500)
        assertEquals(listOf("on"), seen)
        compose.mainClock.advanceTimeBy(1000)
        assertEquals(listOf("on", "off"), seen)
        fire("flip")
        compose.mainClock.advanceTimeBy(1500)
        fire("flip")
        fire("flip")
        compose.mainClock.advanceTimeBy(1500)
        assertEquals(listOf("on", "off", "on", "off", "on"), seen)
        // Another file: the wait of the old one says nothing.
        compose.runOnUiThread { asset = file(knob, toggle("{}")) }
        compose.mainClock.advanceTimeBy(4000)
        assertEquals(5, seen.size)
    }

    @Test
    fun aPressableLayerIsAButton() {
        show(file(knob, toggle("""{"knob":{"x":100}}""")))
        val buttons = compose.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
        buttons.assertCountEquals(1)
        buttons[0].performClick()
        compose.waitForIdle()
        assertEquals(listOf("on"), seen)
    }
}
