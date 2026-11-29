/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer

import media.oim.sdk.model.SecurityStatus
import media.oim.viewer.ui.screens.securityLabelRes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class SecurityLabelTest {
    // The shield is read out as the file's state, not as the inspector button beside it.
    @Test fun eachSignatureStateHasItsOwnSpokenLabel() {
        val labels = SecurityStatus.entries.associateWith { securityLabelRes(it) }
        assertEquals(R.string.security_verified_trusted, labels[SecurityStatus.VERIFIED_TRUSTED])
        assertEquals(R.string.security_refused_tampered, labels[SecurityStatus.REFUSED_TAMPERED])
        assertEquals(SecurityStatus.entries.size, labels.values.toSet().size)
        labels.values.forEach { assertNotEquals(R.string.inspector_title, it) }
    }
}
