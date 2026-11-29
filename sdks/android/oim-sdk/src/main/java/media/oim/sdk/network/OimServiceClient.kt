/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.network

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

sealed interface OimNetworkResponse {
    data class Fresh(
        val bytes: ByteArray,
        val eTag: String?,
        val lastModified: String?,
        val attemptsUsed: Int
    ) : OimNetworkResponse

    data class NotModified304(
        val eTag: String?,
        val lastModified: String?,
        val attemptsUsed: Int
    ) : OimNetworkResponse

    data class Failed(
        val error: OimLoadError,
        val attemptsUsed: Int
    ) : OimNetworkResponse
}

/**
 * Resilient HTTP client for `:oim-sdk`, on the platform's HttpURLConnection.
 */
class OimServiceClient(
    private val context: Context? = null,
    private val maxPayloadBytes: Long = 25L * 1024L * 1024L,
    private val transport: OimHttpTransport = OimHttpTransport.platform(connectTimeoutMs = 12_000, readTimeoutMs = 20_000)
) {
    fun isNetworkConnected(): Boolean {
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

    suspend fun fetchWithResilience(
        url: String,
        eTag: String? = null,
        lastModified: String? = null,
        retryPolicy: OimRetryPolicy = OimRetryPolicy(),
        onRetryAttempt: (attempt: Int, maxAttempts: Int, delayMs: Long, reason: String) -> Unit = { _, _, _, _ -> }
    ): OimNetworkResponse = withContext(Dispatchers.IO) {
        val trimmed = url.trim()
        if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
            return@withContext OimNetworkResponse.Failed(
                OimLoadError.Unexpected("The URL must start with https:// or http://"),
                attemptsUsed = 1
            )
        }

        if (!isNetworkConnected()) {
            return@withContext OimNetworkResponse.Failed(
                OimLoadError.NetworkUnavailable("The device has no active network connection."),
                attemptsUsed = 1
            )
        }

        val maxAttempts = retryPolicy.maxAttempts.coerceAtLeast(1)
        var lastError: OimLoadError = OimLoadError.Unexpected("Unknown network error.")

        for (attempt in 1..maxAttempts) {
            val attemptResult = executeSingleAttempt(trimmed, eTag, lastModified, attempt)
            when (attemptResult) {
                is OimNetworkResponse.Fresh,
                is OimNetworkResponse.NotModified304 -> return@withContext attemptResult
                is OimNetworkResponse.Failed -> {
                    lastError = attemptResult.error
                    if (!attemptResult.error.isRetryable || attempt >= maxAttempts) {
                        return@withContext OimNetworkResponse.Failed(lastError, attemptsUsed = attempt)
                    }
                    val backoffMs = retryPolicy.computeDelayMs(attempt - 1)
                    onRetryAttempt(attempt + 1, maxAttempts, backoffMs, attemptResult.error.userTitle)
                    delay(backoffMs)
                }
            }
        }

        OimNetworkResponse.Failed(lastError, attemptsUsed = maxAttempts)
    }

    private fun executeSingleAttempt(
        url: String,
        eTag: String?,
        lastModified: String?,
        attempt: Int
    ): OimNetworkResponse {
        return try {
            val connection = transport.open(url)
            try {
                connection.setRequestProperty("Accept", "image/png, application/octet-stream, */*")
                connection.setRequestProperty("User-Agent", OIM_USER_AGENT)
                if (!eTag.isNullOrBlank()) connection.setRequestProperty("If-None-Match", eTag)
                if (!lastModified.isNullOrBlank()) connection.setRequestProperty("If-Modified-Since", lastModified)
                val code = connection.responseCode
                val respETag = connection.getHeaderField("ETag") ?: eTag
                val respLastMod = connection.getHeaderField("Last-Modified") ?: lastModified

                if (code == 304) {
                    return OimNetworkResponse.NotModified304(
                        eTag = respETag,
                        lastModified = respLastMod,
                        attemptsUsed = attempt
                    )
                }

                if (code !in 200..299) {
                    val retryable = code == 408 || code == 429 || code in 500..599
                    return OimNetworkResponse.Failed(
                        OimLoadError.HttpFailure(
                            statusCode = code,
                            detail = "Server answered HTTP $code ${connection.responseMessage.orEmpty()} for $url",
                            canRetry = retryable
                        ),
                        attemptsUsed = attempt
                    )
                }

                val declaredLength = connection.contentLengthLong
                if (declaredLength > maxPayloadBytes) {
                    return OimNetworkResponse.Failed(
                        OimLoadError.PayloadTooLarge(maxPayloadBytes, declaredLength),
                        attemptsUsed = attempt
                    )
                }

                val buffer = ByteArray(16 * 1024)
                val out = ByteArrayOutputStream(
                    if (declaredLength in 1..maxPayloadBytes) declaredLength.toInt() else 64 * 1024
                )
                var totalRead = 0L
                connection.inputStream.use { input ->
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        totalRead += read
                        if (totalRead > maxPayloadBytes) {
                            return OimNetworkResponse.Failed(
                                OimLoadError.PayloadTooLarge(maxPayloadBytes, totalRead),
                                attemptsUsed = attempt
                            )
                        }
                        out.write(buffer, 0, read)
                    }
                }

                val bytes = out.toByteArray()
                if (declaredLength > 0 && bytes.size.toLong() != declaredLength) {
                    return OimNetworkResponse.Failed(
                        OimLoadError.IncompleteStream(
                            expectedBytes = declaredLength,
                            receivedBytes = bytes.size.toLong(),
                            detail = "Transferencia truncada: esperados $declaredLength B, recibidos ${bytes.size} B."
                        ),
                        attemptsUsed = attempt
                    )
                }

                if (!hasCompletePngTrailer(bytes)) {
                    return OimNetworkResponse.Failed(
                        OimLoadError.IncompleteStream(
                            expectedBytes = if (declaredLength > 0) declaredLength else null,
                            receivedBytes = bytes.size.toLong(),
                            detail = "Incomplete PNG stream: no final IEND chunk."
                        ),
                        attemptsUsed = attempt
                    )
                }

                OimNetworkResponse.Fresh(
                    bytes = bytes,
                    eTag = respETag,
                    lastModified = respLastMod,
                    attemptsUsed = attempt
                )
            } finally {
                connection.disconnect()
            }
        } catch (e: SocketTimeoutException) {
            OimNetworkResponse.Failed(
                OimLoadError.Timeout(attempt, e.localizedMessage ?: "Timeout leyendo paquete OIM."),
                attemptsUsed = attempt
            )
        } catch (e: UnknownHostException) {
            OimNetworkResponse.Failed(
                OimLoadError.NetworkUnavailable("Could not resolve the host: ${e.localizedMessage}"),
                attemptsUsed = attempt
            )
        } catch (e: IOException) {
            OimNetworkResponse.Failed(
                OimLoadError.IncompleteStream(
                    expectedBytes = null,
                    receivedBytes = 0L,
                    detail = "Connection dropped while reading: ${e.localizedMessage}"
                ),
                attemptsUsed = attempt
            )
        } catch (e: Exception) {
            OimNetworkResponse.Failed(
                OimLoadError.Unexpected(e.localizedMessage ?: "Unexpected HTTP transport error."),
                attemptsUsed = attempt
            )
        }
    }

    fun hasCompletePngTrailer(bytes: ByteArray): Boolean {
        if (bytes.size < 33) return false
        val scanStart = (bytes.size - 64).coerceAtLeast(8)
        for (i in scanStart..(bytes.size - 8)) {
            if (bytes[i] == 'I'.code.toByte() &&
                bytes[i + 1] == 'E'.code.toByte() &&
                bytes[i + 2] == 'N'.code.toByte() &&
                bytes[i + 3] == 'D'.code.toByte()
            ) {
                return true
            }
        }
        return false
    }
}
