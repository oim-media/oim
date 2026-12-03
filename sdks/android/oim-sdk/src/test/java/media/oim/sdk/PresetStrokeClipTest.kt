/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import media.oim.sdk.ui.presetStrokeClipsToBox
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PresetStrokeClipTest {
    @Test fun roundShapesKeepTheirOutsideStroke() {
        assertFalse(presetStrokeClipsToBox("circle"))
        assertFalse(presetStrokeClipsToBox("Pill"))
    }

    @Test fun svgPresetsStillClipMiterPoints() {
        assertTrue(presetStrokeClipsToBox("star"))
        assertTrue(presetStrokeClipsToBox("arch"))
    }
}
