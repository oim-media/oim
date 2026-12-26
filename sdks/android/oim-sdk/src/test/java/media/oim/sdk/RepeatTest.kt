/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import media.oim.sdk.animation.KeyframeState
import media.oim.sdk.animation.OimKeyframeSampler
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.undoTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RepeatTest {
    private fun anim(a: String) = OimBinaryCodec.parseDocumentJson(org.json.JSONObject(
        """{"oim":"2.0","canvas":{"width":100,"height":100},"layers":[{"id":"a","type":"shape","box":{"x":0,"y":0,"width":10,"height":10},"animations":[$a]}]}"""
    )).layers[0].animation

    private val spin = """"tracks":[{"property":"rotation","keyframes":[{"t":0,"v":0},{"t":0.33,"v":120},{"t":0.66,"v":240},{"t":1,"v":0}]}]"""

    @Test fun repeatFollowsCoreCycle() {
        assertFalse(anim("""{"on":"load","duration":1000,$spin}""").loop)
        assertTrue(anim("""{"on":"load","repeat":"forever","duration":1000,$spin}""").loop)
        assertTrue(anim("""{"on":"loop","duration":1000,$spin}""").loop)
        assertEquals("once", anim("""{"on":"action","duration":1000,$spin}""").repeat)
    }

    private val enter = """{"on":"load","repeat":"once","duration":1000,"tracks":[{"property":"y","keyframes":[{"t":0,"v":40},{"t":1,"v":0}]}]}"""
    private val loop = """{"on":"load","repeat":"forever","duration":2000,"delay":1000,$spin}"""

    @Test fun aLoopBehindAnEntranceKeepsBoth() {
        val both = anim("$enter,$loop")
        assertFalse(both.loop)
        assertEquals(40.0, both.keyframes.first().y!!, 0.0)
        assertTrue(both.then!!.loop)
        assertEquals(listOf(2000, 1000), listOf(both.then!!.durationMs, both.then!!.delayMs))
        // Whichever comes first in the file.
        assertEquals(both, anim("$loop,$enter"))
        // Any other mix keeps one, as before.
        assertNull(anim("$enter,$enter").then)
        assertFalse(anim("$enter,$loop,${loop.replace("load", "press")}").press)
    }

    @Test fun theLoopTakesOverOnlyWhatItStates() {
        val loop = anim("$enter,$loop").then!!
        val under = KeyframeState(x = 5f, y = 7f, r = 9f, s = 2f, o = 0.5f, b = 3f)
        assertEquals("while it waits, nothing", under, OimKeyframeSampler.overlayLoop(under, loop, 0.9))
        // A third of a turn in, and the same place two turns later.
        for (t in listOf(1.66, 5.66)) {
            val on = OimKeyframeSampler.overlayLoop(under, loop, t)
            assertEquals(120f, on.r, 0.1f)
            assertEquals(under.copy(r = on.r), on)
        }
    }

    @Test fun pressWaitsForATapOnTheLayer() {
        val a = anim("""{"on":"press","repeat":"forever","duration":1000,$spin}""")
        assertEquals("action", a.trigger)
        assertTrue(a.press)
    }

    @Test fun foreverRotationKeepsTurning() {
        val r = anim("""{"on":"load","repeat":"forever","duration":1000,$spin}""").keyframes.mapNotNull { it.r }
        assertEquals(listOf(0.0, 120.0, 240.0, 360.0), r)
    }

    @Test fun undoRunsBackToRest() {
        assertEquals(1.0, undoTime(fromSec = 1.0, elapsedSec = 0.0, undoSec = 1.0), 1e-9)
        assertEquals(0.5, undoTime(fromSec = 1.0, elapsedSec = 0.5, undoSec = 1.0), 1e-9)
        assertEquals(0.0, undoTime(fromSec = 1.0, elapsedSec = 2.0, undoSec = 1.0), 1e-9)
    }
}
