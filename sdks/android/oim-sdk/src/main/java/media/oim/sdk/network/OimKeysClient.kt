/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.network

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import media.oim.sdk.crypto.OimCanonicalizerAndVerifier
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** Fetches the public ECDSA P-256 JWKs from `GET https://api.oim.media/v1/media/keys`. */
class OimKeysClient(
    private val context: Context? = null,
    private val transport: OimHttpTransport = OimHttpTransport.platform(connectTimeoutMs = 10_000, readTimeoutMs = 15_000)
) {
    companion object {
        const val DEFAULT_API_BASE_URL = "https://api.oim.media"
        const val PUBLIC_KEYS_PATH = "/v1/media/keys"
    }

    /**
     * Fetches active ECDSA P-256 JWKs from `{apiBaseUrl}/v1/media/keys` (falling back to `/keys`
     * for custom backend mirrors) and registers them in [OimCanonicalizerAndVerifier].
     */
    suspend fun syncPublicKeys(apiBaseUrl: String = DEFAULT_API_BASE_URL): Int = withContext(Dispatchers.IO) {
        if (!isNetworkConnected()) return@withContext 0
        val base = apiBaseUrl.trim().trimEnd('/').ifBlank { DEFAULT_API_BASE_URL }
        val candidates = listOf("$base$PUBLIC_KEYS_PATH", "$base/keys")
        for (url in candidates) {
            try {
                val body = getJson(url, etag = null).let { (code, _, text) -> if (code in 200..299) text else "" }
                if (body.isBlank()) continue
                val registered = parseAndRegisterJwks(body)
                if (registered > 0) return@withContext registered
            } catch (_: Exception) {
                // Try next candidate
            }
        }
        0
    }

    /** GET [url] as JSON: status, ETag and the trimmed body (empty when not 2xx). */
    private fun getJson(url: String, etag: String?): Triple<Int, String?, String> {
        val connection = transport.open(url)
        try {
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("User-Agent", OIM_USER_AGENT)
            if (etag != null) connection.setRequestProperty("If-None-Match", etag)
            val code = connection.responseCode
            val body = if (code in 200..299) connection.inputStream.bufferedReader().use { it.readText() }.trim() else ""
            return Triple(code, connection.getHeaderField("ETag"), body)
        } finally {
            connection.disconnect()
        }
    }

    fun parseAndRegisterJwks(jsonText: String): Int {
        var count = 0
        val keysArray: JSONArray = if (jsonText.startsWith("[")) {
            JSONArray(jsonText)
        } else {
            val root = JSONObject(jsonText)
            root.optJSONArray("keys") ?: root.optJSONArray("data") ?: JSONArray()
        }
        for (i in 0 until keysArray.length()) {
            val k = keysArray.optJSONObject(i) ?: continue
            val kty = k.optString("kty", "EC")
            val crv = k.optString("crv", "P-256")
            if (!kty.equals("EC", ignoreCase = true) || !crv.equals("P-256", ignoreCase = true)) continue
            val kid = k.optString("kid", k.optString("id", ""))
            val x = k.optString("x", "")
            val y = k.optString("y", "")
            val exp = if (k.has("exp") && !k.isNull("exp")) k.optLong("exp") else null
            val notAfter = k.optString("not_after", "").ifBlank { null }
            val verifyUntil = k.optString("verify_until", "").ifBlank { null }
            if (kid.isNotBlank() && x.isNotBlank() && y.isNotBlank()) {
                if (OimCanonicalizerAndVerifier.registerTrustedJwk(kid, x, y, exp, notAfter, verifyUntil)) {
                    count++
                }
            }
        }
        return count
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
