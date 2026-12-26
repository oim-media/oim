/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

import android.content.Context
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.IntrinsicMeasurable
import androidx.compose.ui.layout.IntrinsicMeasureScope
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasurePolicy
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import media.oim.sdk.OimSdk
import media.oim.sdk.model.OimLoadedAsset
import media.oim.sdk.network.OimLoadError
import media.oim.sdk.network.OimLoadState
import media.oim.sdk.network.OimRequest
import java.io.File
import kotlin.math.roundToInt

/**
 * Shows a `.oim` as [Image] shows a picture: say where the file is, and it is fetched, verified, kept and painted.
 *
 * Still by default, and then it costs what a picture costs: once painted, its layers are let go and one image stays.
 * With [interactive] it moves and answers taps.
 *
 * @param model where the file is: an `https://` address, a [Uri] (`content://`, `file://`, `file:///android_asset/…`),
 *   a [File], its bytes, or a raw resource (`R.raw.offer`). A file in another place is taken as unchanged for 6 hours.
 * @param contentDescription what a screen reader says, or null when it only decorates.
 * @param language the app's when null; a file that lacks it shows its own.
 * @param loading shown while the file arrives.
 * @param error shown when it cannot: no connection, not an `.oim`, or altered ([OimLoadError.SecurityRefused]).
 */
@Composable
fun OimImage(
    model: Any,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    alignment: Alignment = Alignment.Center,
    contentScale: ContentScale = ContentScale.Fit,
    interactive: Boolean = false,
    language: String? = null,
    palette: String? = null,
    loading: @Composable () -> Unit = {},
    error: @Composable (OimLoadError) -> Unit = {}
) {
    val context = LocalContext.current
    val sdk = remember(context) { OimSdk.getInstance(context) }
    val request = remember(model) { requestOf(context.applicationContext, model) }
    // Already in memory: there from the first frame, so a list scrolled back does not blink.
    var state by remember(request) {
        mutableStateOf<OimLoadState>(
            sdk.cacheManager.getFromMemory(request.key)?.let { OimLoadState.Success(it.asset, media.oim.sdk.cache.OimCacheSource.MEMORY_L1) }
                ?: OimLoadState.Idle
        )
    }
    LaunchedEffect(request) { if (state === OimLoadState.Idle) state = sdk.result(request) }

    val asset = when (val s = state) {
        is OimLoadState.Success -> s.asset
        is OimLoadState.DegradedFromCache -> s.asset
        is OimLoadState.Failure -> return Box(modifier) { error(s.error) }
        else -> return Box(modifier) { loading() }
    }
    if (asset.verification.isRefused) return Box(modifier) { error(OimLoadError.SecurityRefused(asset.verification)) }

    val configuration = LocalConfiguration.current
    @Suppress("DEPRECATION")
    val shownLanguage = language ?: configuration.locale.language
    val described = if (contentDescription == null) Modifier.clearAndSetSemantics { }
    else if (interactive) Modifier.semantics { this.contentDescription = contentDescription }
    else Modifier.clearAndSetSemantics { this.contentDescription = contentDescription; role = Role.Image }

    val png = if (asset.paintsPicture) asset.bitmap else null
    val canvas = if (asset.verification.status.paintsLayers) asset.document?.canvas else null
    val natural = Size((canvas?.width ?: png?.width ?: 4).coerceIn(1, MAX_SIDE).toFloat(), (canvas?.height ?: png?.height ?: 3).coerceIn(1, MAX_SIDE).toFloat())
    Layout(
        content = {
            if (interactive) Work(asset, shownLanguage, palette, still = false)
            else StillPicture(sdk, request.key, asset, shownLanguage, palette)
        },
        modifier = modifier.then(described).clipToBounds(),
        measurePolicy = remember(natural, contentScale, alignment) { PictureMeasurePolicy(natural, contentScale, alignment) }
    )
}

private fun requestOf(context: Context, model: Any): OimRequest {
    fun local(key: String, label: String, read: () -> ByteArray) = OimRequest(
        key = key, label = label, storeOnDisk = false,
        rawBytesProvider = { withContext(Dispatchers.IO) { read() } }
    )
    fun uri(uri: Uri) = local("local:$uri", uri.lastPathSegment ?: "local.oim.png") {
        val asset = uri.toString().substringAfter("file:///android_asset/", "")
        val stream = if (asset.isNotEmpty()) context.assets.open(Uri.decode(asset)) else context.contentResolver.openInputStream(uri)
        stream?.use { it.readBytes() } ?: throw IllegalStateException("Could not open $uri")
    }
    return when (model) {
        is String ->
            if (model.startsWith("http://") || model.startsWith("https://")) OimRequest(key = model, label = model.substringAfterLast('/'), remoteUrl = model)
            else uri(Uri.parse(model))
        is Uri -> if (model.scheme == "http" || model.scheme == "https") requestOf(context, model.toString()) else uri(model)
        // Its date too: a file written again is another one.
        is File -> local("file:${model.path}:${model.lastModified()}:${model.length()}", model.name) { model.readBytes() }
        is ByteArray -> local(OimSdk.bytesKey(model), "memory.oim.png") { model }
        is Int -> local("resource:$model", "resource.oim.png") { context.resources.openRawResource(model).use { it.readBytes() } }
        else -> throw IllegalArgumentException("OimImage cannot open a ${model::class.java.name}: give it an address, a Uri, a File, bytes or a raw resource")
    }
}

@Composable
private fun Work(asset: OimLoadedAsset, language: String, palette: String?, still: Boolean) {
    OimPlayerView(
        asset = asset,
        language = language,
        selectedPalette = palette,
        cornerRadius = 0.dp,
        showFrameBorder = false,
        parallaxEnabled = !still,
        disableAnimations = still,
        disableActions = still,
        // Its own, with no gestures on it: in a list a finger scrolls, it does not zoom.
        zoomState = rememberOimZoomState(asset.sourceLabel)
    )
}

// The file says its proportions, and Compose throws on a side it cannot pack into its constraints.
private const val MAX_SIDE = 32_000

/** Sizes the work as [Image] sizes a picture of [natural] dp. */
internal class PictureMeasurePolicy(val natural: Size, val scale: ContentScale, val alignment: Alignment) : MeasurePolicy {
    private val ratio = natural.width / natural.height

    private fun MeasureScope.box(c: Constraints): IntSize {
        if (c.hasFixedWidth && c.hasFixedHeight) return IntSize(c.maxWidth, c.maxHeight)
        val w = natural.width.dp.toPx()
        val h = natural.height.dp.toPx()
        // The largest up to its own size that the space allows, then what the space demands.
        val fit = minOf(1f, if (c.hasBoundedWidth) c.maxWidth / w else 1f, if (c.hasBoundedHeight) c.maxHeight / h else 1f)
        val width = when {
            c.hasFixedWidth -> c.maxWidth
            c.hasFixedHeight -> c.constrainWidthTo(c.maxHeight * ratio)
            else -> c.constrainWidthTo(w * fit)
        }
        val height = if (c.hasFixedHeight) c.maxHeight else (width / ratio).roundToInt().coerceIn(c.minHeight, c.maxHeight.coerceAtMost(maxOf(MAX_SIDE, c.minHeight)))
        return IntSize(width, height)
    }

    private fun Constraints.constrainWidthTo(w: Float) = w.roundToInt().coerceIn(minWidth, maxWidth.coerceAtMost(maxOf(MAX_SIDE, minWidth)))

    override fun MeasureScope.measure(measurables: List<Measurable>, constraints: Constraints): MeasureResult {
        val box = box(constraints)
        if (box.width == 0 || box.height == 0) return layout(box.width, box.height) {}
        val own = Size(natural.width.dp.toPx(), natural.height.dp.toPx())
        val factor = scale.computeScaleFactor(own, Size(box.width.toFloat(), box.height.toFloat()))
        val width = (own.width * factor.scaleX).roundToInt().coerceIn(1, MAX_SIDE)
        val height = (own.height * factor.scaleY).roundToInt().coerceIn(1, MAX_SIDE)
        // Stretched is the one that is not a scale of the whole work.
        val even = if (factor.scaleX == factor.scaleY) height else (width / ratio).roundToInt().coerceIn(1, MAX_SIDE)
        val work = measurables.first().measure(Constraints.fixed(width, even))
        val at = alignment.align(IntSize(width, height), box, layoutDirection)
        return layout(box.width, box.height) {
            if (even == height) work.place(at)
            else work.placeWithLayer(at) {
                transformOrigin = TransformOrigin(0f, 0f)
                scaleY = height.toFloat() / even
            }
        }
    }

    // Asked of the ratio, never of the work: it measures itself as it composes and cannot answer.
    override fun IntrinsicMeasureScope.minIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = widthFor(height)
    override fun IntrinsicMeasureScope.maxIntrinsicWidth(measurables: List<IntrinsicMeasurable>, height: Int) = widthFor(height)
    override fun IntrinsicMeasureScope.minIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) = heightFor(width)
    override fun IntrinsicMeasureScope.maxIntrinsicHeight(measurables: List<IntrinsicMeasurable>, width: Int) = heightFor(width)

    private fun IntrinsicMeasureScope.widthFor(height: Int) =
        if (height == Constraints.Infinity) natural.width.dp.roundToPx() else (height * ratio).roundToInt().coerceAtMost(MAX_SIDE)

    private fun IntrinsicMeasureScope.heightFor(width: Int) =
        if (width == Constraints.Infinity) natural.height.dp.roundToPx() else (width / ratio).roundToInt().coerceAtMost(MAX_SIDE)
}

/** A work on its way to being a picture: it is one when nothing in it is still arriving. */
@Stable
internal class StillWork {
    var waiting by mutableIntStateOf(0)
    var drawn by mutableStateOf(false)
    val ready get() = drawn && waiting == 0
}

internal val LocalStillWork = staticCompositionLocalOf<StillWork?> { null }

/** Holds the still work around it, if any, until [done] or until this leaves. */
@Composable
internal fun AwaitedByStillWork(done: Boolean) {
    val work = LocalStillWork.current ?: return
    DisposableEffect(work, done) {
        if (!done) work.waiting++
        onDispose { if (!done) work.waiting-- }
    }
}

// More than any phone's screen; a larger one would weigh more than the layers it replaces.
private const val MAX_PICTURE_PIXELS = 16 shl 20

/** Paints the work until all of it has arrived, then keeps only a picture of it. */
@Composable
private fun StillPicture(sdk: OimSdk, source: String, asset: OimLoadedAsset, language: String, palette: String?) {
    val dark = androidx.compose.foundation.isSystemInDarkTheme()
    BoxWithConstraints {
        val width = constraints.maxWidth
        val height = constraints.maxHeight
        // The signature too: the file under an address may change.
        val key = listOf(source, asset.verification.computedImageHash, asset.document?.security?.signature, language, palette, dark, width, height)
        var picture by remember(key) { mutableStateOf<ImageBitmap?>(sdk.pictures.get(key)) }
        picture?.let {
            Image(it, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
            return@BoxWithConstraints
        }
        val work = remember(key) { StillWork() }
        val layer = rememberGraphicsLayer()
        CompositionLocalProvider(LocalStillWork provides work) {
            Box(
                Modifier.fillMaxSize().drawWithContent {
                    layer.record { this@drawWithContent.drawContent() }
                    drawLayer(layer)
                    if (!work.drawn) work.drawn = true
                }
            ) { Work(asset, language, palette, still = true) }
        }
        LaunchedEffect(key) {
            if (width.toLong() * height > MAX_PICTURE_PIXELS) return@LaunchedEffect
            while (true) {
                // A list composes works it does not draw yet: those wait here until they come into view.
                snapshotFlow { work.ready }.first { it }
                // One frame to build what has just arrived, another to draw it.
                withFrameNanos { }
                withFrameNanos { }
                if (work.ready) break
            }
            // If the device cannot take the picture, the layers stay.
            val taken = runCatching { layer.toImageBitmap() }.getOrNull() ?: return@LaunchedEffect
            sdk.pictures.put(key, taken)
            picture = taken
        }
    }
}
