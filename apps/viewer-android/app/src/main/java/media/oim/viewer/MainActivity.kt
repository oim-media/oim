/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import media.oim.viewer.update.AppRelease
import media.oim.viewer.update.UpdateDialog
import media.oim.viewer.update.checkForUpdate
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import media.oim.viewer.ui.OimStudioViewModel
import media.oim.viewer.ui.screens.LibraryScreen
import media.oim.viewer.ui.screens.ViewerScreen
import media.oim.viewer.ui.theme.OimStudioTheme
import media.oim.sdk.OimSdk

class MainActivity : ComponentActivity() {

    private val studioViewModel: OimStudioViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleIncomingIntent(intent)
        setContent {
            val state by studioViewModel.uiState.collectAsStateWithLifecycle()
            var stageIsLight by remember { mutableStateOf(false) }
            OimStudioTheme(
                darkTheme = state.isDarkTheme,
                darkBarIcons = if (state.viewing) stageIsLight else !state.isDarkTheme
            ) {
                OimStudioApp(viewModel = studioViewModel, onStageIsLight = { stageIsLight = it })
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent?.action == Intent.ACTION_VIEW) {
            val uri: Uri? = intent.data
            if (uri != null) {
                studioViewModel.loadFromLocalUri(uri)
            }
        }
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        OimSdk.getInstance(applicationContext).trimMemory(level)
    }
}

@Composable
fun OimStudioApp(viewModel: OimStudioViewModel, onStageIsLight: (Boolean) -> Unit) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbarHostState = remember { SnackbarHostState() }

    val openDocumentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            viewModel.loadFromLocalUri(uri)
        }
    }

    val createDocumentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.CreateDocument("image/png")
    ) { uri ->
        if (uri != null) {
            viewModel.exportActiveOimToUri(uri)
        }
    }

    LaunchedEffect(state.errorMessage, state.statusBanner) {
        val message = state.errorMessage ?: state.statusBanner
        if (!message.isNullOrBlank()) {
            snackbarHostState.showSnackbar(message)
            viewModel.dismissBanner()
        }
    }

    val context = LocalContext.current
    val current = remember { context.packageManager.getPackageInfo(context.packageName, 0).versionName.orEmpty() }
    var update by remember { mutableStateOf<AppRelease?>(null) }
    LaunchedEffect(Unit) { update = checkForUpdate(current) }
    update?.let { UpdateDialog(it, current) { update = null } }

    BackHandler(enabled = state.viewing) { viewModel.closeViewer() }

    val openLocalFile = { openDocumentLauncher.launch(arrayOf("image/png", "application/octet-stream", "*/*")) }
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        // The home stays under the viewer: going back finds the gallery where it was.
        LibraryScreen(
            state = state,
            onRefreshLibrary = { viewModel.syncKeysAndRefreshLibrary() },
            onLoadMore = { viewModel.loadMoreLibrary() },
            onOpenLibraryItem = { viewModel.openLibraryItem(it) },
            onOpenRecent = { viewModel.openRecent(it) },
            onOpenLocalFile = openLocalFile,
            onLoadRemoteUrl = { viewModel.loadFromRemoteUrl(it) },
            onUpdateEndpoints = { base, catalog -> viewModel.updateEndpoints(base, catalog) },
            onSearchQueryChange = { viewModel.updateSearchQuery(it) },
            onSelectCategory = { viewModel.selectCategory(it) },
            onToggleTheme = { viewModel.toggleTheme() }
        )
        if (state.viewing) {
            ViewerScreen(
                state = state,
                onClose = { viewModel.closeViewer() },
                onOpenLocalFile = openLocalFile,
                onLoadRemoteUrl = { viewModel.loadFromRemoteUrl(it) },
                onExportOim = {
                    val name = state.activeAsset?.sourceLabel ?: "work"
                    createDocumentLauncher.launch(if (name.endsWith(".png")) name else "$name.oim.png")
                },
                onSelectLanguage = { viewModel.setLanguage(it) },
                onSelectPalette = { viewModel.setPalette(it) },
                onReplayAnimations = { viewModel.replayAnimations() },
                onSelectLayer = { viewModel.selectLayer(it) },
                onToggleLayerVisibility = { viewModel.toggleLayerVisibility(it) },
                onToggleGrid = { viewModel.togglePixelGrid() },
                onTogglePerformance = { viewModel.togglePerformance() },
                onToggleParallax = { viewModel.toggleParallax() },
                onOpenPage = { viewModel.openPage(it) },
                onRetryLoad = { viewModel.retryLastRequest() },
                onTogglePinCritical = { key, pin -> viewModel.togglePinCritical(key, pin) },
                onClearAllCaches = { viewModel.clearAllCaches() },
                onPicture = { key, picture -> viewModel.savePicture(key, picture) },
                onStageIsLight = onStageIsLight
            )
        }
        SnackbarHost(snackbarHostState, Modifier.align(Alignment.BottomCenter).windowInsetsPadding(WindowInsets.safeDrawing).padding(bottom = 72.dp))
    }
}
