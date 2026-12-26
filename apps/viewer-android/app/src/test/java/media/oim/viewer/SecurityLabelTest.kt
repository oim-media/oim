/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer

import media.oim.sdk.model.SecurityStatus
import media.oim.viewer.ui.screens.infoTitle
import org.junit.Assert.assertEquals
import org.junit.Test

class SecurityLabelTest {
    // The shield is read out as the state of the file.
    @Test fun eachSignatureStateHasItsOwnSpokenLabel() {
        val labels = SecurityStatus.entries.associateWith { infoTitle(it) }
        assertEquals(R.string.info_original, labels[SecurityStatus.VERIFIED_TRUSTED])
        assertEquals(R.string.info_altered, labels[SecurityStatus.REFUSED_TAMPERED])
        assertEquals(SecurityStatus.entries.size, labels.values.toSet().size)
    }
}
