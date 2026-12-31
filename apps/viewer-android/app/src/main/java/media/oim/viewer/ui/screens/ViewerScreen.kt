/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.viewer.ui.screens

import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.view.accessibility.AccessibilityManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudDownload
import androidx.compose.material.icons.outlined.DownloadDone
import androidx.compose.material.icons.outlined.DownloadForOffline
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.GppBad
import androidx.compose.material.icons.outlined.GppMaybe
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Replay
import androidx.compose.material.icons.outlined.SaveAlt
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import androidx.core.graphics.drawable.toBitmap
import androidx.core.graphics.scale
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import coil.compose.AsyncImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import media.oim.sdk.cache.OimCachePriority
import media.oim.sdk.model.OimLoadedAsset
import media.oim.sdk.model.SecurityStatus
import media.oim.sdk.ui.oimZoomGestures
import media.oim.sdk.ui.rememberOimZoomState
import media.oim.viewer.R
import media.oim.viewer.library.WorkRef
import media.oim.viewer.ui.DefaultStage
import media.oim.viewer.ui.OimAsyncPlayer
import media.oim.viewer.ui.OimStudioUiState
import media.oim.viewer.ui.StageColors
import media.oim.viewer.ui.StageTheme
import media.oim.viewer.ui.components.PackStrip
import media.oim.viewer.ui.components.UrlDialog
import media.oim.viewer.ui.components.thumbnailRequest
import media.oim.viewer.ui.edgeColor
import media.oim.viewer.ui.fitSize
import media.oim.viewer.ui.opensSideways
import media.oim.viewer.ui.paletteSwatch
import media.oim.viewer.ui.showsNoWork
import media.oim.viewer.ui.theme.SheetBarIcons
import java.io.File
import kotlin.math.min
import kotlin.math.roundToInt

private enum class Panel { LOOK, INFO }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ViewerScreen(
    state: OimStudioUiState,
    onClose: () -> Unit,
    onOpenLocalFile: () -> Unit,
    onLoadRemoteUrl: (String) -> Unit,
    onExportOim: () -> Unit,
    onSelectLanguage: (String) -> Unit,
    onSelectPalette: (String) -> Unit,
    onReplayAnimations: () -> Unit,
    onSelectLayer: (String?) -> Unit,
    onToggleLayerVisibility: (String) -> Unit,
    onToggleGrid: () -> Unit,
    onTogglePerformance: () -> Unit,
    onToggleParallax: () -> Unit,
    onOpenPage: (WorkRef) -> Unit,
    onRetryLoad: () -> Unit,
    onTogglePinCritical: (String, Boolean) -> Unit,
    onClearAllCaches: () -> Unit,
    onPicture: (String, android.graphics.Bitmap) -> Unit,
    onStageIsLight: (Boolean) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val work = state.opening ?: return
    val asset = state.activeAsset
    val doc = asset?.document
    // Without a trusted signature only the PNG shows: there is no language or palette to pick.
    val paintsLayers = asset?.verification?.status?.paintsLayers == true
    val languages = doc?.languages.orEmpty().takeIf { paintsLayers && it.size > 1 }.orEmpty()
    val palettes = doc?.palettes.orEmpty().takeIf { paintsLayers && it.size > 1 }.orEmpty()
    val palette = state.selectedPalette ?: doc?.defaultPalette

    var chromeVisible by rememberSaveable(work.key) { mutableStateOf(true) }
    var panel by rememberSaveable(work.key) { mutableStateOf<Panel?>(null) }
    var showMenu by remember { mutableStateOf(false) }
    var showUrlDialog by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    // The colour around the work is the colour of its own edge.
    var stage by remember(work.key) { mutableStateOf<Color?>(null) }
    var pictureAspect by remember(work.key) { mutableStateOf<Float?>(null) }
    val colors = StageColors(animateColorAsState(stage ?: DefaultStage, tween(250), label = "stage").value)
    LaunchedEffect(colors.isLight) { onStageIsLight(colors.isLight) }
    LaunchedEffect(asset) { withContext(Dispatchers.Default) { asset?.bitmap?.let { edgeColor(it) } }?.let { stage = it } }

    val aspect = doc?.canvas?.aspectRatio
        ?: asset?.bitmap?.let { it.width.toFloat() / it.height }
        ?: pictureAspect ?: work.aspect
    SidewaysWhenWide(aspect)

    // The finished work, drawn once a few seconds in: the picture of a file that has none, and the edge of another palette.
    val drawing = rememberGraphicsLayer()
    var recording by remember { mutableStateOf(false) }
    val zoom = rememberOimZoomState(work.key)
    LaunchedEffect(asset, palette) {
        if (asset == null || !paintsLayers) return@LaunchedEffect
        val repainted = palette != doc?.defaultPalette
        if (!repainted && work.isRemote && work.image != null) return@LaunchedEffect
        delay(if (repainted) 400 else 2500)
        if (zoom.scale > 1.01f) return@LaunchedEffect
        recording = true
        repeat(2) { withFrameNanos { } }
        val picture = runCatching { drawing.toImageBitmap().asAndroidBitmap() }.getOrNull()
        recording = false
        if (picture == null || picture.width < 2) return@LaunchedEffect
        if (repainted) {
            edgeColor(picture)?.let { stage = it }
        } else {
            onPicture(work.key, picture.copy(android.graphics.Bitmap.Config.ARGB_8888, false).let { it.scale(540, 540 * it.height / it.width) })
        }
    }

    // With a screen reader on, the controls stay: nothing on a bare work would say how to bring them back.
    val explores = remember { (context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager)?.isTouchExplorationEnabled == true }
    val chrome = chromeVisible || explores || state.loadState.showsNoWork

    StageTheme(colors) {
        CompositionLocalProvider(LocalContentColor provides colors.ink) {
            BoxWithConstraints(
                modifier = modifier
                    .fillMaxSize()
                    .background(colors.stage)
                    // Zoom listens on the whole screen: a zoomed picture covers the stage around the canvas.
                    .oimZoomGestures(zoom, tilt = state.parallaxEnabled)
                    .pointerInput(work.key) {
                        detectTapGestures(onTap = { if (panel != null) panel = null else chromeVisible = !chromeVisible }, onDoubleTap = { zoom.toggleZoom() })
                    }
            ) {
                val sideways = maxWidth > maxHeight
                HideStatusBar(sideways || !chrome)
                val density = LocalDensity.current
                val screenHeight = maxHeight.value
                val topInset = with(density) { WindowInsets.safeDrawing.getTop(this).toDp() }
                val room = if (sideways) maxWidth - SIDE_BAR * 2 else maxWidth
                val (w, h) = fitSize(aspect ?: 1f, room.value, maxHeight.value)

                // A panel lifts the work into what is left of the screen.
                var panelHeight by remember { mutableIntStateOf(0) }
                val left = maxHeight - topInset - 16.dp - with(density) { panelHeight.toDp() } - 48.dp
                val sidePanel = min(360f, maxWidth.value * 0.45f).dp
                val beside = panel != null && sideways
                val lifted = panel != null && !sideways && panelHeight > 0 && left > maxHeight * 0.3f
                val scale by animateFloatAsState(when { lifted -> min(1f, left.value / h); beside -> min(1f, (maxWidth - sidePanel - 32.dp).value / w); else -> 1f }, tween(300), label = "lift")
                val lift by animateFloatAsState(
                    if (lifted) (topInset + 8.dp + left / 2 - maxHeight / 2).value else 0f, tween(300), label = "lift-y"
                )

                val shift by animateFloatAsState(if (beside) -sidePanel.value / 2 else 0f, tween(300), label = "shift")

                if (state.loadState.showsNoWork) {
                    OimAsyncPlayer(
                        loadState = state.loadState, language = state.selectedLanguage, selectedPalette = null,
                        onRetry = onRetryLoad, onLeave = onClose, modifier = Modifier.align(Alignment.Center).widthIn(max = 480.dp)
                    )
                } else {
                    OimAsyncPlayer(
                        loadState = state.loadState,
                        language = state.selectedLanguage,
                        selectedPalette = palette,
                        hiddenLayerIds = state.hiddenLayerIds,
                        selectedLayerId = state.selectedLayerId,
                        showPixelGrid = state.showPixelGrid,
                        showPerformanceOverlay = state.showPerformance,
                        zoomState = zoom,
                        parallaxEnabled = state.parallaxEnabled,
                        replayTrigger = state.replayTrigger,
                        onSelectLayer = { id ->
                            // A layer that answers taps keeps its tap; only one with a text to read stays selected.
                            if (id == null && panel != null) panel = null
                            else if (id == null && state.selectedLayerId == null) chromeVisible = !chromeVisible
                            onSelectLayer(id?.takeIf { doc?.layers?.any { l -> l.id == it && l.detailContent.isNotEmpty() } == true })
                        },
                        picture = {
                            if (work.image != null) {
                                AsyncImage(
                                    model = remember(work.image) { thumbnailRequest(context, work.image) },
                                    contentDescription = work.label,
                                    contentScale = ContentScale.Fit,
                                    onSuccess = {
                                        val drawable = it.result.drawable
                                        if (drawable.intrinsicHeight > 0) pictureAspect = drawable.intrinsicWidth.toFloat() / drawable.intrinsicHeight
                                        if (stage == null) stage = runCatching { edgeColor(drawable.toBitmap()) }.getOrNull()
                                    },
                                    modifier = Modifier.fillMaxSize()
                                )
                            }
                        },
                        modifier = Modifier
                            .align(Alignment.Center)
                            .graphicsLayer {
                                scaleX = scale
                                scaleY = scale
                                translationX = shift.dp.toPx().roundToInt().toFloat()
                                // A whole pixel: between two, the edge of the work shows as a hairline.
                                translationY = lift.dp.toPx().roundToInt().toFloat()
                            }
                            .size(w.dp, h.dp)
                            .then(
                                if (recording) Modifier.drawWithContent {
                                    drawing.record { this@drawWithContent.drawContent() }
                                    drawLayer(drawing)
                                } else Modifier
                            )
                    )
                }

                val filled = overlaps(h, screenHeight, sideways, zoom.scale)
                val shield: @Composable () -> Unit = {
                    if (asset != null) {
                        StageButton(
                            shieldIcon(asset.verification.status), stringResource(infoTitle(asset.verification.status)),
                            filled, "security_status_banner"
                        ) { panel = Panel.INFO }
                    }
                }
                val share: @Composable () -> Unit = {
                    if (asset != null && !asset.verification.isRefused) {
                        StageButton(Icons.Outlined.Share, stringResource(R.string.share), filled, "viewer_share_button") {
                            scope.launch { shareWork(context, work, asset) }
                        }
                    }
                }
                val more: @Composable () -> Unit = {
                    Box {
                        StageButton(Icons.Outlined.MoreVert, stringResource(R.string.more_options), filled, "viewer_more_button") { showMenu = true }
                        DropdownMenu(expanded = showMenu, onDismissRequest = { showMenu = false }) {
                            MenuItem(Icons.Outlined.FolderOpen, R.string.open_file) { showMenu = false; onOpenLocalFile() }
                            MenuItem(Icons.Outlined.CloudDownload, R.string.open_from_url) { showMenu = false; showUrlDialog = true }
                            if (asset != null && !asset.verification.isRefused) {
                                MenuItem(Icons.Outlined.SaveAlt, R.string.save_oim_png) { showMenu = false; onExportOim() }
                                state.activeRequestKey?.let { key ->
                                    val kept = state.cacheStats?.entries?.any { it.key == key && it.priority == OimCachePriority.CRITICAL } == true
                                    MenuItem(
                                        if (kept) Icons.Outlined.DownloadDone else Icons.Outlined.DownloadForOffline,
                                        if (kept) R.string.unpin_offline else R.string.pin_offline
                                    ) { showMenu = false; onTogglePinCritical(key, !kept) }
                                }
                            }
                        }
                    }
                }
                val look: @Composable () -> Unit = {
                    if (palettes.isNotEmpty()) {
                        val label = stringResource(R.string.change_colors)
                        IconButton(onClick = { panel = Panel.LOOK }, modifier = Modifier.semantics { contentDescription = label }.testTag("viewer_palette_selector")) {
                            PaletteDot(paletteSwatch(palettes[palette].orEmpty()), colors.ink)
                        }
                    }
                }
                val replay: @Composable () -> Unit = {
                    StageButton(Icons.Outlined.Replay, stringResource(R.string.replay_animations), false, "replay_oim_button") { onReplayAnimations() }
                }

                AnimatedVisibility(chrome && panel == null, enter = fadeIn(), exit = fadeOut(), modifier = Modifier.fillMaxSize()) {
                    val back: @Composable () -> Unit = {
                        StageButton(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.back), filled, "viewer_back_button", onClose)
                    }
                    if (sideways) {
                        Row(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(horizontal = 8.dp)) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                                back()
                                PackStrip(state.pack, work.key, sideways = true, onOpenPage)
                            }
                            Spacer(Modifier.weight(1f))
                            Column(verticalArrangement = Arrangement.Center, modifier = Modifier.fillMaxHeight()) {
                                shield(); share(); more(); look()
                                if (languages.isNotEmpty()) {
                                    StageButton(Icons.Outlined.Language, stringResource(R.string.change_language), false, "viewer_language_selector") { panel = Panel.LOOK }
                                }
                                if (paintsLayers) replay()
                            }
                        }
                    } else {
                        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
                            Row(Modifier.fillMaxWidth().padding(8.dp)) {
                                back()
                                Spacer(Modifier.weight(1f))
                                shield(); share(); more()
                            }
                            Spacer(Modifier.weight(1f))
                            if (state.pack.isNotEmpty()) {
                                Surface(
                                    shape = RoundedCornerShape(16.dp), color = colors.panel, contentColor = colors.ink,
                                    modifier = Modifier.align(Alignment.CenterHorizontally).padding(bottom = 12.dp)
                                ) { PackStrip(state.pack, work.key, sideways = false, onOpenPage) }
                            }
                            if (paintsLayers) {
                                Surface(
                                    shape = CircleShape,
                                    color = colors.panel,
                                    contentColor = colors.ink,
                                    modifier = Modifier.align(Alignment.CenterHorizontally).padding(bottom = 12.dp)
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(4.dp)) {
                                        look()
                                        if (languages.isNotEmpty()) {
                                            val label = stringResource(R.string.change_language)
                                            Surface(
                                                onClick = { panel = Panel.LOOK }, shape = CircleShape, color = Color.Transparent, contentColor = colors.ink,
                                                modifier = Modifier.semantics { contentDescription = label }.testTag("viewer_language_selector")
                                            ) {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    modifier = Modifier.height(48.dp).padding(horizontal = 14.dp)
                                                ) {
                                                    Icon(Icons.Outlined.Language, contentDescription = null, modifier = Modifier.size(20.dp))
                                                    Text(state.selectedLanguage.uppercase(), style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold))
                                                }
                                            }
                                        }
                                        replay()
                                    }
                                }
                            }
                        }
                    }
                }

                if (panel != null && asset != null) {
                    val content: @Composable () -> Unit = {
                        if (panel == Panel.LOOK) {
                            LookPanel(palettes, palette, onSelectPalette, languages, state.selectedLanguage, onSelectLanguage)
                        } else {
                            InfoPanel(state, asset, onToggleLayerVisibility, onToggleGrid, onTogglePerformance, onToggleParallax, onClearAllCaches)
                        }
                    }
                    if (sideways) {
                        // From below it would cover the whole work: here it stands beside it.
                        BackHandler { panel = null }
                        Surface(color = colors.panel, contentColor = colors.ink, modifier = Modifier.align(Alignment.CenterEnd).fillMaxHeight().width(sidePanel)) {
                            Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical + WindowInsetsSides.End))) {
                                IconButton(onClick = { panel = null }, modifier = Modifier.align(Alignment.End).padding(4.dp).testTag("panel_close_button")) {
                                    Icon(Icons.Outlined.Close, contentDescription = stringResource(R.string.close))
                                }
                                content()
                            }
                        }
                    } else {
                        ModalBottomSheet(
                            onDismissRequest = { panel = null },
                            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                            containerColor = colors.panel,
                            contentColor = colors.ink,
                            scrimColor = Color.Transparent
                        ) {
                            SheetBarIcons(dark = colors.isLight)
                            Box(Modifier.onSizeChanged { panelHeight = it.height }) { content() }
                        }
                    }
                }
            }
        }
    }

    if (showUrlDialog) UrlDialog(onOpen = onLoadRemoteUrl, onDismiss = { showUrlDialog = false })
}

/** The buttons beside a sideways work. */
private val SIDE_BAR = 64.dp

/** True when the work reaches under the buttons, which then carry their own background. */
private fun overlaps(workHeight: Float, screenHeight: Float, sideways: Boolean, zoom: Float): Boolean =
    zoom > 1.01f || (!sideways && workHeight > screenHeight - 200f)

@Composable
private fun StageButton(icon: ImageVector, label: String, filled: Boolean, tag: String, onClick: () -> Unit) {
    IconButton(
        onClick = onClick,
        modifier = Modifier
            .padding(horizontal = if (filled) 3.dp else 0.dp)
            .clip(CircleShape)
            .background(if (filled) MaterialTheme.colorScheme.surface else Color.Transparent)
            .testTag(tag)
    ) { Icon(icon, contentDescription = label, tint = MaterialTheme.colorScheme.onSurface) }
}

@Composable
private fun MenuItem(icon: ImageVector, label: Int, onClick: () -> Unit) {
    DropdownMenuItem(
        text = { Text(stringResource(label), style = MaterialTheme.typography.bodyLarge) },
        leadingIcon = { Icon(icon, contentDescription = null) },
        onClick = onClick
    )
}

@Composable
private fun PaletteDot(colors: List<String>, ring: Color) {
    val fills = colors.map { swatchColor(it) }
    Canvas(Modifier.size(26.dp).clip(CircleShape)) {
        if (fills.isNotEmpty()) drawRect(fills.first())
        fills.getOrNull(1)?.let { drawRect(it, size = androidx.compose.ui.geometry.Size(size.width / 2, size.height)) }
        drawCircle(ring, radius = size.minDimension / 2 - 1.dp.toPx(), style = Stroke(2.dp.toPx()))
    }
}

/** A wide work turns the phone's screen while it is open. */
@Composable
private fun SidewaysWhenWide(aspect: Float?) {
    val activity = LocalActivity.current ?: return
    val sideways = opensSideways(aspect, LocalConfiguration.current.smallestScreenWidthDp)
    LaunchedEffect(aspect == null, sideways) {
        if (aspect != null) {
            activity.requestedOrientation = if (sideways) ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
    }
    DisposableEffect(Unit) { onDispose { activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED } }
}

@Composable
private fun HideStatusBar(hidden: Boolean) {
    val window = LocalActivity.current?.window ?: return
    val controller = remember(window) { WindowCompat.getInsetsController(window, window.decorView) }
    LaunchedEffect(hidden) {
        if (hidden) controller.hide(WindowInsetsCompat.Type.statusBars()) else controller.show(WindowInsetsCompat.Type.statusBars())
    }
    DisposableEffect(Unit) { onDispose { controller.show(WindowInsetsCompat.Type.statusBars()) } }
}

/** Shares the link of a work that is on the web, and the file itself of one that is not. */
private suspend fun shareWork(context: Context, work: WorkRef, asset: OimLoadedAsset) {
    val send = Intent(Intent.ACTION_SEND)
    val link = work.link ?: work.key.takeIf { work.isRemote }
    if (link != null) {
        send.setType("text/plain").putExtra(Intent.EXTRA_TEXT, link)
    } else {
        val file = withContext(Dispatchers.IO) {
            val dir = File(context.cacheDir, "shared").apply { deleteRecursively(); mkdirs() }
            val name = work.label.replace(Regex("[^\\p{L}\\p{N}._ -]"), "_").trimStart('.').ifBlank { "work.oim.png" }
            File(dir, name).apply { writeBytes(asset.rawBytes) }
        }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
        send.setType("image/png").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        send.clipData = android.content.ClipData.newRawUri(null, uri)
    }
    context.startActivity(Intent.createChooser(send, null))
}

private fun shieldIcon(status: SecurityStatus): ImageVector = when {
    status.isRefused -> Icons.Outlined.GppBad
    status == SecurityStatus.VERIFIED_TRUSTED || status == SecurityStatus.VERIFIED_SELF_SIGNED -> Icons.Outlined.VerifiedUser
    else -> Icons.Outlined.GppMaybe
}
