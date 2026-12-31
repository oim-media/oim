/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.library

import android.graphics.Bitmap
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** A work the reader opens: what the viewer shows before the file is read, and an entry of "Continue viewing". */
data class WorkRef(
    /** The SDK cache key: the file's URL, or `local:<uri>`. */
    val key: String,
    val label: String,
    /** A picture of the finished work: a URL, a content URI or a file path. */
    val image: String? = null,
    val aspect: Float? = null,
    /** The page to share, for works of the public library. */
    val link: String? = null,
    /** Every page of a pack, the cover first; empty for a work on its own. */
    val pages: List<WorkRef> = emptyList()
) {
    val isRemote: Boolean get() = key.startsWith("https://") || key.startsWith("http://")
}

/** [work] first, without its older entry, [max] at most. */
internal fun List<WorkRef>.withLatest(work: WorkRef, max: Int = 12): List<WorkRef> =
    (listOf(work) + filter { it.key != work.key }).take(max)

internal fun encodeWorks(works: List<WorkRef>): String = toJson(works).toString()

private fun toJson(works: List<WorkRef>): JSONArray = JSONArray().apply {
    works.forEach { w ->
        put(
            JSONObject().put("key", w.key).put("label", w.label).putOpt("image", w.image).putOpt("aspect", w.aspect?.toDouble()).putOpt("link", w.link)
                .putOpt("pages", w.pages.takeIf { it.isNotEmpty() }?.let { toJson(it) })
        )
    }
}

internal fun decodeWorks(json: String): List<WorkRef> = runCatching { fromJson(JSONArray(json)) }.getOrDefault(emptyList())

private fun fromJson(list: JSONArray): List<WorkRef> =
    (0 until list.length()).mapNotNull { i ->
        val o = list.optJSONObject(i) ?: return@mapNotNull null
        val key = o.optString("key").ifBlank { return@mapNotNull null }
        WorkRef(
            key = key,
            label = o.optString("label"),
            image = o.optString("image").ifBlank { null },
            aspect = o.optDouble("aspect").toFloat().takeIf { it.isFinite() && it > 0f },
            link = o.optString("link").ifBlank { null },
            pages = o.optJSONArray("pages")?.let { fromJson(it) }.orEmpty()
        )
    }

/** The last works opened, in the app's cache folder: never backed up, and gone when the reader clears the cache. */
class RecentWorks(private val dir: File) {
    private val index = File(dir, "index.json")

    fun read(): List<WorkRef> = if (index.exists()) decodeWorks(index.readText()) else emptyList()

    @Synchronized
    fun write(latest: () -> List<WorkRef>) {
        val works = latest()
        dir.mkdirs()
        index.writeText(encodeWorks(works))
        val used = works.mapNotNull { it.image }.toSet()
        dir.listFiles { f -> f.extension == "jpg" && f.path !in used }?.forEach { it.delete() }
    }

    /** Saves [picture] of the work [key] and returns its path. */
    fun savePicture(key: String, picture: Bitmap): String {
        dir.mkdirs()
        // The time in the name: image caches go by path, and a file opened again may have changed.
        val file = File(dir, "${key.hashCode().toUInt()}-${System.currentTimeMillis()}.jpg")
        file.outputStream().use { picture.compress(Bitmap.CompressFormat.JPEG, 82, it) }
        return file.path
    }
}
