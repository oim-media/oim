/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import media.oim.sdk.model.OimLoadedAsset
import media.oim.sdk.network.OimLoadError
import media.oim.sdk.network.OimLoadState
import media.oim.sdk.ui.OimPlayerView
import media.oim.sdk.ui.OimZoomState
import media.oim.viewer.R

/** What the reader is told when a work does not open. The SDK's own detail is for the log, not for them. */
internal fun loadErrorText(error: OimLoadError): Int = when (error) {
    is OimLoadError.NetworkUnavailable -> R.string.error_offline
    is OimLoadError.Timeout, is OimLoadError.IncompleteStream -> R.string.error_interrupted
    is OimLoadError.HttpFailure -> if (error.statusCode == 404 || error.statusCode == 410) R.string.error_gone else R.string.error_server
    is OimLoadError.CorruptedPayload -> R.string.error_not_oim
    is OimLoadError.SecurityRefused -> R.string.info_altered_text
    is OimLoadError.PayloadTooLarge -> R.string.error_too_large
    is OimLoadError.Unexpected -> R.string.error_unknown
}

/** The file did not open, or it did and its signature refuses it. */
internal val OimLoadState.showsNoWork: Boolean
    get() = when (this) {
        is OimLoadState.Failure -> true
        is OimLoadState.Success -> asset.verification.isRefused
        is OimLoadState.DegradedFromCache -> asset.verification.isRefused
        else -> false
    }

/**
 * [OimPlayerView] with the time before it: the work's [picture] and a progress line while the file loads, the live
 * work over it when it is ready, and what to do when it cannot open. The host gives it the size of the work.
 */
@Composable
fun OimAsyncPlayer(
    loadState: OimLoadState,
    language: String,
    selectedPalette: String?,
    modifier: Modifier = Modifier,
    hiddenLayerIds: Set<String> = emptySet(),
    selectedLayerId: String? = null,
    showPixelGrid: Boolean = false,
    showPerformanceOverlay: Boolean = false,
    zoomState: OimZoomState? = null,
    parallaxEnabled: Boolean = true,
    replayTrigger: Int = 0,
    onSelectLayer: (String?) -> Unit = {},
    picture: @Composable () -> Unit = {},
    onRetry: () -> Unit = {},
    onLeave: () -> Unit = {}
) {
    if (loadState.showsNoWork) {
        val error = (loadState as? OimLoadState.Failure)?.error
        val refused = error == null || error is OimLoadError.SecurityRefused
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = modifier.padding(32.dp).testTag("oim_async_failure_card")
        ) {
            Text(stringResource(if (refused) R.string.info_altered else R.string.error_title), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface, textAlign = TextAlign.Center)
            Text(stringResource(error?.let(::loadErrorText) ?: R.string.info_altered_text), style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
            if (error?.isRetryable == true) {
                Button(onClick = onRetry, modifier = Modifier.testTag("oim_failure_retry_button")) { Text(stringResource(R.string.try_again)) }
            }
            TextButton(onClick = onLeave, modifier = Modifier.testTag("oim_failure_library_button")) { Text(stringResource(R.string.back_home)) }
        }
        return
    }
    val asset: OimLoadedAsset? = when (loadState) {
        is OimLoadState.Success -> loadState.asset
        is OimLoadState.DegradedFromCache -> loadState.asset
        else -> null
    }
    Box(modifier, contentAlignment = Alignment.Center) {
        if (asset != null) {
            OimPlayerView(
                asset = asset,
                language = language,
                selectedPalette = selectedPalette,
                hiddenLayerIds = hiddenLayerIds,
                selectedLayerId = selectedLayerId,
                showPixelGrid = showPixelGrid,
                showPerformanceOverlay = showPerformanceOverlay,
                zoomState = zoomState,
                parallaxEnabled = parallaxEnabled,
                replayTrigger = replayTrigger,
                cornerRadius = 0.dp,
                showFrameBorder = false,
                onSelectLayer = onSelectLayer
            )
        }
        // The picture fades out over the live work: alpha only, so nothing is drawn again per frame.
        var covering by remember { mutableStateOf(true) }
        LaunchedEffect(asset) { covering = asset == null }
        val alpha by animateFloatAsState(if (covering) 1f else 0f, tween(250), label = "oim-picture")
        if (alpha > 0f) Box(Modifier.matchParentSize().graphicsLayer { this.alpha = alpha }) { picture() }
        if (asset == null) {
            val opening = stringResource(R.string.opening_work)
            LinearProgressIndicator(
                color = MaterialTheme.colorScheme.onSurface,
                trackColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .offset(y = 3.dp)
                    .fillMaxWidth()
                    .height(3.dp)
                    .semantics { contentDescription = opening }
                    .testTag("oim_async_loading_box")
            )
        }
    }
}
