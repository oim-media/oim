/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk

import android.graphics.Bitmap
import android.graphics.Color
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import media.oim.sdk.crypto.OimCanonicalizerAndVerifier
import media.oim.sdk.model.OimLoadedAsset
import media.oim.sdk.model.SecurityStatus
import media.oim.sdk.parser.OimBinaryCodec
import media.oim.sdk.ui.OimPlayerView
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/** What the player shows for each verdict (CANONICAL_SPEC_2 6.4): a red PNG under a blue layer. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w400dp-h600dp-mdpi")
class UntrustedFileTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val json = """{"oim":"2.0.0","canvas":{"width":400,"height":300,"fills":[{"kind":"color","value":"#00ff00"}]},"languages":["es"],
        "description":{"es":"texto del archivo"},
        "layers":[{"id":"a","type":"shape","box":{"x":0,"y":0,"width":200,"height":300},"geometry":{"kind":"rect"},"fills":[{"kind":"color","value":"#0000ff"}]}],
        "extensions":{"oim:states":{"initial":"off","list":{"off":{"layers":{"a":{}},"on":{"press":"on"}},"on":{"layers":{"a":{"x":10}},"on":{"press":"off"}}}}}}"""
    private val vector = File(checkNotNull(System.getProperty("oim.spec.dir")), "vectors-2").listFiles { f -> f.name.endsWith(".oim.png") }!!
        .minBy { it.length() }.readBytes()
    private val signed = OimBinaryCodec.decodeAndVerify(vector, "vector")

    private fun asset(status: SecurityStatus): OimLoadedAsset = signed.copy(
        sourceLabel = status.name,
        picture = lazyOf(Bitmap.createBitmap(400, 300, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.RED) }),
        document = OimBinaryCodec.parseDocumentJson(JSONObject(json)),
        verification = signed.verification.copy(status = status, isRefused = status.isRefused)
    )

    @Test
    fun onlyATrustedSignaturePaintsTheLayers() {
        var shown by mutableStateOf(asset(SecurityStatus.VERIFIED_TRUSTED))
        val states = mutableListOf<String>()
        compose.setContent {
            OimPlayerView(
                asset = shown, language = "es", modifier = Modifier.size(400.dp, 300.dp), parallaxEnabled = false,
                cornerRadius = 0.dp, showFrameBorder = false, onState = { states += it }
            )
        }
        val seen = SecurityStatus.entries.associateWith { status ->
            compose.runOnUiThread { shown = asset(status); states.clear() }
            compose.waitForIdle()
            val image = Bitmap.createBitmap(400, 300, Bitmap.Config.ARGB_8888)
            compose.runOnUiThread { compose.activity.findViewById<android.view.View>(android.R.id.content).draw(android.graphics.Canvas(image)) }
            val described = compose.onAllNodesWithContentDescription("texto del archivo").fetchSemanticsNodes().isNotEmpty()
            compose.onRoot().performTouchInput { click(Offset(50f, 50f)) }
            compose.waitForIdle()
            when (image.getPixel(50, 50)) {
                Color.BLUE -> "layers"
                Color.RED -> "png"
                else -> "refused"
            } + (if (image.getPixel(300, 50) == Color.GREEN) " canvas" else "") + (if (described) " text" else "") + (if (states.isEmpty()) "" else " tap")
        }
        val work = "layers canvas text tap"
        assertEquals(
            mapOf(
                SecurityStatus.VERIFIED_TRUSTED to work,
                SecurityStatus.VERIFIED_SELF_SIGNED to work,
                SecurityStatus.IMAGE_UNSEALED to work,
                SecurityStatus.UNSIGNED to "png",
                SecurityStatus.UNKNOWN_KEY to "png",
                SecurityStatus.EXPIRED_KEY to "png",
                SecurityStatus.INVALID_SIGNATURE to "refused",
                SecurityStatus.REFUSED_TAMPERED to "refused"
            ),
            seen
        )
    }

    @Test
    fun theVerifierTellsUntrustedFilesApart() {
        fun status(root: JSONObject, expiresAt: Long? = null): SecurityStatus {
            val doc = OimBinaryCodec.parseDocumentJson(root)
            return OimCanonicalizerAndVerifier.verify(
                rawJsonObject = root,
                document = doc.copy(security = doc.security.copy(expiresAtEpochSec = expiresAt)),
                computedIdatHash = OimBinaryCodec.computeIdatSha256Hash(vector),
                allChunkCrcsValid = true
            ).status
        }
        fun file() = JSONObject(checkNotNull(signed.rawJson))
        assertFalse(signed.verification.isRefused)
        assertEquals(signed.verification.status, status(file()))
        assertEquals(SecurityStatus.UNSIGNED, status(file().apply { remove("signature") }))
        assertEquals(SecurityStatus.UNKNOWN_KEY, status(file().put("key_version", "no-such-key")))
        assertEquals(SecurityStatus.EXPIRED_KEY, status(file(), expiresAt = 1))
    }
}
