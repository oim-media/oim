/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.library

import android.graphics.Bitmap
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RecentWorksTest {
    @get:Rule val folder = TemporaryFolder()

    private fun work(n: Int) = WorkRef("https://x/$n", "Work $n", image = "https://x/$n.jpg", aspect = 0.8f, link = "https://oim.media/showcase/$n")

    @Test fun theLatestComesFirstOnceAndTheOldestLeaves() {
        val works = (1..5).fold(emptyList<WorkRef>()) { list, n -> list.withLatest(work(n), max = 3) }
        assertEquals(listOf("Work 5", "Work 4", "Work 3"), works.map { it.label })
        assertEquals(listOf("Again", "Work 5", "Work 3"), works.withLatest(work(4).copy(label = "Again"), max = 3).map { it.label })
    }

    @Test fun worksComeBackAsTheyWereSaved() {
        val store = RecentWorks(folder.root)
        val works = listOf(work(1).copy(pages = listOf(work(1), work(2))), WorkRef("local:content://a", "mine.oim.png"))
        store.write { works }
        assertEquals(works, RecentWorks(folder.root).read())
        File(folder.root, "index.json").writeText("not json")
        assertEquals(emptyList<WorkRef>(), store.read())
    }

    @Test fun thePictureOfAForgottenWorkIsDeleted() {
        val store = RecentWorks(folder.root)
        val path = store.savePicture("local:a", Bitmap.createBitmap(4, 4, Bitmap.Config.ARGB_8888))
        store.write { listOf(WorkRef("local:a", "a", image = path)) }
        assertTrue(File(path).exists())
        store.write { emptyList() }
        assertFalse(File(path).exists())
    }

    @Test fun aLibraryWorkHasItsShapeAndItsPage() {
        val item = OimLibraryItem(id = "abc", title = "", description = "", category = "", aspectRatio = "1080/1350", oimUrl = "https://assets.oim.media/a/b")
        assertEquals(0.8f, item.aspectRatioValue!!, 0.001f)
        assertEquals("https://oim.media/showcase/abc", item.shareLink)
        assertNull(item.copy(aspectRatio = "wide").aspectRatioValue)
        assertNull(item.copy(aspectRatio = "4/0").aspectRatioValue)
        assertNull(item.copy(oimUrl = "https://other.example/a").shareLink)
    }
}
