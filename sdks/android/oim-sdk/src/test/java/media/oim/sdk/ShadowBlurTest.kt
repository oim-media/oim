/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import media.oim.sdk.model.OimLayerKind
import media.oim.sdk.ui.cssShadowSigmaPerBlur
import org.junit.Assert.assertEquals
import org.junit.Test

class ShadowBlurTest {
    @Test
    fun onlyTextsMeasureTheirShadowAsTextShadowDoes() {
        val halves = OimLayerKind.entries.filter { cssShadowSigmaPerBlur(it) == 0.5f }
        assertEquals(listOf(OimLayerKind.TEXT, OimLayerKind.ARTISTIC_TEXT), halves)
    }
}
