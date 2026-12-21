/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import media.oim.sdk.parser.pathGradient
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class PathGradientTest {
    @Test
    fun readsALinearGradientWithSvgDefaults() {
        val g = pathGradient(JSONObject("""{"type":"linear","x2":1,"y2":1,"stops":[{"offset":0,"color":"#f59e0b"},{"offset":1,"color":"#db2777"}]}"""))!!
        assertEquals(true, g.linear)
        assertEquals(mapOf("x1" to 0f, "y1" to 0f, "x2" to 1f, "y2" to 1f), g.geo)
        assertEquals(listOf(0f to "#f59e0b", 1f to "#db2777"), g.stops)
    }

    @Test
    fun noStopsIsNoGradient() = assertNull(pathGradient(JSONObject("""{"type":"linear","stops":[]}""")))

    @Test
    fun oneStopIsPaddedAndOffsetsAreSortedAndClamped() {
        assertEquals(listOf(0.5f to "#f00", 1f to "#f00"), pathGradient(JSONObject("""{"stops":[{"offset":0.5,"color":"#f00"}]}"""))!!.stops)
        assertEquals(listOf(0f to "#00f", 1f to "#f00"), pathGradient(JSONObject("""{"stops":[{"offset":3,"color":"#f00"},{"offset":-1,"color":"#00f"}]}"""))!!.stops)
    }
}
