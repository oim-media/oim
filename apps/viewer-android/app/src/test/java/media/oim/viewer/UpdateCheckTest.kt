/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer

import media.oim.viewer.update.isNewer
import media.oim.viewer.update.newerRelease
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
class UpdateCheckTest {
    private fun rel(tag: String, pre: Boolean = false, assets: List<String> = emptyList()) = """
        {"tag_name":"$tag","prerelease":$pre,"draft":false,"name":"OIM $tag","body":"- one",
         "html_url":"https://gh/$tag","published_at":"2026-11-28T04:42:54Z",
         "assets":[${assets.joinToString(",") { """{"name":"$it","browser_download_url":"https://dl/$it"}""" }}]}"""

    @Test fun versionsCompareByNumber() {
        assertTrue(isNewer("1.36.10", "1.36.9"))
        assertFalse(isNewer("1.36.9", "1.36.9"))
        assertFalse(isNewer("1.35.20", "1.36.0"))
    }

    @Test fun newestAppReleaseWinsAndPicksTheNativeApk() {
        val json = "[" + listOf(
            rel("oim_flutter-v1.40.0"), rel("v1.38.0", pre = true), rel("v1.36.8"),
            rel("v1.37.1", assets = listOf("OIM.Viewer_1.37.1_Flutter_Android.apk", "OIM.Viewer_1.37.1_Native_Android.apk")),
        ).joinToString(",") + "]"
        val found = newerRelease(json, current = "1.36.9")!!
        assertEquals("1.37.1", found.version)
        assertEquals("https://dl/OIM.Viewer_1.37.1_Native_Android.apk", found.downloadUrl)
        assertEquals("2026-11-28", found.date)
    }

    @Test fun nothingWhenUpToDateOrADevBuild() {
        assertNull(newerRelease("[${rel("v1.36.9")}]", current = "1.36.9"))
        assertNull(newerRelease("[${rel("v9.0.0")}]", current = "0.0.0-dev"))
    }
}
