/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import androidx.compose.ui.graphics.Color
import media.oim.sdk.animation.GroupMove
import media.oim.sdk.animation.OimStateMove
import media.oim.sdk.animation.OimStatesEngine
import media.oim.sdk.animation.StateMove
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.cssHexColor
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class OimStatesTest {
    private val cases = JSONObject(File(checkNotNull(System.getProperty("oim.spec.dir")), "states-cases.json").readText())

    private fun doc(states: Any?) = JSONObject().put("extensions", JSONObject().put("oim:states", states))

    @Test
    fun readsTheSharedCases() {
        val read = cases.getJSONArray("read")
        assertTrue(read.length() > 25)
        for (i in 0 until read.length()) {
            val c = read.getJSONObject(i)
            assertEquals(c.getString("name"), c.getBoolean("valid"), OimStatesEngine.read(doc(c.get("states"))) != null)
        }
        assertNull(OimStatesEngine.read(JSONObject()))
    }

    @Test
    fun walksTheSharedCases() {
        val walk = cases.getJSONArray("walk")
        assertTrue(walk.length() > 5)
        for (i in 0 until walk.length()) {
            val c = walk.getJSONObject(i)
            val states = OimStatesEngine.read(doc(c.get("states")))!!
            var current = states.initial
            val steps = c.getJSONArray("steps")
            for (j in 0 until steps.length()) {
                val step = steps.getJSONObject(j)
                val got = OimStatesEngine.resolve(states, current, step.getString("event"), step.opt("layer") as? String)
                val e = step.optJSONObject("expected")
                assertEquals(c.getString("name"), e?.let { OimStateMove(it.getString("to"), it.getDouble("duration"), it.getString("easing")) }, got)
                current = got?.to ?: current
            }
            assertEquals(c.getString("name"), c.getString("final"), current)
        }
    }

    @Test
    fun anEventAtALayerListensThereAndABareOneOnEveryLayerTheStatesMove() {
        fun targets(event: String) = OimStatesEngine.pointerTargets(
            OimStatesEngine.read(
                doc(
                    JSONObject(
                        """{"initial":"x","list":{"x":{"layers":{"a":{"x":1}},"on":{"$event":"y","flip":"y"}},"y":{"layers":{"b":{"x":1}},"on":{"leave@a":"x"}}}}"""
                    )
                )
            )!!
        )
        assertEquals(mapOf("c" to setOf("press"), "a" to setOf("leave")), targets("press@c"))
        assertEquals(mapOf("a" to setOf("press", "leave"), "b" to setOf("press")), targets("press"))
    }

    @Test
    fun cssEasings() {
        assertEquals(0.5f, OimStatesEngine.ease("steps(2, end)", 0.6f), 0f)
        assertEquals(0.5f, OimStatesEngine.ease("steps(2, start)", 0f), 0f)
        assertEquals(0.5f, OimStatesEngine.ease("steps(3, jump-none)", 0.5f), 0f)
        assertEquals(1f, OimStatesEngine.ease("step-start", 0f), 0f)
        assertEquals(0f, OimStatesEngine.ease("step-end", 0.99f), 0f)
        assertEquals(0.5f, OimStatesEngine.ease("cubic-bezier(0,0,1,1)", 0.5f), 0.01f)
        assertTrue(OimStatesEngine.ease("ease-in", 0.5f) < 0.5f)
    }

    private fun assertMove(expected: StateMove, got: StateMove) {
        assertEquals(expected.x, got.x, 1e-3f)
        assertEquals(expected.y, got.y, 1e-3f)
        assertEquals(expected.scale, got.scale, 1e-3f)
        assertEquals(expected.rotation, got.rotation, 1e-3f)
    }

    @Test
    fun aGroupCarriesItsChildren() {
        val still = StateMove()
        fun group(move: StateMove, x: Float = 0f, y: Float = 0f, frame: Float = 0f) = GroupMove(x, y, frame, move)
        assertMove(StateMove(5f, 6f, 2f, 30f), OimStatesEngine.compose(100f, 0f, StateMove(5f, 6f, 2f, 30f), 0f, emptyList()))
        // Clockwise, y down: what was to the right of the centre goes under it.
        assertMove(StateMove(-100f, 100f, 1f, 90f), OimStatesEngine.compose(100f, 0f, still, 0f, listOf(group(StateMove(rotation = 90f)))))
        assertMove(StateMove(100f, 0f, 2f, 0f), OimStatesEngine.compose(100f, 0f, still, 0f, listOf(group(StateMove(scale = 2f)))))
        // The inner group doubles about x=100, then the outer one about 0.
        assertMove(
            StateMove(150f, 0f, 4f, 0f),
            OimStatesEngine.compose(110f, 0f, still, 0f, listOf(group(StateMove(scale = 2f), x = 100f), group(StateMove(x = 20f, scale = 2f))))
        )
        // Inside a group the file already turned, the layer's own x runs along the turned axis.
        assertMove(StateMove(0f, 10f, 1f, 0f), OimStatesEngine.compose(0f, 0f, StateMove(x = 10f), 90f, emptyList()))
    }

    @Test
    fun hexAsCssReadsIt() {
        assertEquals(Color(0x80112233), cssHexColor("#11223380"))
        assertEquals(Color(0xFF112233), cssHexColor("#123"))
        assertEquals(Color.Transparent, cssHexColor("transparent"))
        assertNull(cssHexColor("red"))
    }

    @Test
    fun aFireActionNeedsNoTargetAndAGroupTheStatesNameGetsItsBox() {
        val group = """{"id":"%s","type":"group","box":{"x":10,"y":20,"width":100,"height":40},"opacity":0.5,"children":[
            {"id":"%s","type":"shape","opacity":0.5,"box":{"x":10,"y":20,"width":10,"height":40},"geometry":{"kind":"rect"},
             "interactions":[{"on":"press","actions":[{"type":"fire","value":"flip"}]}]}]}"""
        val d = OimBinaryCodec.parseDocumentJson(
            JSONObject(
                """{"oim":"2.0.0","canvas":{"width":200,"height":100},"languages":["es"],"layers":[${group.format("g", "a")},${group.format("h", "b")}],
                "extensions":{"oim:states":{"initial":"x","list":{"x":{"layers":{"g":{"scale":2}}}}}}}"""
            )
        )
        assertEquals(listOf("g", "a", "b"), d.layers.map { it.id })
        val a = d.layers[1]
        assertEquals("flip", a.states!!.active!!.actions.single().value)
        assertEquals(0.25, a.opacity, 1e-9)
        assertEquals(0.5, a.ownOpacity, 1e-9)
        assertEquals(0.5, a.groups.single().opacity, 1e-9)
    }
}
