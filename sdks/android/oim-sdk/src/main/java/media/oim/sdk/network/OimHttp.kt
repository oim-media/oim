/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.network

import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** Opens a GET connection. The SDK uses the platform's [HttpURLConnection], with no third-party client; tests swap this in. */
fun interface OimHttpTransport {
    fun open(url: String): HttpURLConnection

    companion object {
        fun platform(connectTimeoutMs: Int, readTimeoutMs: Int) = OimHttpTransport { url ->
            (URL(url).openConnection() as HttpURLConnection).apply {
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                instanceFollowRedirects = true
                requestMethod = "GET"
            }
        }
    }
}

internal const val OIM_USER_AGENT = "OIM-Android-SDK/1.2"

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

private fun encode(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20")
