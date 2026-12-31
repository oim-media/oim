/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.library

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import media.oim.sdk.network.OimHttpTransport
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.util.concurrent.ConcurrentHashMap

/**
 * The viewer app's client for the public showcase: `GET https://library.oim.media/v1/showcase`
 * (`limit`, `category`, `q`, `cursor`, ETag `If-None-Match`). It is app code, not SDK code.
 */
class OimLibraryClient(
    private val context: Context? = null,
    private val transport: OimHttpTransport = OimHttpTransport.platform(connectTimeoutMs = 10_000, readTimeoutMs = 15_000)
) {
    companion object {
        const val DEFAULT_API_BASE_URL = "https://api.oim.media"
        const val DEFAULT_LIBRARY_BASE_URL = "https://library.oim.media"
        const val DEFAULT_SITE_BASE_URL = "https://oim.media"
        const val SHOWCASE_PATH = "/v1/showcase"
        const val DEFAULT_LIMIT = 48
    }

    private data class CachedShowcasePage(
        val etag: String?,
        val state: OimLibraryLoadState.Loaded
    )

    private val showcaseCache = ConcurrentHashMap<String, CachedShowcasePage>()

    /**
     * Fetches the real OIM public showcase catalog from `https://library.oim.media/v1/showcase`
     * (or `customCatalogUrl` if configured). Supports pagination (`cursor`), server filtering
     * (`category`, `q`), and HTTP 304 ETag revalidation.
     */
    suspend fun fetchPublicLibrary(
        apiBaseUrl: String = DEFAULT_API_BASE_URL,
        customCatalogUrl: String? = null,
        limit: Int = DEFAULT_LIMIT,
        category: String? = null,
        query: String? = null,
        cursor: String? = null
    ): OimLibraryLoadState = withContext(Dispatchers.IO) {
        if (!isNetworkConnected()) {
            return@withContext OimLibraryLoadState.Error(
                title = "No internet connection",
                detail = "The library.oim.media catalog needs a connection. You can still open local .oim files or the ones cached on disk.",
                attemptedEndpoints = emptyList()
            )
        }

        val candidates = if (!customCatalogUrl.isNullOrBlank()) {
            listOf(buildShowcaseUrl(customCatalogUrl.trim(), limit, category, query, cursor))
        } else {
            val normalizedApi = apiBaseUrl.trim().trimEnd('/').ifBlank { DEFAULT_API_BASE_URL }
            listOf(
                buildShowcaseUrl("$DEFAULT_LIBRARY_BASE_URL$SHOWCASE_PATH", limit, category, query, cursor),
                buildShowcaseUrl("$normalizedApi$SHOWCASE_PATH", limit, category, query, cursor),
                buildShowcaseUrl("$DEFAULT_SITE_BASE_URL/api/library", limit, category, query, cursor)
            )
        }

        val attempted = mutableListOf<String>()
        val diagnostics = mutableListOf<String>()
        var allNetworkBlocked = true

        for (endpoint in candidates) {
            attempted.add(endpoint)
            try {
                val cached = showcaseCache[endpoint]
                val (code, etag, body) = getJson(endpoint, cached?.etag)
                run {
                    allNetworkBlocked = false
                    if (code == 304 && cached != null) {
                        return@withContext cached.state
                    }
                    if (code !in 200..299) {
                        diagnostics.add("${endpoint.removePrefix("https://")} -> HTTP $code")
                        return@run
                    }
                    if (body.isBlank() || (!body.startsWith("{") && !body.startsWith("["))) {
                        diagnostics.add("${endpoint.removePrefix("https://")} -> not JSON")
                        return@run
                    }
                    val (parsedItems, nextCursor) = parseShowcaseResponse(body, endpoint)
                    if (parsedItems.isNotEmpty() || nextCursor != null || endpoint.contains(SHOWCASE_PATH)) {
                        val loaded = OimLibraryLoadState.Loaded(
                            items = parsedItems,
                            sourceEndpoint = endpoint,
                            nextCursor = nextCursor
                        )
                        showcaseCache[endpoint] = CachedShowcasePage(etag, loaded)
                        return@withContext loaded
                    } else {
                        diagnostics.add("${endpoint.removePrefix("https://")} -> empty JSON")
                    }
                }
            } catch (e: Exception) {
                diagnostics.add("${endpoint.removePrefix("https://")} -> ${e.javaClass.simpleName}: ${e.localizedMessage ?: "no network"}")
            }
        }

        val summary = diagnostics.take(3).joinToString("\n")
        val title = if (allNetworkBlocked) {
            "No network access to the OIM server"
        } else {
            "OIM catalog unavailable"
        }
        val hint = if (allNetworkBlocked) {
            "Could not reach library.oim.media (check the device or emulator network)."
        } else {
            "The server returned an error or an unexpected format. You can set a custom catalog URL."
        }

        OimLibraryLoadState.Error(
            title = title,
            detail = "$hint\n\n$summary",
            attemptedEndpoints = attempted
        )
    }

    internal fun buildShowcaseUrl(
        baseEndpoint: String,
        limit: Int,
        category: String?,
        query: String?,
        cursor: String?
    ): String {
        val params = linkedMapOf("limit" to limit.coerceIn(1, 96).toString())
        if (!category.isNullOrBlank()) params["category"] = category.trim()
        if (!query.isNullOrBlank()) params["q"] = query.trim()
        if (!cursor.isNullOrBlank()) params["cursor"] = cursor.trim()
        return withQuery(baseEndpoint, params, onlyIfAbsent = setOf("limit"))
    }

    /** GET [url] as JSON: status, ETag and the trimmed body (empty when not 2xx). */
    private fun getJson(url: String, etag: String?): Triple<Int, String?, String> {
        val connection = transport.open(url)
        try {
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("User-Agent", USER_AGENT)
            if (etag != null) connection.setRequestProperty("If-None-Match", etag)
            val code = connection.responseCode
            val body = if (code in 200..299) connection.inputStream.bufferedReader().use { it.readText() }.trim() else ""
            return Triple(code, connection.getHeaderField("ETag"), body)
        } finally {
            connection.disconnect()
        }
    }

    fun parseShowcaseResponse(jsonText: String, sourceEndpoint: String): Pair<List<OimLibraryItem>, String?> {
        val baseUri = runCatching { URI(sourceEndpoint) }.getOrNull()
        var nextCursor: String? = null
        val array: JSONArray = if (jsonText.startsWith("[")) {
            JSONArray(jsonText)
        } else {
            val root = JSONObject(jsonText)
            if (root.has("next_cursor") && !root.isNull("next_cursor")) {
                nextCursor = root.optString("next_cursor").ifBlank { null }
            }
            root.optJSONArray("items")
                ?: root.optJSONArray("data")
                ?: root.optJSONArray("library")
                ?: root.optJSONArray("templates")
                ?: root.optJSONArray("showcase")
                ?: root.optJSONArray("results")
                ?: root.optJSONArray("entries")
                ?: JSONArray()
        }

        val items = mutableListOf<OimLibraryItem>()
        for (i in 0 until array.length()) {
            val obj = array.optJSONObject(i) ?: continue
            // Real worker `SHOWCASE_FIELDS` uses `media_url`; keep fallbacks for mirrors
            val rawUrl = obj.optString("media_url")
                .ifBlank { obj.optString("oim_url") }
                .ifBlank { obj.optString("oimUrl") }
                .ifBlank { obj.optString("file_url") }
                .ifBlank { obj.optString("fileUrl") }
                .ifBlank { obj.optString("download_url") }
                .ifBlank { obj.optString("downloadUrl") }
                .ifBlank { obj.optString("image_url") }
                .ifBlank { obj.optString("imageUrl") }
                .ifBlank { obj.optString("src") }
                .ifBlank { obj.optString("url") }
            if (rawUrl.isBlank()) continue

            val resolvedUrl = resolveUrl(rawUrl, baseUri)
            val rawThumb = obj.optString("thumbnail_url")
                .ifBlank { obj.optString("thumbnailUrl") }
                .ifBlank { obj.optString("preview_url") }
                .ifBlank { obj.optString("previewUrl") }
                .ifBlank { obj.optString("thumbnail") }
                .ifBlank { rawUrl }

            val id = obj.optString("id")
                .ifBlank { obj.optString("oim_id") }
                .ifBlank { obj.optString("slug") }
                .ifBlank { "oim_$i" }

            val title = extractLocalizedOrString(obj.opt("title"))
                .ifBlank { extractLocalizedOrString(obj.opt("name")) }
                .ifBlank { id }
            val titleEn = obj.optString("title_en", "").ifBlank { null }

            val description = extractLocalizedOrString(obj.opt("description"))
            val descriptionEn = obj.optString("description_en", "").ifBlank { null }

            val author = when (val rawAuthor = obj.opt("author") ?: obj.opt("creator")) {
                is JSONObject -> rawAuthor.optString("name", rawAuthor.optString("handle", "OIM"))
                is String -> rawAuthor.ifBlank { "OIM" }
                else -> "OIM"
            }

            val type = obj.optString("type", "image").ifBlank { "image" }
            val category = obj.optString("category")
                .ifBlank { type }
                .ifBlank { "OIM" }

            val tags = parseStringArray(obj.optJSONArray("tags"))
            val features = parseStringArray(obj.optJSONArray("features"))
            val langs = parseStringArray(obj.optJSONArray("languages") ?: obj.optJSONArray("lang"))

            items.add(
                OimLibraryItem(
                    id = id,
                    title = title,
                    titleEn = titleEn,
                    description = description,
                    descriptionEn = descriptionEn,
                    author = author,
                    category = category,
                    type = type,
                    aspectRatio = obj.optString("aspect_ratio", "").ifBlank { null },
                    tags = tags,
                    features = features,
                    oimUrl = resolvedUrl,
                    thumbnailUrl = resolveUrl(rawThumb, baseUri),
                    languages = langs,
                    isTemplate = obj.optBoolean("is_template", false),
                    createdAt = obj.optString("created_at", obj.optString("updated_at", "")).ifBlank { null },
                    pages = parsePages(obj.optJSONArray("pages"), baseUri)
                )
            )
        }
        return items to nextCursor
    }

    private fun parsePages(arr: JSONArray?, baseUri: URI?): List<OimLibraryPage> =
        (0 until (arr?.length() ?: 0)).mapNotNull { i ->
            val page = arr?.optJSONObject(i) ?: return@mapNotNull null
            val url = page.text("media_url") ?: return@mapNotNull null
            OimLibraryPage(resolveUrl(url, baseUri), page.text("thumbnail_url")?.let { resolveUrl(it, baseUri) }, page.text("aspect_ratio"))
        }

    /** `optString` reads a JSON null as the word "null". */
    private fun JSONObject.text(name: String): String? = if (isNull(name)) null else optString(name).ifBlank { null }

    private fun parseStringArray(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val s = arr.optString(i)
                if (s.isNotBlank()) add(s)
            }
        }
    }

    private fun extractLocalizedOrString(value: Any?): String {
        return when (value) {
            is String -> value.trim()
            is JSONObject -> {
                value.optString("es")
                    .ifBlank { value.optString("en") }
                    .ifBlank { value.optString("*") }
                    .ifBlank {
                        val iter = value.keys()
                        if (iter.hasNext()) value.optString(iter.next()) else ""
                    }
            }
            else -> ""
        }
    }

    private fun resolveUrl(raw: String, baseUri: URI?): String {
        val trimmed = raw.trim()
        if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return trimmed
        return try {
            baseUri?.resolve(trimmed)?.toString() ?: "$DEFAULT_SITE_BASE_URL/${trimmed.trimStart('/')}"
        } catch (_: Exception) {
            trimmed
        }
    }

    private fun isNetworkConnected(): Boolean {
        val ctx = context ?: return true
        return try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Exception) {
            true
        }
    }
}

private const val USER_AGENT = "OIM-Android-Viewer"

/** Sets [params] on [url]'s query: replaced when present, appended otherwise; keys in [onlyIfAbsent] are never replaced. */
internal fun withQuery(url: String, params: Map<String, String>, onlyIfAbsent: Set<String> = emptySet()): String {
    val hashAt = url.indexOf('#')
    val noFragment = if (hashAt >= 0) url.substring(0, hashAt) else url
    val qAt = noFragment.indexOf('?')
    val base = if (qAt >= 0) noFragment.substring(0, qAt) else noFragment
    val pairs = LinkedHashMap<String, String>()
    if (qAt >= 0) {
        noFragment.substring(qAt + 1).split('&').filter { it.isNotEmpty() }.forEach { pair ->
            val eq = pair.indexOf('=')
            if (eq < 0) pairs[pair] = "" else pairs[pair.substring(0, eq)] = pair.substring(eq + 1)
        }
    }
    params.forEach { (key, value) ->
        val k = encode(key)
        if (key in onlyIfAbsent && pairs.containsKey(k)) return@forEach
        pairs[k] = encode(value)
    }
    if (pairs.isEmpty()) return base
    return base + "?" + pairs.entries.joinToString("&") { (k, v) -> if (v.isEmpty()) k else "$k=$v" }
}

private fun encode(s: String) = java.net.URLEncoder.encode(s, "UTF-8").replace("+", "%20")
