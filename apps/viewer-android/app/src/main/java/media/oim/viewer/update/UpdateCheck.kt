/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.update

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import java.util.concurrent.TimeUnit

// Tells the viewer when GitHub has a newer release of it, with that release's notes.

data class AppRelease(
    val version: String,
    val title: String,
    val notes: String,
    val date: String,
    val pageUrl: String,
    val downloadUrl: String,
)

private const val RELEASES_URL = "https://api.github.com/repos/oim-media/oim/releases?per_page=20"
private const val ASSET_SUFFIX = "_Native_Android.apk"
private val APP_TAG = Regex("""^v(\d+)\.(\d+)\.(\d+)$""")

private fun parts(v: String) = APP_TAG.find("v$v")?.groupValues?.drop(1)?.map { it.toInt() }

fun isNewer(candidate: String, current: String): Boolean {
    val a = parts(candidate) ?: return false
    val b = parts(current) ?: return false
    for (i in 0..2) if (a[i] != b[i]) return a[i] > b[i]
    return false
}

/** The newest `v<x.y.z>` release above [current] in GitHub's release list, or null. */
fun newerRelease(json: String, current: String): AppRelease? {
    val list = JSONArray(json)
    var best: org.json.JSONObject? = null
    var bestVersion: String? = null
    for (i in 0 until list.length()) {
        val r = list.optJSONObject(i) ?: continue
        val tag = r.optString("tag_name")
        if (r.optBoolean("prerelease") || r.optBoolean("draft") || !APP_TAG.matches(tag)) continue
        val v = tag.drop(1)
        if (isNewer(v, current) && (bestVersion == null || isNewer(v, bestVersion))) {
            best = r
            bestVersion = v
        }
    }
    val r = best ?: return null
    val page = r.optString("html_url")
    val assets = r.optJSONArray("assets") ?: JSONArray()
    val apk = (0 until assets.length()).mapNotNull { assets.optJSONObject(it) }
        .firstOrNull { it.optString("name").endsWith(ASSET_SUFFIX) }
    return AppRelease(
        version = bestVersion!!,
        title = r.optString("name").ifBlank { r.optString("tag_name") },
        notes = r.optString("body").trim(),
        date = r.optString("published_at").take(10),
        pageUrl = page,
        downloadUrl = apk?.optString("browser_download_url")?.ifBlank { null } ?: page,
    )
}

/** Asks GitHub; any failure (offline, rate limit) means no notice. */
suspend fun checkForUpdate(current: String): AppRelease? = withContext(Dispatchers.IO) {
    if (parts(current) == null) return@withContext null
    runCatching {
        val client = OkHttpClient.Builder().callTimeout(8, TimeUnit.SECONDS).build()
        val req = Request.Builder().url(RELEASES_URL).header("Accept", "application/vnd.github+json").build()
        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) null else newerRelease(res.body.string(), current)
        }
    }.getOrNull()
}
