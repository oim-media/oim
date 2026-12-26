/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer

import android.graphics.Bitmap
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import media.oim.viewer.ui.StageColors
import media.oim.viewer.ui.contrast
import media.oim.viewer.ui.edgeColor
import media.oim.viewer.ui.fitSize
import media.oim.viewer.ui.languageLabel
import media.oim.viewer.ui.opensSideways
import media.oim.viewer.ui.paletteLabel
import media.oim.viewer.ui.paletteSwatch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class StageTest {
    @Test fun theControlsReadOnEveryStage() {
        val steps = listOf(0f, 0.2f, 0.4f, 0.5f, 0.6f, 0.8f, 1f)
        for (r in steps) for (g in steps) for (b in steps) {
            val colors = StageColors(Color(r, g, b))
            assertTrue("ink on $r $g $b", contrast(colors.ink, colors.stage) >= 4.5)
            assertTrue("ink on the panel of $r $g $b", contrast(colors.ink, colors.panel) >= 4.5)
        }
    }

    @Test fun theStageTakesTheColourOfTheEdgeNotOfTheMiddle() {
        val picture = Bitmap.createBitmap(200, 100, Bitmap.Config.ARGB_8888)
        picture.eraseColor(android.graphics.Color.RED)
        for (x in 4 until 196) for (y in 4 until 96) picture.setPixel(x, y, android.graphics.Color.BLUE)
        assertEquals(Color.Red.toArgb(), edgeColor(picture)!!.toArgb())
        // Two thirds night, one third snow: the night, not the grey between them.
        for (x in 0 until 200) for (y in 0 until 100) picture.setPixel(x, y, if (y < 80) 0xFF0B1026.toInt() else android.graphics.Color.WHITE)
        assertEquals(0xFF0B1026.toInt(), edgeColor(picture)!!.toArgb())
        assertNull(edgeColor(Bitmap.createBitmap(10, 10, Bitmap.Config.ARGB_8888)))
    }

    @Test fun aWorkFitsWhole() {
        assertEquals(400f to 500f, fitSize(0.8f, 400f, 900f))
        assertEquals(800f to 400f, fitSize(2f, 900f, 400f))
    }

    @Test fun onlyWideWorksTurnAndOnlyOnPhones() {
        assertTrue(opensSideways(16f / 9, 411))
        assertFalse(opensSideways(16f / 9, 800))
        assertFalse(opensSideways(1f, 411))
        assertFalse(opensSideways(null, 411))
    }

    @Test fun namesAreForReading() {
        assertEquals("Cristal noche", paletteLabel("cristal-noche"))
        assertEquals("Español", languageLabel("es"))
        assertEquals("日本語", languageLabel("ja"))
        assertEquals(listOf("#1", "#2", "#3"), paletteSwatch(mapOf("accent" to "#3", "outline" to "#9", "primary" to "#2", "surface" to "#1")))
        assertEquals(listOf("#9"), paletteSwatch(mapOf("outline" to "#9")))
    }
}
