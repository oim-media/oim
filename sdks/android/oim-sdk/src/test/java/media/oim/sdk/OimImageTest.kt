/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.Alignment
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.layout.Layout
import media.oim.sdk.ui.PictureMeasurePolicy
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertHeightIsEqualTo
import androidx.compose.ui.test.assertWidthIsEqualTo
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import media.oim.sdk.cache.OimCacheManager
import media.oim.sdk.cache.OimSdkConfig
import media.oim.sdk.network.OimHttpTransport
import media.oim.sdk.network.OimLoadError
import media.oim.sdk.network.OimLoadState
import media.oim.sdk.network.OimRequest
import media.oim.sdk.network.OimRetryPolicy
import media.oim.sdk.network.OimServiceClient
import media.oim.sdk.ui.OimImage
import media.oim.sdk.ui.sampleSize
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicInteger

/** A work shown as an image: how it is fetched, kept and sized. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h600dp-mdpi")
class OimImageTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val signed = File(checkNotNull(System.getProperty("oim.spec.dir")), "vectors-2/frame-shapes.oim.png").readBytes()
    private val altered = signed.copyOf().also { b -> b[String(b, Charsets.ISO_8859_1).indexOf("IDAT") + 40] = (b[String(b, Charsets.ISO_8859_1).indexOf("IDAT") + 40] + 1).toByte() }

    private val hits = AtomicInteger()
    private var status = 200

    private fun sdk() = OimSdk(
        config = OimSdkConfig(),
        cacheManager = OimCacheManager(File(ApplicationProvider.getApplicationContext<android.content.Context>().cacheDir, "t${System.nanoTime()}")),
        serviceClient = OimServiceClient(transport = OimHttpTransport { url ->
            hits.incrementAndGet()
            object : HttpURLConnection(URL(url)) {
                override fun connect() = Unit
                override fun disconnect() = Unit
                override fun usingProxy() = false
                override fun getResponseCode() = status
                override fun getInputStream() = signed.inputStream()
                override fun getErrorStream() = ByteArray(0).inputStream()
                override fun getHeaderField(name: String?): String? = null
            }
        })
    )

    private val url = "https://example.com/w.oim.png"
    private fun request(ttlMs: Long? = null) = OimRequest(key = url, label = "w", remoteUrl = url, ttlMs = ttlMs, retryPolicy = OimRetryPolicy(maxAttempts = 1))

    @Test
    fun oneDownloadForEveryoneWhoAsks() = runBlocking {
        val sdk = sdk()
        val all = List(5) { async { sdk.result(request()) } }.awaitAll()
        assertTrue(all.all { it is OimLoadState.Success })
        assertEquals(1, hits.get())
        assertTrue(sdk.result(request()) is OimLoadState.Success)
        assertEquals(1, hits.get())
    }

    @Test
    fun anOldCopyOutlivesAFailureButNotAWithdrawal() = runBlocking {
        val sdk = sdk()
        sdk.result(request(ttlMs = -1))
        status = 503
        assertTrue(sdk.result(request()) is OimLoadState.DegradedFromCache)
        status = 403
        assertTrue(sdk.result(request()) is OimLoadState.Failure)
        status = 503
        assertTrue(sdk.result(request()) is OimLoadState.Failure)
    }

    @Test
    fun aPosterNobodyPaintsIsNotDecoded() {
        val read = media.oim.sdk.parser.OimBinaryCodec.decodeAndVerify(signed, "w")
        assertTrue(read.paintsPicture)
        val asset = read.copy(document = read.document!!.copy(pngIsBase = false), picture = media.oim.sdk.model.Unheld { read.bitmap })
        assertFalse(asset.paintsPicture)
        val before = asset.heldBytes
        assertTrue(asset.bitmap!!.width > 0)
        // Nor does the cache end up holding more than it counted.
        assertEquals(before, asset.heldBytes)
        assertTrue(read.heldBytes > before)
    }

    @Test
    fun picturesAreHalvedWhileTheyStillCoverTheirBox() {
        assertEquals(1, sampleSize(1000, 1000, 501f, 100f))
        assertEquals(2, sampleSize(1000, 1000, 500f, 100f))
        assertEquals(4, sampleSize(4000, 3000, 700f, 700f))
        assertEquals(1, sampleSize(4000, 3000, 0f, 700f))
    }

    private fun shown() = compose.waitUntil(15_000) { compose.onAllNodesWithTag("oim_player_canvas", useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty() }

    @Test
    fun sizesAsAnImage() {
        val canvas = media.oim.sdk.parser.OimBinaryCodec.decodeAndVerify(signed, "w").document!!.canvas
        val ratio = canvas.width.toFloat() / canvas.height
        var scale by mutableStateOf(ContentScale.Fit)
        // Interactive, so the player stays and can be measured.
        compose.setContent {
            Box(Modifier.width(300.dp).height(IntrinsicSize.Min)) {
                OimImage(signed, "Offer", Modifier.size(300.dp, 100.dp).testTag("box"), contentScale = scale, interactive = true)
            }
        }
        shown()
        compose.onNodeWithContentDescription("Offer").assertWidthIsEqualTo(300.dp).assertHeightIsEqualTo(100.dp)
        fun work() = compose.onNodeWithTag("oim_player_canvas", useUnmergedTree = true).getUnclippedBoundsInRoot()
        assertEquals(100 * ratio, work().width.value, 1f)
        compose.runOnUiThread { scale = ContentScale.Crop }
        compose.waitForIdle()
        assertEquals(300 / ratio, work().height.value, 1f)
        compose.runOnUiThread { scale = ContentScale.FillBounds }
        compose.waitForIdle()
        // The stretch is a layer's: its corner on screen carries it, and unlike its bounds is not clipped.
        val drawn = compose.onNodeWithTag("oim_player_canvas", useUnmergedTree = true).fetchSemanticsNode().layoutInfo.coordinates
        val corner = drawn.localToRoot(Offset(drawn.size.width.toFloat(), drawn.size.height.toFloat()))
        assertEquals(300f, corner.x, 1f)
        assertEquals(100f, corner.y, 1f)
    }

    @Test
    fun absurdProportionsDoNotCrash() {
        compose.setContent {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                for (scale in listOf(ContentScale.Crop, ContentScale.FillBounds, ContentScale.Fit)) for (natural in listOf(Size(1f, 32_000f), Size(32_000f, 1f))) {
                    Layout({ Box(Modifier) }, Modifier.size(300.dp, 100.dp), PictureMeasurePolicy(natural, scale, Alignment.Center))
                    Layout({ Box(Modifier) }, Modifier.width(300.dp), PictureMeasurePolicy(natural, scale, Alignment.Center))
                }
            }
        }
        compose.waitForIdle()
    }

    @Test
    fun takesTheHeightItsWidthGives() {
        compose.setContent { Box { OimImage(signed, null, Modifier.width(200.dp), interactive = true) } }
        shown()
        val b = compose.onNodeWithTag("oim_player_canvas", useUnmergedTree = true).getUnclippedBoundsInRoot()
        val canvas = media.oim.sdk.parser.OimBinaryCodec.decodeAndVerify(signed, "w").document!!.canvas
        assertEquals(200f, b.width.value, 1f)
        assertEquals(200f * canvas.height / canvas.width, b.height.value, 1f)
    }

    @Test
    fun saysWhatWentWrong() {
        var said: OimLoadError? = null
        compose.setContent { OimImage(altered, null, error = { said = it }) }
        compose.waitUntil(15_000) { said != null }
        assertTrue("$said", said is OimLoadError.SecurityRefused)
    }
}
