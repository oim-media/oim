/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Matrix as AndroidMatrix
import android.graphics.Paint as AndroidPaint
import android.graphics.Path as AndroidPath
import androidx.annotation.VisibleForTesting
import android.graphics.RectF
import android.graphics.Typeface
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import com.airbnb.lottie.compose.LottieAnimation
import com.airbnb.lottie.compose.LottieCompositionSpec
import com.airbnb.lottie.compose.LottieConstants
import com.airbnb.lottie.compose.rememberLottieComposition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Canvas as ComposeCanvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.asComposePath
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import android.animation.ValueAnimator
import androidx.compose.ui.text.style.TextMotion
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import media.oim.sdk.animation.GlitchRenderState
import media.oim.sdk.animation.KeyframeState
import media.oim.sdk.animation.OimKeyframeSampler
import media.oim.sdk.animation.OimTextAnimator
import media.oim.sdk.crypto.Base64Codec
import media.oim.sdk.crypto.OimCanonicalizerAndVerifier
import media.oim.sdk.model.OimShadow
import media.oim.sdk.model.OimAnimationKind
import media.oim.sdk.model.OimCornerRadii
import media.oim.sdk.model.OimFilterSpec
import media.oim.sdk.model.OimImageFill
import media.oim.sdk.model.OimLayer
import media.oim.sdk.model.OimLayerKind
import media.oim.sdk.model.OimLoadedAsset
import media.oim.sdk.model.OimReveal
import media.oim.sdk.model.OimSvgPathItem
import media.oim.sdk.model.OimTextAlign
import media.oim.sdk.model.OimTextMarkStyle
import media.oim.sdk.model.pngOnlyDocument
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.roundToInt
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.layout.layout
import kotlin.math.sin
import kotlin.math.sqrt
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.Easing
import androidx.compose.animation.slideIn
import androidx.compose.animation.slideOut
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.key
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.withStyle
import media.oim.sdk.animation.TextUnitFrame
import media.oim.sdk.animation.GroupMove
import media.oim.sdk.animation.OimStatesEngine
import media.oim.sdk.animation.StateMove
import media.oim.sdk.model.OimAnimationSpec
import media.oim.sdk.model.OimLayerStyle

private val OimCrimsonRefusal = Color(0xFFF43F5E)
private val OimAmberAccent = Color(0xFFF59E0B)

/**
 * Native Jetpack Compose OIM renderer (`:oim-sdk`).
 *
 * Supports:
 * - Aspect-ratio-locked 0..100 coordinate projection & `cqw` (container width) scaling
 * - Multilingual `content` resolution (`*`, requested lang, `en`, `es`, default)
 * - Named `palettes` & dynamic color role resolution
 * - Interactive `states.active` & `actions` (`show`, `hide`, `toggle`, `setText`, `play`) with `reveal`
 * - Keyframes & loop animation presets (`pulse`, `float`, `bounce`, `spin`, `glow`, text entrances)
 * - Vector `geoShape` & custom `svgPath` rendering + embedded `data:image/` slots
 * - Pinch-to-zoom, pan, double-tap reset, and optional gyro/touch parallax
 * - Hard `isRefused` security gate blocking tampered files, and the PNG alone without a trusted signature
 */
@Composable
fun OimPlayerView(
    asset: OimLoadedAsset,
    language: String,
    modifier: Modifier = Modifier,
    selectedPalette: String? = null,
    hiddenLayerIds: Set<String> = emptySet(),
    selectedLayerId: String? = null,
    showPixelGrid: Boolean = false,
    parallaxEnabled: Boolean = true,
    replayTrigger: Int = 0,
    cornerRadius: Dp = 20.dp,
    showFrameBorder: Boolean = true,
    /** As the web's `disable-animations`: looping keyframes hold their first frame; entrances still settle. */
    disableAnimations: Boolean = false,
    externalBlurDp: Dp = 0.dp,
    /** Debug: frame rate, frame time and stutters drawn over the player (see OimPerformanceOverlay). */
    showPerformanceOverlay: Boolean = false,
    /**
     * Zoom hoisted to the host, which then puts [oimZoomGestures] on its whole stage. Null: the
     * player keeps its own and listens on its canvas only.
     */
    zoomState: OimZoomState? = null,
    /** As the web's `disable-actions`: no layer answers a tap and page states do not run. For lists of thumbnails. */
    disableActions: Boolean = false,
    /** Fires named events into the file's page states (experimental `oim:states`). */
    statesController: OimStatesController? = null,
    /** Each page state entered, by name. */
    onState: (String) -> Unit = {},
    onSelectLayer: (String?) -> Unit = {}
) {
    val doc = remember(asset) {
        if (asset.verification.status.paintsLayers) asset.document
        else asset.bitmap?.let { pngOnlyDocument(it.width, it.height) }
    }
    val aspectRatio = doc?.canvas?.aspectRatio ?: (4f / 3f)

    // Read only when it is painted: reading it decodes it.
    val png = if (asset.paintsPicture) asset.bitmap else null
    if (asset.verification.isRefused || (png == null && asset.paintsPicture) || doc == null) {
        OimRefusedSecurityGate(
            reason = asset.verification.reason,
            computedHash = asset.verification.computedImageHash,
            declaredHash = asset.verification.declaredImageHash,
            modifier = modifier
                .fillMaxWidth()
                .aspectRatio(aspectRatio)
                .clip(RoundedCornerShape(20.dp))
        )
        return
    }
    // The reader's language only counts when the file has it: otherwise the file's first (as the web scene picks).
    @Suppress("NAME_SHADOWING")
    val language = remember(doc.languages, language) { documentLanguage(doc.languages, language) }

    val animatedExternalBlur by animateDpAsState(
        targetValue = externalBlurDp,
        animationSpec = tween(180),
        label = "oim_external_blur"
    )
    var previousLanguage by remember(asset.sourceLabel) { mutableStateOf(language) }
    val languageBlurAnim = remember { Animatable(0f) }
    LaunchedEffect(language) {
        if (previousLanguage != language) {
            previousLanguage = language
            languageBlurAnim.snapTo(0f)
            languageBlurAnim.animateTo(10f, animationSpec = tween(110))
            languageBlurAnim.animateTo(0f, animationSpec = tween(180))
        }
    }

    val context = LocalContext.current
    val prefersDark = isSystemInDarkTheme()
    val imageBitmap = remember(png) { png?.asImageBitmap() }
    val embeddedFonts = remember(doc.fonts) { OimFontLoader.resolveEmbeddedFonts(OimFontLoader.fontDir(context), doc.fonts) }
    val embeddedTypefaces = remember(doc.fonts) { OimFontLoader.resolveEmbeddedTypefaces(OimFontLoader.fontDir(context), doc.fonts) }
    val resolvedPalette = remember(doc.palettes, doc.defaultPalette, selectedPalette, prefersDark) {
        OimCanonicalizerAndVerifier.resolvePalette(
            palettes = doc.palettes,
            defaultPalette = doc.defaultPalette,
            requested = selectedPalette,
            prefersDark = prefersDark
        )?.second.orEmpty()
    }

    val docDescription = remember(doc.description, doc.title, language) {
        OimCanonicalizerAndVerifier.resolveContent(doc.description, language, doc.defaultLanguage).text
            .ifBlank {
                OimCanonicalizerAndVerifier.resolveContent(doc.title, language, doc.defaultLanguage).text
            }
    }

    // Interactive state engine for `states.active` & `actions`
    val activeSlotIds = remember(asset.sourceLabel, replayTrigger) { mutableStateMapOf<String, Boolean>() }
    val visibilityOverrides = remember(asset.sourceLabel, replayTrigger) { mutableStateMapOf<String, Boolean>() }
    val textOverrides = remember(asset.sourceLabel, replayTrigger) { mutableStateMapOf<String, String>() }
    val playCounters = remember(asset.sourceLabel, replayTrigger) { mutableStateMapOf<String, Int>() }

    val statesScope = rememberCoroutineScope()
    val latestOnState by rememberUpdatedState(onState)
    val latestStill by rememberUpdatedState(disableAnimations)
    val pageStates = remember(doc, asset.sourceLabel, replayTrigger, disableActions) {
        doc.pageStates?.takeIf { !disableActions }?.let { PageStatesRun(it, doc, statesScope, { latestStill }, { name -> latestOnState(name) }) }
    }
    DisposableEffect(statesController, pageStates) {
        statesController?.run = pageStates
        onDispose { if (statesController?.run === pageStates) statesController?.run = null }
    }
    DisposableEffect(pageStates) { onDispose { pageStates?.stop() } }

    // Zoom & pan state
    val zoom = zoomState ?: rememberOimZoomState(asset.sourceLabel)
    if (zoomState != null) LaunchedEffect(asset.sourceLabel) { zoom.reset() }
    var zoomScale by zoom::scale
    var panOffsetX by zoom::panX
    var panOffsetY by zoom::panY

    // Sensor & touch parallax (only active when doc actually defines parallax depth)
    val hasParallaxLayers = remember(doc.layers) {
        doc.layers.any { kotlin.math.abs(it.parallaxDepth) > 1e-4 }
    }
    val parallaxActive = parallaxEnabled && doc.parallax.enabled && hasParallaxLayers
    var sensorTiltX by remember { mutableFloatStateOf(0f) }
    var sensorTiltY by remember { mutableFloatStateOf(0f) }
    var touchTiltX by zoom::tiltX
    var touchTiltY by zoom::tiltY

    DisposableEffect(context, parallaxActive) {
        if (!parallaxActive) {
            sensorTiltX = 0f
            sensorTiltY = 0f
            return@DisposableEffect onDispose { }
        }
        val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        val gravitySensor = sensorManager?.getDefaultSensor(Sensor.TYPE_GRAVITY)
            ?: sensorManager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

        val listener = object : SensorEventListener {
            private var baselineGy = Float.NaN

            override fun onSensorChanged(event: SensorEvent) {
                val gx = (event.values[0] / 9.81f).coerceIn(-1f, 1f)
                val gy = (event.values[1] / 9.81f).coerceIn(-1f, 1f)
                if (baselineGy.isNaN()) baselineGy = gy
                val alpha = doc.parallax.smoothing.coerceIn(0.05f, 0.4f)
                sensorTiltX += (gx - sensorTiltX) * alpha
                sensorTiltY += ((gy - baselineGy).coerceIn(-1f, 1f) - sensorTiltY) * alpha
            }

            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
        }
        if (gravitySensor != null) {
            sensorManager?.registerListener(listener, gravitySensor, SensorManager.SENSOR_DELAY_GAME)
        }
        onDispose {
            sensorManager?.unregisterListener(listener)
        }
    }

    val effectiveTiltX by animateFloatAsState(
        targetValue = if (parallaxActive) {
            (sensorTiltX + touchTiltX).coerceIn(-1f, 1f)
        } else 0f,
        animationSpec = spring(stiffness = 180f, dampingRatio = 0.85f),
        label = "tilt_x"
    )
    val effectiveTiltY by animateFloatAsState(
        targetValue = if (parallaxActive) {
            (sensorTiltY + touchTiltY).coerceIn(-1f, 1f)
        } else 0f,
        animationSpec = spring(stiffness = 180f, dampingRatio = 0.85f),
        label = "tilt_y"
    )

    fun dispatchSlotInteraction(layer: OimLayer) {
        // A press on a group's child plays the group.
        (layer.groups.filter { it.animation.plays("press") }.map { it.id } + listOfNotNull(layer.id.takeIf { layer.animation.plays("press") }))
            .forEach { playCounters[it] = (playCounters[it] ?: 0) + 1 }
        val nextActive = !(activeSlotIds[layer.id] ?: false)
        activeSlotIds[layer.id] = nextActive
        val activeState = layer.states?.active
        if (activeState != null) {
            activeState.actions.forEach { action ->
                when (action.type) {
                    "show" -> visibilityOverrides[action.target] = true
                    "hide" -> visibilityOverrides[action.target] = false
                    "toggle" -> {
                        val current = visibilityOverrides[action.target]
                            ?: doc.layers.firstOrNull { it.id == action.target || it.name == action.target }?.style?.isVisible
                            ?: doc.layers.firstNotNullOfOrNull { l -> l.groups.firstOrNull { it.id == action.target || it.name == action.target }?.visible }
                            ?: true
                        visibilityOverrides[action.target] = !current
                    }
                    "setText" -> {
                        val text = action.values?.let { OimCanonicalizerAndVerifier.resolveContent(it, language, doc.defaultLanguage).text } ?: action.value
                        if (text != null) {
                            textOverrides[action.target] = text
                        }
                    }
                    "fire" -> action.value?.let { pageStates?.fire(it) }
                    "play" -> {
                        playCounters[action.target] = (playCounters[action.target] ?: 0) + 1
                    }
                }
            }
        }
        onSelectLayer(if (selectedLayerId == layer.id) null else layer.id)
    }

    val frameShape = RoundedCornerShape(cornerRadius)
    val frameBorderModifier = if (showFrameBorder) {
        Modifier.border(
            width = 1.dp,
            color = OimFrameOutline.copy(alpha = 0.65f),
            shape = frameShape
        )
    } else {
        Modifier
    }

    val clipFrameMod = if (cornerRadius > 0.dp) Modifier.clip(frameShape) else Modifier

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .aspectRatio(aspectRatio)
            .then(clipFrameMod)
            .then(frameBorderModifier)
            .semantics {
                if (docDescription.isNotBlank()) contentDescription = docDescription
            }
            .testTag("oim_player_canvas")
            .onSizeChanged { zoom.canvasSize = it }
            .then(if (zoomState == null) Modifier.oimZoomGestures(zoom, tilt = parallaxActive, overflowVertically = cornerRadius <= 0.dp) else Modifier)
            .pointerInput(asset.sourceLabel) {
                detectTapGestures(
                    onDoubleTap = if (zoomState == null) { _ -> zoom.toggleZoom() } else null,
                    onTap = {
                        onSelectLayer(null)
                    }
                )
            }
    ) {
        val canvasWidthPx = constraints.maxWidth.toFloat().coerceAtLeast(1f)
        val canvasHeightPx = constraints.maxHeight.toFloat().coerceAtLeast(1f)
        val density = LocalDensity.current
        val maxParallaxPx = canvasWidthPx * (doc.parallax.maxOffsetPercent / 100f)

        Box(
            modifier = Modifier
                .fillMaxSize()
                .then(if (animatedExternalBlur > 0.2.dp) Modifier.blur(animatedExternalBlur) else Modifier)
                .graphicsLayer {
                    scaleX = zoomScale
                    scaleY = zoomScale
                    translationX = panOffsetX
                    translationY = panOffsetY
                }
                // Inside the zoom: the canvas colour grows with the layers instead of staying put.
                .background(parseOimColor(doc.canvas.backgroundColorHex, resolvedPalette, Color(0xFF0E1015)))
                .clipToBounds()
        ) {
            // The canvas under the layers; a backdrop effect paints it again under its box.
            val paintBackground: @Composable () -> Unit = {
                doc.canvas.gradientFill?.let { grad ->
                    OimGradientBox(gradient = grad, palette = resolvedPalette, modifier = Modifier.fillMaxSize())
                }
                doc.canvas.patternFill?.let { pat ->
                    OimPatternCanvas(
                        pattern = pat,
                        palette = resolvedPalette,
                        canvasWidthPx = canvasWidthPx,
                        naturalWidth = doc.canvas.width,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                doc.canvas.generativeFill?.let { gen ->
                    OimGenerativeFillCanvas(
                        fill = gen,
                        boxWidthPx = doc.canvas.width.toFloat(),
                        boxHeightPx = doc.canvas.height.toFloat(),
                        palette = resolvedPalette,
                        modifier = Modifier.fillMaxSize()
                    )
                }
                // A picture fill sits above the canvas colour and gradient, as on the web (scene fills.ts).
                doc.canvas.imageFill?.let { fill ->
                    rememberPicture(fill.src, canvasWidthPx * fill.cropZoom, canvasHeightPx * fill.cropZoom)?.let {
                        Box(Modifier.fillMaxSize()) {
                            OimCroppedImage(
                                bitmap = it,
                                fill = fill,
                                contentDescription = null,
                                colorFilter = remember(fill.filters) { buildComposeColorFilter(fill.filters) },
                                blurSigmaPx = (fill.filters?.blurPx ?: 0f) * canvasWidthPx / doc.canvas.width.coerceAtLeast(1)
                            )
                        }
                    }
                }
                // A 2.0 poster is not part of the picture: the layers draw everything (ImageEngine's _posterFade).
                if (doc.pngIsBase && imageBitmap != null) Image(
                    bitmap = imageBitmap,
                    contentDescription = docDescription.ifBlank { null },
                    contentScale = ContentScale.FillBounds,
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            val bgScale = if (parallaxActive && (effectiveTiltX != 0f || effectiveTiltY != 0f)) 1.04f else 1f
                            scaleX = bgScale
                            scaleY = bgScale
                            translationX = -effectiveTiltX * maxParallaxPx * 0.35f
                            translationY = -effectiveTiltY * maxParallaxPx * 0.35f
                        }
                )
            }
            paintBackground()

            val langBlurDp = languageBlurAnim.value.dp
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .then(if (langBlurDp > 0.2.dp) Modifier.blur(langBlurDp) else Modifier)
            ) {
                val paintLayer: @Composable (OimLayer) -> Unit = paintLayer@{ layer ->
                        if (layer.style.maskMode == "window") {
                            OimWindowMask(layer, doc.canvas.width, doc.canvas.height, canvasWidthPx, canvasHeightPx, resolvedPalette)
                            return@paintLayer
                        }
                        val effectiveVisible = layer.isShown(visibilityOverrides)
                        val overrideText = textOverrides[layer.id]
                            ?: layer.name?.let { textOverrides[it] }
                        // The state's words go over the action's, which show once the state is left.
                        val stateWords = if (layer.hasWords) pageStates?.words(layer.id) else null
                        val resolvedText = overrideText.takeIf { stateWords == null } ?: OimCanonicalizerAndVerifier.resolveContent(
                            content = stateWords ?: layer.content,
                            requestedLang = language,
                            defaultLang = doc.defaultLanguage
                        ).text
                        val layerPlayCount = (playCounters[layer.id] ?: 0) +
                            (layer.name?.let { playCounters[it] } ?: 0) + replayTrigger

                        val stateMoves = pageStates?.takeIf { it.moves(layer) }
                        val stateShown = pageStates?.shown(layer) != false
                        val pressId = if (stateShown) pageStates?.pressTarget(layer) else null
                        val ownTap = !disableActions && stateShown && layer.takesTaps
                        AnimatedVisibility(
                            visible = effectiveVisible,
                            // No motion asked for: at once, as on the web.
                            enter = if (disableAnimations) EnterTransition.None else buildRevealEnter(layer.reveal, canvasWidthPx),
                            exit = if (disableAnimations) ExitTransition.None else buildRevealExit(layer.reveal, canvasWidthPx)
                        ) {
                            val isActive = activeSlotIds[layer.id] == true
                            val isSelected = selectedLayerId == layer.id
                            val activeSpec = if (isActive) layer.states?.active else null
                            val transitionMs = activeSpec?.transitionDurationMs ?: 220

                            val activeScale by animateFloatAsState(
                                targetValue = activeSpec?.scale?.let { normalizeScale(it) } ?: 1f,
                                animationSpec = tween(transitionMs),
                                label = "active_scale_${layer.id}"
                            )
                            val activeRotation by animateFloatAsState(
                                targetValue = activeSpec?.rotation?.toFloat() ?: 0f,
                                animationSpec = tween(transitionMs),
                                label = "active_rot_${layer.id}"
                            )
                            val activeAlpha by animateFloatAsState(
                                targetValue = activeSpec?.opacity?.let { (it / 100.0).toFloat() } ?: layer.opacity.toFloat(),
                                animationSpec = tween(transitionMs),
                                label = "active_alpha_${layer.id}"
                            )

                            val scaleFactor = canvasWidthPx / doc.canvas.width.coerceAtLeast(1).toFloat()
                            val screenPx = density.density / scaleFactor
                            val kfState = rememberMotion(layer.id, layer.animation, layerPlayCount, disableAnimations, screenPx)
                            // The groups around it, outermost first: each moves its children as one, around its own centre.
                            val groupMotions = layer.groups.filter { it.animation.keyframes.isNotEmpty() }.map { g ->
                                g to key(g.id) { rememberMotion(g.id, g.animation, (playCounters[g.id] ?: 0) + replayTrigger, disableAnimations, screenPx) }
                            }
                            // As on the web, an opacity the keyframes state takes the place of the layer's own.
                            val ownAlpha = when {
                                activeSpec?.opacity != null || !layer.animation.statesOpacity() && layer.groups.none { it.animation.statesOpacity() } -> activeAlpha
                                else -> layer.groups.fold(if (layer.animation.statesOpacity()) 1f else layer.ownOpacity.toFloat()) { a, g ->
                                    if (g.animation.statesOpacity()) a else a * g.opacity.toFloat()
                                }
                            }
                            val motionAlpha = groupMotions.fold(kfState.o) { a, (_, m) -> a * m.o }
                            val rawBlurPx = groupMotions.fold(layer.style.blurRadiusPx + kfState.b) { b, (_, m) -> b + m.b }.coerceAtLeast(0f)
                            val layerBlurSigmaPx = if (rawBlurPx > 0.2f) rawBlurPx * scaleFactor else 0f
                            val layerBlurDp = if (rawBlurPx > 0.2f) {
                                // CSS blur(): the length is the standard deviation.
                                with(density) { cssSigmaToBlurRadius(layerBlurSigmaPx).toDp() }
                            } else 0.dp
                            val handlesBlurInternally = isLayerBlurHandledInternally(layer)

                            val texturePicture = rememberTexturePicture(layer.style.texture?.image?.src)
                            val motionLoop = layer.motionLoop
                            // No motion asked for: the layer rests in its place (CANONICAL_SPEC_2 3.12).
                            val looping = motionLoop != null && motionLoop.speedPxSec > 0f && !disableAnimations
                            // [onTop]: the copy that takes the pointer, not one painted under it for its shadow.
                            val paintLayerInstance: @Composable (Float, Boolean, Boolean, OimLayer, Boolean) -> Unit = { copyOffset, mirrorCopy, dropShadow, painted, onTop ->
                                OimAnchoredLayerBox(
                                    xPercent = layer.x.toFloat(),
                                    yPercent = layer.y.toFloat(),
                                    anchorX = layer.anchorX.toFloat(),
                                    anchorY = layer.anchorY.toFloat(),
                                    canvasWidthPx = canvasWidthPx,
                                    canvasHeightPx = canvasHeightPx,
                                    boxWidthPx = (layer.widthDim as? media.oim.sdk.model.OimDimension.Px)?.resolvePx(canvasWidthPx, canvasHeightPx, doc.canvas.width, isHorizontal = true)?.roundToInt(),
                                    boxHeightPx = (layer.heightDim as? media.oim.sdk.model.OimDimension.Px)?.resolvePx(canvasWidthPx, canvasHeightPx, doc.canvas.height, isHorizontal = false)?.roundToInt()
                                ) {
                                    Box(
                                        modifier = Modifier
                                            // shortcut: a backdrop filter keeps its place and a mask does not move with a state; carry the state into their shapes if a file needs it.
                                            .then(stateMoves?.let { run ->
                                                Modifier.graphicsLayer {
                                                    val m = run.move(
                                                        layer,
                                                        Offset(
                                                            layer.x.toFloat() / 100f * canvasWidthPx + size.width * (0.5f - layer.anchorX.toFloat()),
                                                            layer.y.toFloat() / 100f * canvasHeightPx + size.height * (0.5f - layer.anchorY.toFloat())
                                                        ),
                                                        scaleFactor
                                                    )
                                                    translationX = m.x
                                                    translationY = m.y
                                                    scaleX = m.scale
                                                    scaleY = m.scale
                                                    rotationZ = m.rotation
                                                    alpha = if (stateShown) 1f else 0f
                                                }
                                            } ?: Modifier)
                                            .then(if (groupMotions.isEmpty()) Modifier else Modifier.graphicsLayer {
                                                val m = OimStatesEngine.compose(
                                                    layer.x.toFloat() / 100f * canvasWidthPx + size.width * (0.5f - layer.anchorX.toFloat()),
                                                    layer.y.toFloat() / 100f * canvasHeightPx + size.height * (0.5f - layer.anchorY.toFloat()),
                                                    StateMove(),
                                                    layer.groups.sumOf { it.rotationDeg }.toFloat(),
                                                    groupMotions.asReversed().map { (g, k) ->
                                                        GroupMove(
                                                            g.centerX.toFloat() * scaleFactor, g.centerY.toFloat() * scaleFactor,
                                                            layer.groups.takeWhile { it !== g }.sumOf { it.rotationDeg }.toFloat(),
                                                            StateMove(k.x * scaleFactor, k.y * scaleFactor, k.s, k.r)
                                                        )
                                                    }
                                                )
                                                translationX = m.x
                                                translationY = m.y
                                                scaleX = m.scale
                                                scaleY = m.scale
                                                rotationZ = m.rotation
                                            })
                                            .then(
                                                if (layerBlurDp > 0.2.dp && !handlesBlurInternally) {
                                                    Modifier.blur(radius = layerBlurDp, edgeTreatment = BlurredEdgeTreatment.Unbounded)
                                                } else Modifier
                                            )
                                            .graphicsLayer {
                                                // A vertical loop moves and mirrors its copies along Y.
                                                val alongY = layer.motionLoop?.vertical == true
                                                val flipScaleX = (if (layer.style.flipX) -1f else 1f) * (if (mirrorCopy && !alongY) -1f else 1f)
                                                val flipScaleY = (if (layer.style.flipY) -1f else 1f) * (if (mirrorCopy && alongY) -1f else 1f)
                                                val zoomBy = activeScale * kfState.s
                                                val turn = layer.rotationDeg.toFloat() + activeRotation + kfState.r
                                                // The loop runs inside the layer's own turn, flip and scale, like the web's track.
                                                val along = copyOffset * zoomBy * (if (if (alongY) layer.style.flipY else layer.style.flipX) -1f else 1f)
                                                val heading = Math.toRadians(turn.toDouble() + if (alongY) 90.0 else 0.0)
                                                translationX = along * kotlin.math.cos(heading).toFloat() +
                                                    (effectiveTiltX * maxParallaxPx * layer.parallaxDepth.toFloat()) +
                                                    (kfState.x * scaleFactor)
                                                translationY = along * kotlin.math.sin(heading).toFloat() +
                                                    (effectiveTiltY * maxParallaxPx * layer.parallaxDepth.toFloat()) +
                                                    (kfState.y * scaleFactor)
                                                scaleX = flipScaleX * zoomBy
                                                scaleY = flipScaleY * zoomBy
                                                rotationZ = turn
                                                alpha = ((stateMoves?.opacity(layer) ?: ownAlpha) * motionAlpha).coerceIn(0f, 1f)
                                                if (layerAlphaClipsItsBlur(handlesBlurInternally, layerBlurSigmaPx)) {
                                                    compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.ModulateAlpha
                                                }
                                            }
                                            .then(if (looping) Modifier.clip(loopTrackShape(layer.motionLoop?.vertical == true, if (mirrorCopy) -copyOffset else copyOffset)) else Modifier)
                                            // Inside the layer's rotation and motion: a tap falls on the drawn figure.
                                            .then(pageStates?.takeIf { stateShown && onTop }?.hoverModifier(layer) ?: Modifier)
                                            .then(
                                                // A layer with its own tap presses the state from there: the inner one would take it.
                                                if (pressId == null || !onTop || ownTap && layer.kind != OimLayerKind.LOTTIE) Modifier
                                                // One button for the whole group: its box. Its children only pass on the tap.
                                                else if (pressId != layer.id) Modifier.pointerInput(pageStates, pressId) { detectTapGestures { pageStates?.fire("press", pressId) } }
                                                else Modifier
                                                    .then(if (layer.isGroupBox) Modifier.semantics { contentDescription = groupLabel(doc, layer.id, language, pageStates) } else Modifier)
                                                    .clickable(interactionSource = null, indication = null, role = Role.Button) { pageStates?.fire("press", pressId) }
                                            )
                                            .then(with(OimTextures) {
                                                Modifier.oimTexture(
                                                    effect = layer.style.texture,
                                                    color = layer.style.texture?.let {
                                                        resolveSlotColor(it.colorRole, it.colorHex, resolvedPalette, Color.White)
                                                    } ?: Color.White,
                                                    tileScale = scaleFactor,
                                                    isText = layer.kind == OimLayerKind.TEXT,
                                                    picture = texturePicture
                                                )
                                            })
                                    ) {
                                        if (layer.isGroupBox) {
                                            with(density) { Spacer(
                                                Modifier.size(
                                                    (layer.widthDim?.resolvePx(canvasWidthPx, canvasHeightPx, doc.canvas.width, isHorizontal = true) ?: 0f).toDp(),
                                                    (layer.heightDim?.resolvePx(canvasWidthPx, canvasHeightPx, doc.canvas.height, isHorizontal = false) ?: 0f).toDp()
                                                )
                                            ) }
                                        } else OimLayerNode(
                                            layer = painted,
                                            resolvedText = resolvedText,
                                            language = language,
                                            defaultLang = doc.defaultLanguage,
                                            palette = resolvedPalette,
                                            naturalWidth = doc.canvas.width,
                                            naturalHeight = doc.canvas.height,
                                            canvasWidthPx = canvasWidthPx,
                                            canvasHeightPx = canvasHeightPx,
                                            fontScaleOverride = density.fontScale,
                                            embeddedFonts = embeddedFonts,
                                            embeddedTypefaces = embeddedTypefaces,
                                            isSelected = isSelected,
                                            showDebugOutline = showPixelGrid,
                                            playTrigger = layerPlayCount,
                                            disableAnimations = disableAnimations,
                                            onTap = {
                                                dispatchSlotInteraction(layer)
                                                pressId?.let { pageStates?.fire("press", it) }
                                            },
                                            tappable = ownTap && onTop,
                                            tapRole = pressId?.let { Role.Button },
                                            dropShadow = dropShadow,
                                            layerBlurSigmaPx = layerBlurSigmaPx,
                                            trimStart = kfState.ts ?: layer.style.trimStart,
                                            trimEnd = kfState.te ?: layer.style.trimEnd
                                        )
                                    }
                                }
                            }

                            val shown = stateMoves?.painted(layer, resolvedPalette) ?: layer
                            if (motionLoop != null && looping) {
                                // parallaxCss.ts: a lap moves one piece (the layer's width, or its height in a vertical loop) at speedPxSec, with no ceiling.
                                val share = (((if (motionLoop.vertical) layer.height else layer.width) ?: 100.0) / 100.0).toFloat()
                                val pieceNaturalPx = share.coerceAtLeast(if (motionLoop.vertical) 0.01f else 0.1f) * (if (motionLoop.vertical) doc.canvas.height else doc.canvas.width)
                                val periodMs = (pieceNaturalPx / motionLoop.speedPxSec * 1000f)
                                    .coerceIn(16f, Int.MAX_VALUE.toFloat()).toInt()
                                val inf = rememberInfiniteTransition(label = "oim_loop_scroll_${layer.id}")
                                val progress by inf.animateFloat(
                                    initialValue = 0f,
                                    targetValue = 1f,
                                    animationSpec = infiniteRepeatable(
                                        animation = tween(durationMillis = periodMs, easing = LinearEasing),
                                        repeatMode = RepeatMode.Restart
                                    ),
                                    label = "loop_scroll_progress"
                                )
                                val tile = share.coerceAtLeast(if (motionLoop.vertical) 0.01f else 0.1f) * (if (motionLoop.vertical) canvasHeightPx else canvasWidthPx)
                                // Whole pixels, and the copies overlap by one: at a fractional offset each copy
                                // half-covers the pixel where they meet, which then shows as a light seam.
                                val shift = (progress * tile).roundToInt().toFloat()
                                val baseShift = if (motionLoop.forward) shift else -shift
                                val step = tile.roundToInt() - 1f
                                val adjacentOffset = if (motionLoop.forward) -step else step

                                Box(modifier = Modifier.fillMaxSize()) {
                                    // Each copy's shadow spills onto its neighbour and draws a line where they meet;
                                    // a second pass without shadows repaints the pictures over it.
                                    val passes = if (layer.style.shadowEnabled) listOf(true, false) else listOf(true)
                                    for (dropShadow in passes) for (copyIdx in 0..1) {
                                        val mirrorCopy = motionLoop.mirror && copyIdx == 1
                                        val copyOffset = baseShift + (if (copyIdx == 1) adjacentOffset else 0f)
                                        paintLayerInstance(copyOffset, mirrorCopy, dropShadow, shown, dropShadow == passes.last())
                                    }
                                }
                            } else {
                                // Back to front, like CSS: the last shadow is painted first.
                                // shortcut: each extra shadow repaints the layer, so a translucent layer darkens; draw shadow-only passes if a file shows it.
                                for (s in layer.style.extraShadows.asReversed()) paintLayerInstance(0f, false, true, shown.withShadow(s), false)
                                paintLayerInstance(0f, false, true, shown, true)
                            }
                        }
                }
                // A cutout mask clips every layer painted before it (CANONICAL_SPEC_2 3.11).
                val visibleLayers = doc.layers
                    .filterNot { it.id in hiddenLayerIds }
                    .filter { it.showsIn(language) }
                val cut = visibleLayers.indexOfLast { it.style.maskMode == "cutout" }
                if (cut >= 0) {
                    val cutShape = remember(visibleLayers[cut], doc.canvas.width, doc.canvas.height) { cutoutShape(visibleLayers[cut], doc.canvas.width, doc.canvas.height) }
                    val featherPx = visibleLayers[cut].style.maskFeather * canvasWidthPx / doc.canvas.width.coerceAtLeast(1)
                    val cutModifier = if (featherPx > 0f) {
                        Modifier.featheredCutout(visibleLayers[cut], doc.canvas.width, doc.canvas.height, featherPx)
                    } else Modifier.clip(cutShape)
                    Box(Modifier.fillMaxSize().then(cutModifier)) {
                        visibleLayers.take(cut).forEach { paintLayer(it) }
                    }
                }
                visibleLayers.withIndex().drop(cut + 1).forEach { (i, layer) ->
                    val backdropMatrix = remember(layer.style.backdropPreset, layer.style.backdropColors) {
                        if (layer.style.backdropPreset == "duotone") duotoneMatrix() else layer.style.backdropColors?.let { cssFilterMatrix(mediaFilterCss(it)) }
                    }
                    val backdropBlurPx = (layer.style.backdropBlur * canvasWidthPx / doc.canvas.width.coerceAtLeast(1)).toFloat()
                    if (backdropMatrix != null || backdropBlurPx > 0f) {
                        val backdropShape = remember(layer, doc.canvas.width, doc.canvas.height) { boxShape(layer, doc.canvas.width, doc.canvas.height) }
                        val density = LocalDensity.current
                        // A backdrop filters what lies under its figure: paint that again, blurred, filtered and clipped,
                        // as strong as the layer is opaque.
                        // shortcut: the opacity of the file, not the one a state or an animation gives; carry it here if a file shows it.
                        Box(Modifier.fillMaxSize().alpha(layer.opacity.toFloat().coerceIn(0f, 1f)).clip(backdropShape).then(backdropMatrix?.let { Modifier.colorMatrixLayer(it) } ?: Modifier)) {
                            Box(Modifier.fillMaxSize().then(if (backdropBlurPx > 0f) Modifier.blur(with(density) { cssSigmaToBlurRadius(backdropBlurPx).toDp() }, BlurredEdgeTreatment.Unbounded) else Modifier)) {
                                paintBackground()
                                visibleLayers.take(i).forEach { paintLayer(it) }
                            }
                        }
                    }
                    val blend = layer.style.blendMode?.let { CSS_BLEND_MODES[it] }
                    if (blend == null) paintLayer(layer)
                    else Box(Modifier.fillMaxSize().blendLayer(blend)) { paintLayer(layer) }
                }
            }

            if (showPixelGrid) {
                OimPixelPerfectGridOverlay(
                    layers = doc.layers.filterNot { it.id in hiddenLayerIds },
                    modifier = Modifier.fillMaxSize()
                )
            }
        }
        if (showPerformanceOverlay) {
            OimPerformanceOverlay(layerCount = doc.layers.size, modifier = Modifier.align(Alignment.TopStart))
        }

        val selectedLayer = doc.layers.firstOrNull { it.id == selectedLayerId && it.detailContent.isNotEmpty() }
        AnimatedVisibility(
            visible = selectedLayer != null,
            enter = fadeIn(tween(180)) + scaleIn(initialScale = 0.94f, animationSpec = tween(180)),
            exit = fadeOut(tween(150)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(12.dp)
        ) {
            if (selectedLayer != null) {
                val titleText = OimCanonicalizerAndVerifier.resolveContent(
                    selectedLayer.content, language, doc.defaultLanguage
                ).text
                val detailText = OimCanonicalizerAndVerifier.resolveContent(
                    selectedLayer.detailContent, language, doc.defaultLanguage
                ).text
                val accent = parseOimColor(selectedLayer.accentColorHex, resolvedPalette, OimAmberAccent)

                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = Color(0xEB0E1015),
                    border = BorderStroke(1.dp, accent.copy(alpha = 0.7f)),
                    tonalElevation = 6.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("oim_hotspot_detail_card")
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(CircleShape)
                                .background(accent)
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            if (titleText.isNotBlank()) {
                                Text(
                                    text = titleText,
                                    style = OimType.titleSmall,
                                    color = accent
                                )
                                Spacer(modifier = Modifier.height(2.dp))
                            }
                            Text(
                                text = detailText,
                                style = OimType.bodySmall,
                                color = Color(0xFFE5E7EB)
                            )
                        }
                        IconButton(
                            onClick = { onSelectLayer(null) },
                            modifier = Modifier
                                .size(36.dp)
                                .testTag("oim_close_detail_button")
                        ) {
                            Icon(
                                imageVector = OimIcons.Close,
                                contentDescription = "Close layer detail",
                                tint = Color(0xFF9CA3AF),
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }
                }
            }
        }

        if (zoomScale > 1.05f) {
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = Color(0xCC0E1015),
                border = BorderStroke(1.dp, Color.White.copy(alpha = 0.35f)),
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(10.dp)
                    .clickable {
                        zoomScale = 1f
                        panOffsetX = 0f
                        panOffsetY = 0f
                    }
                    .testTag("oim_zoom_reset_pill")
            ) {
                Text(
                    text = String.format("%.1fx · 2x tap reset", zoomScale),
                    style = OimType.labelSmall,
                    color = Color.White,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                )
            }
        }
    }
}

private fun normalizeScale(rawScale: Double): Float {
    // Mirrors core `escalaComoFactor`: <= 10 is already a factor (e.g., 1.05), > 10 is percentage (e.g., 105)
    return if (rawScale <= 10.0) rawScale.toFloat() else (rawScale / 100.0).toFloat()
}

/** Core `revealTiming`: the layer's own reveal, or 300 ms in and 250 ms out. */
private fun <T> revealTween(reveal: OimReveal?, entering: Boolean) = tween<T>(
    durationMillis = reveal?.durationMs ?: if (entering) 300 else 250,
    delayMillis = reveal?.delayMs ?: 0,
    easing = Easing { p ->
        val named = reveal?.easingKeyword ?: if (reveal == null) "ease" else "ease-out"
        OimKeyframeSampler.easeProgress(named, reveal?.cubicBezier, p)
    }
)

/** How far a slide starts from its place: 4 % of the canvas width, to the side [effect] names. */
private fun revealStep(effect: String?, canvasWidthPx: Float): IntOffset {
    val step = (canvasWidthPx * 0.04f).roundToInt()
    return when (effect) {
        "slide-up" -> IntOffset(0, step)
        "slide-down" -> IntOffset(0, -step)
        "slide-left" -> IntOffset(step, 0)
        "slide-right" -> IntOffset(-step, 0)
        else -> IntOffset.Zero
    }
}

private fun buildRevealEnter(reveal: OimReveal?, canvasWidthPx: Float): EnterTransition {
    val step = revealStep(reveal?.effect, canvasWidthPx)
    val fade = fadeIn(revealTween(reveal, true))
    return when {
        step != IntOffset.Zero -> fade + slideIn(revealTween(reveal, true)) { step }
        reveal?.effect == "scale" -> fade + scaleIn(revealTween(reveal, true), initialScale = 0.92f)
        else -> fade
    }
}

private fun buildRevealExit(reveal: OimReveal?, canvasWidthPx: Float): ExitTransition {
    val step = revealStep(reveal?.effect, canvasWidthPx)
    val fade = fadeOut(revealTween(reveal, false))
    return when {
        step != IntOffset.Zero -> fade + slideOut(revealTween(reveal, false)) { step }
        reveal?.effect == "scale" -> fade + scaleOut(revealTween(reveal, false), targetScale = 0.92f)
        else -> fade
    }
}

private val RESTING = KeyframeState(0f, 0f, 0f, 1f, 1f, 0f)

private fun OimAnimationSpec.statesOpacity(): Boolean =
    keyframes.any { it.o != null } || then?.statesOpacity() == true || onAction?.statesOpacity() == true

/** The named loops move in screen pixels: [k] turns one into canvas pixels, like every other keyframe. */
private fun OimAnimationSpec.inCanvasPx(k: Float): OimAnimationSpec =
    copy(keyframes = if (kind == OimAnimationKind.NONE) keyframes else keyframes.map { it.copy(y = it.y?.times(k)) }, then = then?.inCanvasPx(k))

/** A layer's or a group's movement now: what it does on its own, and on top of it what an action plays. */
@Composable
private fun rememberMotion(id: String, spec: OimAnimationSpec, playTrigger: Int, disableAnimations: Boolean, screenPx: Float): KeyframeState {
    val own = remember(spec, screenPx) { spec.inCanvasPx(screenPx) }
    val a = rememberKeyframeState(id, own, playTrigger, disableAnimations)
    val b = spec.onAction?.let { rememberKeyframeState("$id:action", it, playTrigger, disableAnimations) } ?: return a
    return KeyframeState(a.x + b.x, a.y + b.y, a.r + b.r, a.s * b.s, a.o * b.o, a.b + b.b, b.ts ?: a.ts, b.te ?: a.te)
}

@Composable
private fun rememberKeyframeState(id: String, spec: OimAnimationSpec, playTrigger: Int, disableAnimations: Boolean): KeyframeState {
    if (spec.keyframes.isEmpty()) return RESTING
    // No motion asked for: a loop rests and an entrance is already over.
    val still = disableAnimations
    val then = spec.then

    val durationSec = (spec.durationMs / 1000.0).coerceAtLeast(0.05)
    var state by remember(id, spec, still) {
        mutableStateOf(
            when {
                !still || spec.trigger == "action" -> OimKeyframeSampler.sample(spec, 0.0)
                // A loop that fades in would stay invisible at its first frame.
                spec.loop -> OimKeyframeSampler.sampleKeyframes(spec.keyframes, durationSec, OimKeyframeSampler.restTime(spec.keyframes))
                else -> OimKeyframeSampler.sample(spec, durationSec)
            }
        )
    }
    // Where the animation is now, so a second play can take it back from there.
    val lastT = remember(id, spec) { doubleArrayOf(0.0) }

    LaunchedEffect(id, spec, playTrigger, still) {
        if (still || (spec.trigger == "action" && playTrigger == 0)) return@LaunchedEffect
        // Every second play undoes the first, as the web's toggle: once runs back, forever eases to rest.
        if (spec.trigger == "action" && playTrigger % 2 == 0) {
            val from = lastT[0]
            val undoSec = if (spec.loop) minOf(0.3, from) else from
            var start = -1L
            var done = false
            while (!done) {
                withFrameNanos { frameNanos ->
                    if (start < 0L) start = frameNanos
                    val t = undoTime(from, (frameNanos - start) / 1_000_000_000.0, undoSec)
                    state = OimKeyframeSampler.sample(spec, t)
                    lastT[0] = t
                    done = t <= 0.0
                }
            }
            return@LaunchedEffect
        }
        val delayNs = spec.delayMs.toLong() * 1_000_000L
        var startNanos = -1L
        var finished = false
        while (!finished) {
            withFrameNanos { frameNanos ->
                if (startNanos < 0L) startNanos = frameNanos
                val elapsedAfterDelayNs = (frameNanos - startNanos - delayNs).coerceAtLeast(0L)
                val elapsedSec = elapsedAfterDelayNs / 1_000_000_000.0
                if (then != null) {
                    val entrance = OimKeyframeSampler.sample(spec, elapsedSec)
                    state = OimKeyframeSampler.overlayLoop(entrance, then, (frameNanos - startNanos) / 1_000_000_000.0)
                } else if (!spec.loop && elapsedSec >= durationSec) {
                    state = OimKeyframeSampler.sample(spec, durationSec)
                    lastT[0] = durationSec
                    finished = true
                } else {
                    val t = if (spec.loop) elapsedSec % durationSec else elapsedSec
                    state = OimKeyframeSampler.sample(spec, t)
                    lastT[0] = t
                }
            }
        }
    }
    return state
}

/** The time of an undo [elapsedSec] into it: from [fromSec] back to 0 over [undoSec]. */
internal fun undoTime(fromSec: Double, elapsedSec: Double, undoSec: Double): Double =
    if (undoSec <= 0.0) 0.0 else maxOf(0.0, fromSec * (1 - elapsedSec / undoSec))

@Composable
private fun OimAnchoredLayerBox(
    xPercent: Float,
    yPercent: Float,
    anchorX: Float,
    anchorY: Float,
    canvasWidthPx: Float,
    canvasHeightPx: Float,
    boxWidthPx: Int? = null,
    boxHeightPx: Int? = null,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    Layout(
        content = content,
        modifier = modifier
    ) { measurables, constraints ->
        // A layer may be larger than the canvas (a halo 1600 wide on 1080): capped at the canvas it shrank and moved.
        val looseConstraints = constraints.copy(
            minWidth = 0,
            minHeight = 0,
            maxWidth = maxOf(constraints.maxWidth, boxWidthPx ?: 0),
            maxHeight = maxOf(constraints.maxHeight, boxHeightPx ?: 0)
        )
        val placeables = measurables.map { it.measure(looseConstraints) }
        layout(constraints.maxWidth, constraints.maxHeight) {
            placeables.forEach { placeable ->
                val rawX = (xPercent / 100f) * canvasWidthPx - (placeable.width * anchorX)
                val rawY = (yPercent / 100f) * canvasHeightPx - (placeable.height * anchorY)
                placeable.placeRelative(
                    IntOffset(rawX.roundToInt(), rawY.roundToInt())
                )
            }
        }
    }
}

@Composable
private fun OimLayerNode(
    layer: OimLayer,
    resolvedText: String,
    language: String,
    defaultLang: String,
    palette: Map<String, String>,
    naturalWidth: Int,
    naturalHeight: Int,
    canvasWidthPx: Float,
    canvasHeightPx: Float,
    fontScaleOverride: Float,
    embeddedFonts: Map<String, List<Pair<Int, FontFamily>>>,
    embeddedTypefaces: Map<String, List<Pair<Int, Typeface>>>,
    isSelected: Boolean,
    showDebugOutline: Boolean,
    playTrigger: Int,
    disableAnimations: Boolean,
    onTap: () -> Unit,
    tappable: Boolean = true,
    tapRole: Role? = null,
    /** false: paint without the drop shadow (a loop's second pass, see the motion loop). */
    dropShadow: Boolean = true,
    layerBlurSigmaPx: Float = 0f,
    /** The share of the outline the stroke draws: `geometry.trim`, or its tracks while they play. */
    trimStart: Float = 0f,
    trimEnd: Float = 1f
) {
    val density = LocalDensity.current
    val fontSizePx = remember(canvasWidthPx, layer.style.fontSizeDim, layer.style.fontSizeRatio) {
        layer.style.fontSizeDim?.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true)
            ?: (canvasWidthPx * layer.style.fontSizeRatio)
    }.coerceAtLeast(8f)

    val pixelLockedSp = remember(fontSizePx, fontScaleOverride) {
        with(density) { (fontSizePx / fontScaleOverride.coerceAtLeast(0.5f)).toSp() }
    }

    val widthDp = remember(canvasWidthPx, canvasHeightPx, layer.widthDim) {
        layer.widthDim?.let { dim ->
            with(density) { dim.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true).toDp() }
        }
    }
    val heightDp = remember(canvasWidthPx, canvasHeightPx, layer.heightDim) {
        layer.heightDim?.let { dim ->
            with(density) { dim.resolvePx(canvasWidthPx, canvasHeightPx, naturalHeight, isHorizontal = false).toDp() }
        }
    }
    val maxWidthDp = remember(canvasWidthPx, canvasHeightPx, layer.maxWidthDim, widthDp) {
        layer.maxWidthDim?.let { dim ->
            with(density) { dim.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true).toDp() }
        } ?: widthDp
    }

    val shape = remember(canvasWidthPx, canvasHeightPx, layer.style.cornerRadii, layer.style.cornerRadiusRatio) {
        buildCornerShape(layer.style.cornerRadii, layer.style.cornerRadiusRatio, canvasWidthPx, canvasHeightPx, naturalWidth, density)
    }

    val borderWidthDp = remember(canvasWidthPx, layer.style.borderWidthRatio) {
        with(density) { (canvasWidthPx * layer.style.borderWidthRatio).toDp() }
    }

    val textColor = resolveSlotColor(layer.style.colorRole, layer.style.textColorHex, palette, Color.White)
    val fillColor = resolveSlotColor(layer.style.fillColorRole, layer.style.fillColorHex ?: layer.style.backgroundColorHex, palette, Color.Transparent)
    val bgColor = resolveSlotColor(null, layer.style.backgroundColorHex, palette, Color.Transparent)
    val borderColor = resolveSlotColor(layer.style.strokeColorRole, layer.style.borderColorHex, palette, Color.Transparent)
    val accentColor = parseOimColor(layer.accentColorHex, palette, OimAmberAccent)
    val scaleFactor = canvasWidthPx / naturalWidth.coerceAtLeast(1).toFloat()

    val shadowBaseColor = if (layer.style.shadowEnabled &&
        (!layer.style.shadowColorHex.isNullOrBlank() || !layer.style.shadowColorRole.isNullOrBlank())
    ) {
        resolveSlotColor(layer.style.shadowColorRole, layer.style.shadowColorHex, palette, Color.Transparent)
    } else {
        Color.Transparent
    }
    val shadowColor = if (dropShadow && shadowBaseColor.alpha > 0f) {
        shadowBaseColor.copy(alpha = (shadowBaseColor.alpha * layer.style.shadowOpacity).coerceIn(0f, 1f))
    } else {
        Color.Transparent
    }
    // Texts cast a CSS text-shadow and the rest a drop-shadow, which measure their blur differently.
    val sigmaPerBlur = cssShadowSigmaPerBlur(layer.kind)
    val shadowBlurSigmaPx = layer.style.shadowBlur.coerceAtLeast(0f) * sigmaPerBlur * scaleFactor
    val shadowBlurDp = with(density) { cssSigmaToBlurRadius(shadowBlurSigmaPx).toDp() }
    val shadowDxDp = with(density) { (layer.style.shadowOffsetX * scaleFactor).toDp() }
    val shadowDyDp = with(density) { (layer.style.shadowOffsetY * scaleFactor).toDp() }

    val glowColor = if (layer.style.glowEnabled) {
        if (!layer.style.glowColorHex.isNullOrBlank() || !layer.style.glowColorRole.isNullOrBlank()) {
            resolveSlotColor(layer.style.glowColorRole, layer.style.glowColorHex, palette, Color(0xFFF59E0B))
        } else {
            Color(0xFFF59E0B)
        }
    } else {
        Color.Transparent
    }
    val glowRadiusPx = layer.style.glowRadiusPx.coerceAtLeast(0f)
    val glowOuterSigmaPx = glowRadiusPx * sigmaPerBlur * scaleFactor
    val glowInnerSigmaPx = glowRadiusPx * 0.4f * sigmaPerBlur * scaleFactor
    val glowOuterBlurDp = with(density) { cssSigmaToBlurRadius(glowOuterSigmaPx).toDp() }
    val glowInnerBlurDp = with(density) { cssSigmaToBlurRadius(glowInnerSigmaPx).toDp() }

    val famLower = layer.style.fontFamily?.trim()?.lowercase().orEmpty()
    val fontFamily = OimFontLoader.findBestFont(embeddedFonts, layer.style.fontFamily, layer.style.fontWeight) ?: when {
        layer.style.monospace || "mono" in famLower || "code" in famLower -> FontFamily.Monospace
        "serif" in famLower && "sans" !in famLower -> FontFamily.Serif
        "fjalla" in famLower || "oswald" in famLower || "bebas" in famLower || "anton" in famLower || "condensed" in famLower ->
            FontFamily(Typeface.create("sans-serif-condensed", Typeface.NORMAL))
        else -> FontFamily.SansSerif
    }
    val fontWeight = when {
        layer.style.fontWeight >= 700 -> FontWeight.Bold
        layer.style.fontWeight >= 600 -> FontWeight.SemiBold
        layer.style.fontWeight >= 500 -> FontWeight.Medium
        layer.style.fontWeight <= 300 -> FontWeight.Light
        else -> FontWeight.Normal
    }
    val nativeTypeface = remember(embeddedTypefaces, layer.style.fontFamily, layer.style.fontWeight, layer.style.fontStyleItalic, layer.style.monospace) {
        val embeddedTf = OimFontLoader.findBestTypeface(embeddedTypefaces, layer.style.fontFamily, layer.style.fontWeight)
        if (embeddedTf != null) {
            if (layer.style.fontStyleItalic) Typeface.create(embeddedTf, Typeface.ITALIC) else embeddedTf
        } else {
            val tfStyle = when {
                layer.style.fontWeight >= 700 && layer.style.fontStyleItalic -> Typeface.BOLD_ITALIC
                layer.style.fontWeight >= 700 -> Typeface.BOLD
                layer.style.fontStyleItalic -> Typeface.ITALIC
                else -> Typeface.NORMAL
            }
            val sysFamily = when {
                layer.style.monospace || "mono" in famLower || "code" in famLower -> "monospace"
                "serif" in famLower && "sans" !in famLower -> "serif"
                "fjalla" in famLower || "oswald" in famLower || "bebas" in famLower || "anton" in famLower || "condensed" in famLower -> "sans-serif-condensed"
                else -> "sans-serif"
            }
            Typeface.create(sysFamily, tfStyle)
        }
    }

    val semanticsMod = if (layer.style.decorative) {
        Modifier.clearAndSetSemantics { }
    } else {
        val altText = OimCanonicalizerAndVerifier.resolveContent(layer.style.alt, language, defaultLang).text
        if (altText.isNotBlank()) {
            Modifier.semantics { contentDescription = altText }
        } else {
            Modifier
        }
    }

    val interactiveMod = if (tappable && layer.takesTaps) {
        Modifier.clickable(role = tapRole, onClick = onTap)
    } else {
        Modifier
    }

    val debugModifier = if (showDebugOutline || isSelected) {
        Modifier.border(
            width = 1.dp,
            color = if (isSelected) accentColor else Color(0x9922D3EE),
            shape = shape
        )
    } else {
        Modifier
    }

    // Text animations (entrance, typewriter, wave-chars, glitch-cyberpunk, glitch-slice)
    val animatedTextRender = rememberAnimatedTextRender(
        rawText = resolvedText,
        marks = layer.style.textMarks,
        palette = palette,
        style = layer.style,
        canvasUnitPx = scaleFactor,
        playTrigger = playTrigger,
        disableAnimations = disableAnimations
    )

    when (layer.kind) {
        OimLayerKind.HOTSPOT -> {
            val pulseTransition = rememberInfiniteTransition(label = "hotspot_${layer.id}")
            val pulseScale by pulseTransition.animateFloat(
                initialValue = 1.0f,
                targetValue = 1.75f,
                animationSpec = infiniteRepeatable(
                    animation = tween(layer.animation.durationMs.coerceAtLeast(900), delayMillis = layer.animation.delayMs),
                    repeatMode = RepeatMode.Restart
                ),
                label = "pulse_scale"
            )
            val pulseAlpha by pulseTransition.animateFloat(
                initialValue = 0.75f,
                targetValue = 0.0f,
                animationSpec = infiniteRepeatable(
                    animation = tween(layer.animation.durationMs.coerceAtLeast(900), delayMillis = layer.animation.delayMs),
                    repeatMode = RepeatMode.Restart
                ),
                label = "pulse_alpha"
            )

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = semanticsMod
                    .then(interactiveMod)
                    .padding(4.dp)
                    .testTag("oim_hotspot_${layer.id}")
            ) {
                Box(contentAlignment = Alignment.Center, modifier = Modifier.size(28.dp)) {
                    Box(
                        modifier = Modifier
                            .size(18.dp)
                            .graphicsLayer {
                                scaleX = pulseScale
                                scaleY = pulseScale
                                alpha = pulseAlpha
                            }
                            .clip(CircleShape)
                            .border(2.dp, accentColor, CircleShape)
                    )
                    Box(
                        modifier = Modifier
                            .size(if (isSelected) 16.dp else 13.dp)
                            .clip(CircleShape)
                            .background(accentColor)
                            .border(2.dp, Color(0xFF0E1015), CircleShape)
                    )
                }
                if (resolvedText.isNotBlank()) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (isSelected) accentColor else Color(0xD90E1015),
                        border = BorderStroke(1.dp, accentColor.copy(alpha = 0.85f))
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        ) {
                            var chipLayout by remember { mutableStateOf<TextLayoutResult?>(null) }
                            Text(
                                text = animatedTextRender.fillText,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = with(density) { ((canvasWidthPx * 0.017f) / fontScaleOverride.coerceAtLeast(0.5f)).toSp() },
                                color = if (isSelected) Color(0xFF0E1015) else Color(0xFFF8FAFC),
                                maxLines = 1,
                                onTextLayout = { chipLayout = it },
                                modifier = Modifier.markHighlights(animatedTextRender.fillText, { chipLayout }, scaleFactor)
                            )
                            Icon(
                                imageVector = OimIcons.TouchApp,
                                contentDescription = null,
                                tint = if (isSelected) Color(0xFF0E1015) else accentColor,
                                modifier = Modifier.size(11.dp)
                            )
                        }
                    }
                }
            }
        }

        OimLayerKind.GEO, OimLayerKind.VECTOR_FRAME -> {
            val w = widthDp ?: 48.dp
            val h = heightDp ?: w
            val isFullCanvasLayer = layer.id == "background-pattern-slot" ||
                (kotlin.math.abs(layer.x) < 0.2 && kotlin.math.abs(layer.y) < 0.2 &&
                    (layer.width ?: 0.0) >= 99.5 && (layer.height ?: 0.0) >= 99.5)
            val strokePx = with(density) { borderWidthDp.toPx() }
            val cornerRadiiPx = layer.style.cornerRadii?.let { cr ->
                floatArrayOf(
                    cr.topStart.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true),
                    cr.topEnd.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true),
                    cr.bottomEnd.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true),
                    cr.bottomStart.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true)
                )
            }
            val resolvedCornerPx = cornerRadiiPx?.get(0) ?: (canvasWidthPx * layer.style.cornerRadiusRatio)
            val geoKindStr = layer.style.geoShape ?: "rectangle"
            val clipShape = remember(layer.style.svgPaths, layer.style.svgPath, layer.style.svgViewBox, geoKindStr, shape) {
                // An uncoloured single path is parsed as the layer's outline (svgPath only): it still frames the image.
                val outline = layer.style.svgPaths.ifEmpty { listOfNotNull(layer.style.svgPath?.let { OimSvgPathItem(d = it) }) }
                customFrameShape(outline, layer.style.svgViewBox) ?: buildGeoClipShape(geoKindStr, shape)
            }
            val imageFill = layer.style.imageFill
            val fillZoom = density.density * (imageFill?.cropZoom ?: 1f)
            val fillBitmap = rememberPicture(imageFill?.src, (widthDp?.value ?: 0f) * fillZoom, (heightDp?.value ?: 0f) * fillZoom)
            val fillColorFilter = remember(imageFill?.filters, layer.style.filter) {
                buildComposeColorFilter(imageFill?.filters ?: layer.style.filter)
            }
            val fillOwnBlurSigmaPx = (imageFill?.filters?.blurPx ?: 0f) * scaleFactor
            val hasFilledBody = fillColor.alpha > 0f || imageFill != null ||
                layer.style.patternFill != null || layer.style.gradientFill != null || layer.style.generativeFill != null

            val renderGeoEffect: @Composable (Color, Float, Dp, Dp) -> Unit = { effColor, blurSigmaPx, dxDp, dyDp ->
                Canvas(
                    modifier = Modifier
                        .fillMaxSize()
                        .offset(x = dxDp, y = dyDp)
                ) {
                    if (layer.style.svgPaths.isNotEmpty()) {
                        drawGeoShape(
                            geoShape = geoKindStr,
                            trimStart = trimStart, trimEnd = trimEnd, strokeStyle = layer.style.strokeStyle, dashUnitPx = scaleFactor,
                            svgPath = layer.style.svgPath,
                            svgPaths = layer.style.svgPaths,
                            svgViewBox = layer.style.svgViewBox,
                            palette = palette,
                            fillColor = effColor,
                            strokeColor = effColor,
                            strokeWidthPx = strokePx,
                            cornerRadiusPx = resolvedCornerPx,
                            cornerRadiiPx = cornerRadiiPx,
                            tintOverride = effColor,
                            blurSigmaPx = blurSigmaPx
                        )
                    } else {
                        val isStrokeOnly = geoKindStr.equals("line", ignoreCase = true) || !hasFilledBody
                        val silhouetteStrokeW = if (isStrokeOnly) strokePx.coerceAtLeast(1f) else strokePx
                        drawGeoShape(
                            geoShape = geoKindStr,
                            trimStart = trimStart, trimEnd = trimEnd, strokeStyle = layer.style.strokeStyle, dashUnitPx = scaleFactor,
                            svgPath = layer.style.svgPath,
                            svgPaths = emptyList(),
                            svgViewBox = layer.style.svgViewBox,
                            palette = palette,
                            fillColor = if (isStrokeOnly) Color.Transparent else effColor,
                            strokeColor = if (silhouetteStrokeW > 0f && (borderColor.alpha > 0f || isStrokeOnly)) effColor else Color.Transparent,
                            strokeWidthPx = silhouetteStrokeW,
                            cornerRadiusPx = resolvedCornerPx,
                            cornerRadiiPx = cornerRadiiPx,
                            blurSigmaPx = blurSigmaPx
                        )
                    }
                }
            }

            Box(modifier = if (isFullCanvasLayer) Modifier.fillMaxSize() else Modifier.size(width = w, height = h)) {
                // The web's drop-shadow follows painted pixels: a pattern on a clear ground shadows only its figures.
                // shortcut: that faint per-figure halo is not drawn; draw it from the tile when a file shows it.
                val seeThroughPattern = fillColor.alpha == 0f && imageFill == null && layer.style.gradientFill == null &&
                    layer.style.patternFill?.let { parseOimColor(it.bg, palette, Color.Transparent).alpha == 0f } == true
                val combinedShadowSigma = if (layerBlurSigmaPx > 0.2f && isLayerBlurHandledInternally(layer)) {
                    sqrt(shadowBlurSigmaPx * shadowBlurSigmaPx + layerBlurSigmaPx * layerBlurSigmaPx)
                } else shadowBlurSigmaPx
                if (shadowColor.alpha > 0f && !seeThroughPattern) {
                    renderGeoEffect(shadowColor, combinedShadowSigma, shadowDxDp, shadowDyDp)
                }
                if (layer.style.glowEnabled && glowColor.alpha > 0f && glowRadiusPx > 0f) {
                    renderGeoEffect(glowColor, glowOuterSigmaPx, 0.dp, 0.dp)
                    renderGeoEffect(glowColor, glowInnerSigmaPx, 0.dp, 0.dp)
                }

                val activeBitmap = fillBitmap
                if (imageFill != null && activeBitmap != null) {
                    Box(
                        modifier = semanticsMod
                            .fillMaxSize()
                            .then(debugModifier)
                            .then(interactiveMod)
                            .testTag("oim_layer_${layer.id}")
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(clipShape)
                                .then(if (fillColor.alpha > 0f) Modifier.background(fillColor) else Modifier)
                        ) {
                            OimCroppedImage(
                                bitmap = activeBitmap,
                                fill = imageFill,
                                contentDescription = OimCanonicalizerAndVerifier.resolveContent(layer.style.alt, language, defaultLang).text.ifBlank { null },
                                colorFilter = fillColorFilter,
                                blurSigmaPx = fillOwnBlurSigmaPx
                            )
                        }
                        if (strokePx > 0f && borderColor.alpha > 0f) {
                            Canvas(modifier = Modifier.fillMaxSize()) {
                                drawGeoShape(
                                    geoShape = geoKindStr,
                            trimStart = trimStart, trimEnd = trimEnd, strokeStyle = layer.style.strokeStyle, dashUnitPx = scaleFactor,
                                    svgPath = layer.style.svgPath,
                                    svgPaths = emptyList(),
                                    svgViewBox = layer.style.svgViewBox,
                                    palette = palette,
                                    fillColor = Color.Transparent,
                                    strokeColor = borderColor,
                                    strokeWidthPx = strokePx,
                                    cornerRadiusPx = resolvedCornerPx,
                                    cornerRadiiPx = cornerRadiiPx
                                )
                            }
                        }
                    }
                } else if (layer.style.patternFill != null || layer.style.gradientFill != null || layer.style.generativeFill != null) {
                    val natW = naturalWidth.coerceAtLeast(1)
                    val natH = naturalHeight.coerceAtLeast(1)
                    val boxWCanvasPx = when (val wd = layer.widthDim) {
                        is media.oim.sdk.model.OimDimension.Px -> wd.value.toFloat()
                        is media.oim.sdk.model.OimDimension.Cqw -> ((wd.value / 100.0) * natW).toFloat()
                        is media.oim.sdk.model.OimDimension.Percent -> ((wd.value / 100.0) * natW).toFloat()
                        null -> layer.width?.let { ((it / 100.0) * natW).toFloat() } ?: 400f
                    }.coerceAtLeast(1f)
                    val boxHCanvasPx = when (val hd = layer.heightDim) {
                        is media.oim.sdk.model.OimDimension.Px -> hd.value.toFloat()
                        is media.oim.sdk.model.OimDimension.Cqw -> ((hd.value / 100.0) * natW).toFloat()
                        is media.oim.sdk.model.OimDimension.Percent -> ((hd.value / 100.0) * natH).toFloat()
                        null -> layer.height?.let { ((it / 100.0) * natH).toFloat() } ?: 300f
                    }.coerceAtLeast(1f)
                    Box(
                        modifier = semanticsMod
                            .fillMaxSize()
                            .then(debugModifier)
                            .then(interactiveMod)
                            .testTag("oim_layer_${layer.id}")
                    ) {
                        // A blurred gradient spills past its outline, so it draws itself (blurredGradient) unclipped.
                        val blurredGradient = layer.style.gradientFill != null && isLayerBlurHandledInternally(layer) && layerBlurSigmaPx > 0.2f
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .then(if (blurredGradient) Modifier else Modifier.clip(clipShape))
                                .then(if (fillColor.alpha > 0f) Modifier.background(fillColor) else Modifier)
                        ) {
                            layer.style.gradientFill?.let { grad ->
                                if (blurredGradient) {
                                    Box(Modifier.fillMaxSize().blurredGradient(grad, palette, clipShape, layerBlurSigmaPx))
                                } else {
                                    OimGradientBox(gradient = grad, palette = palette, modifier = Modifier.fillMaxSize())
                                }
                            }
                            layer.style.patternFill?.let { pat ->
                                OimPatternCanvas(
                                    pattern = pat,
                                    palette = palette,
                                    canvasWidthPx = canvasWidthPx,
                                    naturalWidth = naturalWidth,
                                    modifier = Modifier.fillMaxSize()
                                )
                            }
                            layer.style.generativeFill?.let { gen ->
                                OimGenerativeFillCanvas(
                                    fill = gen,
                                    boxWidthPx = boxWCanvasPx,
                                    boxHeightPx = boxHCanvasPx,
                                    palette = palette,
                                    modifier = Modifier.fillMaxSize()
                                )
                            }
                        }
                        if (strokePx > 0f && borderColor.alpha > 0f) {
                            Canvas(modifier = Modifier.fillMaxSize()) {
                                drawGeoShape(
                                    geoShape = geoKindStr,
                            trimStart = trimStart, trimEnd = trimEnd, strokeStyle = layer.style.strokeStyle, dashUnitPx = scaleFactor,
                                    svgPath = layer.style.svgPath,
                                    svgPaths = emptyList(),
                                    svgViewBox = layer.style.svgViewBox,
                                    palette = palette,
                                    fillColor = Color.Transparent,
                                    strokeColor = borderColor,
                                    strokeWidthPx = strokePx,
                                    cornerRadiusPx = resolvedCornerPx,
                                    cornerRadiiPx = cornerRadiiPx
                                )
                            }
                        }
                    }
                } else {
                    Canvas(
                        modifier = semanticsMod
                            .fillMaxSize()
                            .then(debugModifier)
                            .then(interactiveMod)
                            .testTag("oim_layer_${layer.id}")
                    ) {
                        drawGeoShape(
                            geoShape = geoKindStr,
                            trimStart = trimStart, trimEnd = trimEnd, strokeStyle = layer.style.strokeStyle, dashUnitPx = scaleFactor,
                            svgPath = layer.style.svgPath,
                            svgPaths = layer.style.svgPaths,
                            svgViewBox = layer.style.svgViewBox,
                            palette = palette,
                            fillColor = fillColor,
                            strokeColor = borderColor,
                            strokeWidthPx = strokePx,
                            cornerRadiusPx = resolvedCornerPx,
                            cornerRadiiPx = cornerRadiiPx,
                            blurSigmaPx = if (isLayerBlurHandledInternally(layer)) layerBlurSigmaPx else 0f
                        )
                    }
                }
                val strokeGradient = layer.style.strokeGradient?.takeIf { layer.style.svgPaths.isEmpty() && strokePx > 0f }
                if (strokeGradient != null) {
                    // shortcut: a `blur` effect leaves this stroke sharp, and its shadow is cast by the fill alone; add them if a file shows it.
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        drawGradientStroke(strokeGradient, palette, strokePx) {
                            drawGeoShape(
                                geoShape = geoKindStr,
                                trimStart = trimStart, trimEnd = trimEnd, strokeStyle = layer.style.strokeStyle, dashUnitPx = scaleFactor,
                                svgPath = layer.style.svgPath,
                                svgPaths = emptyList(),
                                svgViewBox = layer.style.svgViewBox,
                                palette = palette,
                                fillColor = Color.Transparent,
                                strokeColor = Color.Black,
                                strokeWidthPx = strokePx,
                                cornerRadiusPx = resolvedCornerPx,
                                cornerRadiiPx = cornerRadiiPx
                            )
                        }
                    }
                }
            }
        }

        OimLayerKind.IMAGE -> {
            val layerImageFill = layer.style.imageFill
            val imgSrc = layerImageFill?.src ?: resolvedText
            val imgZoom = density.density * (layerImageFill?.cropZoom ?: 1f)
            val embeddedBmp = rememberPicture(imgSrc, (widthDp?.value ?: 0f) * imgZoom, (heightDp?.value ?: 0f) * imgZoom)
            val effectiveFill = layerImageFill ?: OimImageFill(
                src = imgSrc,
                fit = layer.style.objectFit ?: "cover",
                filters = layer.style.filter
            )
            val imgColorFilter = remember(effectiveFill.filters, layer.style.filter) {
                buildComposeColorFilter(effectiveFill.filters ?: layer.style.filter)
            }
            val imgOwnBlurSigmaPx = (effectiveFill.filters?.blurPx ?: 0f) * scaleFactor
            val sizeMod = run {
                var m: Modifier = Modifier
                if (widthDp != null && heightDp != null) m = m.size(widthDp, heightDp)
                else if (widthDp != null) m = m.widthIn(max = widthDp)
                m
            }
            val loadedBmp = embeddedBmp
            if (loadedBmp != null) {
                Box(
                    modifier = semanticsMod
                        .then(sizeMod)
                        .then(debugModifier)
                        .then(interactiveMod)
                        .testTag("oim_layer_${layer.id}")
                ) {
                    val renderImageSilhouette: @Composable (Color, Dp, Dp, Dp) -> Unit = { effColor, blurDp, dxDp, dyDp ->
                        Box(
                            modifier = Modifier
                                .matchParentSize()
                                .offset(x = dxDp, y = dyDp)
                                .then(
                                    if (blurDp > 0.2.dp) {
                                        Modifier.blur(radius = blurDp, edgeTreatment = BlurredEdgeTreatment.Unbounded)
                                    } else Modifier
                                )
                                .clip(shape)
                        ) {
                            OimCroppedImage(
                                bitmap = loadedBmp,
                                fill = effectiveFill.copy(opacity = 1f),
                                contentDescription = null,
                                colorFilter = ColorFilter.tint(effColor, BlendMode.SrcIn),
                                blurSigmaPx = 0f
                            )
                        }
                    }
                    if (shadowColor.alpha > 0f) {
                        val effShadow = shadowColor.copy(alpha = (shadowColor.alpha * effectiveFill.opacity).coerceIn(0f, 1f))
                        renderImageSilhouette(effShadow, shadowBlurDp, shadowDxDp, shadowDyDp)
                    }
                    if (layer.style.glowEnabled && glowColor.alpha > 0f && glowRadiusPx > 0f) {
                        val effGlow = glowColor.copy(alpha = (glowColor.alpha * effectiveFill.opacity).coerceIn(0f, 1f))
                        renderImageSilhouette(effGlow, glowOuterBlurDp, 0.dp, 0.dp)
                        renderImageSilhouette(effGlow, glowInnerBlurDp, 0.dp, 0.dp)
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .clip(shape)
                    ) {
                        OimCroppedImage(
                            bitmap = loadedBmp,
                            fill = effectiveFill,
                            contentDescription = OimCanonicalizerAndVerifier.resolveContent(layer.style.alt, language, defaultLang).text.ifBlank { null },
                            colorFilter = imgColorFilter,
                            blurSigmaPx = imgOwnBlurSigmaPx
                        )
                    }
                }
            }
        }

        OimLayerKind.BADGE, OimLayerKind.CALLOUT -> {
            Surface(
                shape = shape,
                color = bgColor,
                border = if (borderWidthDp > 0.dp) BorderStroke(borderWidthDp.coerceAtLeast(0.75.dp), borderColor) else null,
                modifier = semanticsMod
                    .then(debugModifier)
                    .then(interactiveMod)
                    .testTag("oim_layer_${layer.id}")
            ) {
                var buttonLayout by remember { mutableStateOf<TextLayoutResult?>(null) }
                Text(
                    text = animatedTextRender.fillText,
                    fontFamily = fontFamily,
                    fontWeight = fontWeight,
                    fontStyle = if (layer.style.fontStyleItalic) FontStyle.Italic else FontStyle.Normal,
                    fontSize = pixelLockedSp,
                    letterSpacing = layer.style.letterSpacingEm.em,
                    color = textColor,
                    onTextLayout = { buttonLayout = it },
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                        .markHighlights(animatedTextRender.fillText, { buttonLayout }, scaleFactor)
                )
            }
        }

        OimLayerKind.LOTTIE -> {
            val src = layer.lottieSrc
            if (src != null && widthDp != null && heightDp != null) {
                val spec = if (src.trimStart().startsWith("{")) LottieCompositionSpec.JsonString(remember(src) { forwardPolystars(src) }) else LottieCompositionSpec.Url(src)
                val lottie = rememberLottieComposition(spec)
                val composition by lottie
                AwaitedByStillWork(done = lottie.isComplete)
                // With the system's animations off, rest on the middle frame like the web (frame 0
                // is empty in most Lotties, and lottie-compose would otherwise jump to the empty end).
                if (ValueAnimator.areAnimatorsEnabled() && !disableAnimations) {
                    LottieAnimation(
                        composition = composition,
                        iterations = if (layer.lottieLoop) LottieConstants.IterateForever else 1,
                        modifier = semanticsMod.size(widthDp, heightDp).testTag("oim_layer_${layer.id}")
                    )
                } else {
                    LottieAnimation(
                        composition = composition,
                        progress = { lottieStillProgress(composition) },
                        modifier = semanticsMod.size(widthDp, heightDp).testTag("oim_layer_${layer.id}")
                    )
                }
            }
        }

        OimLayerKind.MASK, OimLayerKind.CONTAINER, OimLayerKind.OTHER -> {
            // Structural / mask container; renders outline in debug grid mode
            if (showDebugOutline && widthDp != null && heightDp != null) {
                Box(
                    modifier = semanticsMod
                        .size(widthDp, heightDp)
                        .then(debugModifier)
                        .testTag("oim_layer_${layer.id}")
                )
            }
        }

        OimLayerKind.TEXT, OimLayerKind.ARTISTIC_TEXT -> {
            val hasBoxChrome = bgColor.alpha > 0f
            val boxMod = run {
                var m: Modifier = Modifier
                if (widthDp != null) m = m.width(widthDp)
                else if (maxWidthDp != null) m = m.widthIn(max = maxWidthDp)
                if (heightDp != null) {
                    m = if (hasBoxChrome) m.height(heightDp) else m
                        // A text taller than its box overflows it above and below by the same, as on the web.
                        .layout { measurable, constraints ->
                            val placeable = measurable.measure(constraints)
                            val height = heightDp.roundToPx()
                            layout(placeable.width, height) { placeable.place(0, (height - placeable.height) / 2) }
                        }
                        .heightIn(min = heightDp)
                }
                m
            }
            val lineHeightSp = layer.style.lineHeightFactor?.let { pixelLockedSp * it } ?: (pixelLockedSp * 1.25f) // DEFAULT_LINE_HEIGHT in @oim-media/core typography.ts
            val resolvedTextAlign = when (layer.style.textAlign) {
                OimTextAlign.START -> TextAlign.Start
                OimTextAlign.CENTER -> TextAlign.Center
                OimTextAlign.END -> TextAlign.End
                OimTextAlign.JUSTIFY -> TextAlign.Justify
            }
            val boxContentAlignment = when (layer.style.textAlign) {
                OimTextAlign.CENTER -> Alignment.Center
                OimTextAlign.END -> Alignment.CenterEnd
                else -> Alignment.CenterStart
            }
            val blockHighlight = layer.style.blockHighlightHex?.let { parseOimColor(it, palette, Color.Transparent) }
            // text-marks.ts: the block band pads the body 2px 4px and stretches across the box.
            val textWidthMod = (if (widthDp != null || blockHighlight != null) Modifier.fillMaxWidth() else Modifier)
                .then(
                    if (blockHighlight != null) with(density) {
                        // The band spans the box exactly (the body stretches inside it, padding included).
                        Modifier
                            .background(blockHighlight)
                            .padding(horizontal = (4f * scaleFactor).toDp(), vertical = (2f * scaleFactor).toDp())
                    } else Modifier
                )
            // Only the fill paints the band; the other passes keep the same box without it.
            val textBandlessMod = if (blockHighlight == null) textWidthMod else Modifier.fillMaxWidth().then(
                with(density) {
                    Modifier
                        .padding(horizontal = (4f * scaleFactor).toDp(), vertical = (2f * scaleFactor).toDp())
                }
            )
            val glyphStrokePx = with(density) { borderWidthDp.toPx() }
            val artistic = layer.style.artistic
            val extColor = artistic?.extrusionColorHex?.let {
                parseOimColor(it, palette, Color.Transparent)
            } ?: Color.Transparent
            val extDepthPx = (artistic?.extrusionDepthPx ?: 0f) * scaleFactor

            // CSS skewX, around the text's middle: a cyberpunk glitch leans the whole text.
            val skewDeg = animatedTextRender.glitchState?.skewXDeg ?: 0f
            val textAnimMod = if (skewDeg == 0f) Modifier else Modifier.drawWithContent {
                val skew = Matrix().apply { values[Matrix.SkewX] = kotlin.math.tan(Math.toRadians(skewDeg.toDouble())).toFloat() }
                withTransform({
                    translate(top = size.height / 2f)
                    transform(skew)
                    translate(top = -size.height / 2f)
                }) { this@drawWithContent.drawContent() }
            }

            val hasChromeEffects = hasBoxChrome && (
                shadowColor.alpha > 0f || (layer.style.glowEnabled && glowColor.alpha > 0f && glowRadiusPx > 0f)
                )

            val renderTextBoxContent: @Composable (Modifier) -> Unit = { chromeModifier ->
                Box(
                    contentAlignment = boxContentAlignment,
                    modifier = chromeModifier
                        .then(boxMod)
                        .then(if (hasBoxChrome) Modifier.clip(shape) else Modifier)
                        .background(bgColor)
                        .then(if (hasChromeEffects) Modifier else textAnimMod)
                        .then(if (hasBoxChrome) Modifier.padding(horizontal = 2.dp, vertical = 1.dp) else Modifier)
                ) {
                    if (resolvedText.isNotEmpty()) {
                        if (artistic != null) {
                            val natW = naturalWidth.coerceAtLeast(1)
                            val natH = naturalHeight.coerceAtLeast(1)
                            val boxWCanvasPx = when (val wd = layer.widthDim) {
                                is media.oim.sdk.model.OimDimension.Px -> wd.value.toFloat()
                                is media.oim.sdk.model.OimDimension.Cqw -> ((wd.value / 100.0) * natW).toFloat()
                                is media.oim.sdk.model.OimDimension.Percent -> ((wd.value / 100.0) * natW).toFloat()
                                null -> layer.width?.let { ((it / 100.0) * natW).toFloat() } ?: 400f
                            }.coerceAtLeast(1f)
                            val boxHCanvasPx = when (val hd = layer.heightDim) {
                                is media.oim.sdk.model.OimDimension.Px -> hd.value.toFloat()
                                is media.oim.sdk.model.OimDimension.Cqw -> ((hd.value / 100.0) * natW).toFloat()
                                is media.oim.sdk.model.OimDimension.Percent -> ((hd.value / 100.0) * natH).toFloat()
                                null -> layer.height?.let { ((it / 100.0) * natH).toFloat() } ?: 120f
                            }.coerceAtLeast(1f)
                            val fontSizeCanvasPx = when (val fd = layer.style.fontSizeDim) {
                                is media.oim.sdk.model.OimDimension.Px -> fd.value.toFloat()
                                is media.oim.sdk.model.OimDimension.Cqw -> ((fd.value / 100.0) * natW).toFloat()
                                is media.oim.sdk.model.OimDimension.Percent -> ((fd.value / 100.0) * natW).toFloat()
                                null -> layer.style.fontSizeRatio * natW
                            }.coerceAtLeast(8f)
                            val outerColor = artistic.outerStrokeColorHex?.let {
                                parseOimColor(it, palette, Color.Transparent)
                            } ?: borderColor
                            val innerColor = artistic.innerStrokeColorHex?.let {
                                parseOimColor(it, palette, Color.White)
                            } ?: Color.White
                            val targetW = widthDp ?: with(density) { (boxWCanvasPx * scaleFactor).toDp() }
                            val targetH = heightDp ?: with(density) { (boxHCanvasPx * scaleFactor).toDp() }
                            OimArtisticTextCanvas(
                                text = animatedTextRender.fillText.text,
                                boxWidthPx = boxWCanvasPx,
                                boxHeightPx = boxHCanvasPx,
                                fontSizePx = fontSizeCanvasPx,
                                lineHeight = layer.style.lineHeightFactor ?: 1.25f,
                                letterSpacingEm = layer.style.letterSpacingEm,
                                typeface = nativeTypeface,
                                fillColor = textColor,
                                outerStrokeColor = outerColor,
                                innerStrokeColor = innerColor,
                                extrusionColor = if (extColor.alpha > 0f) extColor else Color(0xFF111827),
                                artistic = artistic,
                                modifier = Modifier.size(targetW, targetH)
                            )
                        } else if (layerBlurSigmaPx > 0.2f && isLayerBlurHandledInternally(layer)) {
                            val textMeasurer = rememberTextMeasurer()
                            val layoutDirection = LocalLayoutDirection.current
                            val fillAnnotated = animatedTextRender.fillText
                            val boxWidthPx = widthDp?.let { with(density) { it.toPx().roundToInt().coerceAtLeast(1) } }
                            val maxW = boxWidthPx ?: maxWidthDp?.let { with(density) { it.toPx().roundToInt().coerceAtLeast(1) } } ?: canvasWidthPx.roundToInt().coerceAtLeast(1)
                            val measureConstraints = if (boxWidthPx != null) {
                                Constraints(minWidth = boxWidthPx, maxWidth = boxWidthPx)
                            } else {
                                Constraints(maxWidth = maxW)
                            }
                            val textStyle = TextStyle(
                                color = textColor,
                                fontFamily = fontFamily,
                                fontWeight = fontWeight,
                                fontStyle = if (layer.style.fontStyleItalic) FontStyle.Italic else FontStyle.Normal,
                                fontSize = pixelLockedSp,
                                letterSpacing = layer.style.letterSpacingEm.em,
                                lineHeight = lineHeightSp,
                                textAlign = resolvedTextAlign,
                                platformStyle = PlatformTextStyle(includeFontPadding = false), textMotion = TextMotion.Animated
                            )
                            val layoutResult = remember(fillAnnotated, textStyle, measureConstraints) {
                                textMeasurer.measure(text = fillAnnotated, style = textStyle, constraints = measureConstraints)
                            }
                            val pad = ceil(layerBlurSigmaPx * 3f).toInt().coerceIn(1, 64)
                            val blurredTextBitmap = remember(layoutResult, textColor, layerBlurSigmaPx, pad, density, layoutDirection) {
                                val bmpW = (layoutResult.size.width + pad * 2).coerceAtLeast(1)
                                val bmpH = (layoutResult.size.height + pad * 2).coerceAtLeast(1)
                                val offscreen = Bitmap.createBitmap(bmpW, bmpH, Bitmap.Config.ARGB_8888)
                                val imageBmp = offscreen.asImageBitmap()
                                CanvasDrawScope().draw(
                                    density = density,
                                    layoutDirection = layoutDirection,
                                    canvas = ComposeCanvas(imageBmp),
                                    size = Size(bmpW.toFloat(), bmpH.toFloat())
                                ) {
                                    drawText(
                                        textLayoutResult = layoutResult,
                                        color = textColor,
                                        topLeft = Offset(pad.toFloat(), pad.toFloat())
                                    )
                                }
                                val blurred = blurBitmapGaussian(offscreen, layerBlurSigmaPx)
                                if (blurred !== offscreen) offscreen.recycle()
                                blurred.asImageBitmap()
                            }
                            Canvas(
                                modifier = Modifier.size(
                                    width = with(density) { layoutResult.size.width.toDp() },
                                    height = with(density) { layoutResult.size.height.toDp() }
                                )
                            ) {
                                drawImage(
                                    image = blurredTextBitmap,
                                    topLeft = Offset(-pad.toFloat(), -pad.toFloat())
                                )
                            }
                        } else {
                        // An animated text has no drop cap, as on the web: its units take the place of the whole text.
                        val capLetter = resolvedText.first().takeIf { layer.style.dropCapLines > 0 && it.isLetterOrDigit() && !animatedTextRender.animated }
                        val textRender = if (capLetter == null) animatedTextRender else animatedTextRender.copy(
                            fillText = animatedTextRender.fillText.subSequence(1, animatedTextRender.fillText.length),
                            plainText = animatedTextRender.plainText.subSequence(1, animatedTextRender.plainText.length),
                            strokeText = animatedTextRender.strokeText.subSequence(1, animatedTextRender.strokeText.length)
                        )
                        var fillLayout by remember { mutableStateOf<TextLayoutResult?>(null) }
                        val textBody: @Composable () -> Unit = {
                        val plainOrBaseAnnotated = textRender.plainText
                        val fillAnnotated = textRender.fillText
                        val glitchState = animatedTextRender.glitchState
                        val decorationTokens = layer.style.textDecoration?.lowercase()?.split(' ').orEmpty()
                        // The underline is drawn by hand (Modifier.underline): Compose puts it lower than browsers do.
                        val drawsUnderline = "underline" in decorationTokens
                        val layerTextDecoration = if ("line-through" in decorationTokens) TextDecoration.LineThrough else null
                        val baseTextStyle = TextStyle(
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                            textMotion = TextMotion.Animated,
                            textDecoration = layerTextDecoration
                        )
                        val textGradientBrush = remember(layer.style.gradientFill, palette) {
                            layer.style.gradientFill?.let { oimGradientBrush(it, palette) }
                        }
                        val strokeTextStyle = TextStyle(
                            drawStyle = Stroke(width = glyphStrokePx * 2f, join = StrokeJoin.Round),
                            platformStyle = PlatformTextStyle(includeFontPadding = false), textMotion = TextMotion.Animated
                        )
                        // One paint of the text: every pass shares the font and the layout, and the units of an animation.
                        val renderPass: @Composable (AnnotatedString, Color, TextStyle, Modifier, ((TextLayoutResult) -> Unit)?) -> Unit = { text, color, style, mod, onLayout ->
                            Text(
                                text = text,
                                fontFamily = fontFamily,
                                fontWeight = fontWeight,
                                fontStyle = if (layer.style.fontStyleItalic) FontStyle.Italic else FontStyle.Normal,
                                fontSize = pixelLockedSp,
                                letterSpacing = layer.style.letterSpacingEm.em,
                                lineHeight = lineHeightSp,
                                style = style,
                                color = color,
                                modifier = mod.textUnits(
                                    units = textRender.units,
                                    text = text,
                                    style = style.merge(
                                        fontFamily = fontFamily,
                                        fontWeight = fontWeight,
                                        fontStyle = if (layer.style.fontStyleItalic) FontStyle.Italic else FontStyle.Normal,
                                        fontSize = pixelLockedSp,
                                        letterSpacing = layer.style.letterSpacingEm.em,
                                        lineHeight = lineHeightSp
                                    ).let { if (color == Color.Unspecified) it else it.merge(color = color) },
                                    layout = { fillLayout }
                                ),
                                onTextLayout = onLayout ?: {},
                                textAlign = resolvedTextAlign
                            )
                        }
                        val renderTextSilhouette: @Composable (Color, Dp, Dp, Dp) -> Unit = { effColor, blurDp, dxDp, dyDp ->
                            renderPass(
                                tintAnnotatedTextSilhouette(plainOrBaseAnnotated, effColor), effColor, baseTextStyle,
                                textBandlessMod
                                    .offset(x = dxDp, y = dyDp)
                                    .then(
                                        if (blurDp > 0.2.dp) {
                                            Modifier.blur(radius = blurDp, edgeTreatment = BlurredEdgeTreatment.Unbounded)
                                        } else Modifier
                                    ),
                                null
                            )
                        }

                        if (!hasBoxChrome) {
                            if (shadowColor.alpha > 0f) {
                                renderTextSilhouette(shadowColor, shadowBlurDp, shadowDxDp, shadowDyDp)
                            }
                            if (layer.style.glowEnabled && glowColor.alpha > 0f && glowRadiusPx > 0f) {
                                renderTextSilhouette(glowColor, glowOuterBlurDp, 0.dp, 0.dp)
                                renderTextSilhouette(glowColor, glowInnerBlurDp, 0.dp, 0.dp)
                            }
                        }
                        if (extColor.alpha > 0f && extDepthPx > 0.5f) {
                            val steps = 5
                            for (step in steps downTo 1) {
                                val d = with(density) { ((extDepthPx * step) / steps).toDp() }
                                renderPass(plainOrBaseAnnotated, extColor, baseTextStyle, textBandlessMod.offset(x = d * 0.5f, y = d), null)
                            }
                        }
                        // The ghosts of a cyberpunk glitch go behind the text; the band of a slice, over it.
                        val glitchCopies = glitchState?.copies.orEmpty()
                        glitchCopies.filter { it.colorHex != null }.forEach { copy ->
                            val ghostColor = parseOimColor(copy.colorHex, palette, Color.Cyan)
                            renderPass(
                                tintAnnotatedTextSilhouette(plainOrBaseAnnotated, ghostColor), ghostColor, baseTextStyle,
                                textBandlessMod
                                    .offset(x = with(density) { (copy.dxPx * scaleFactor).toDp() }, y = with(density) { (copy.dyPx * scaleFactor).toDp() })
                                    .alpha(copy.opacity),
                                null
                            )
                        }
                        if (glyphStrokePx > 0f && borderColor.alpha > 0f) {
                            renderPass(textRender.strokeText, borderColor, strokeTextStyle, textBandlessMod, null)
                        }
                        // A gradient fill paints the glyphs; `color` must stay unset or it overrides the brush.
                        val fillStyle = textGradientBrush?.let { baseTextStyle.copy(brush = it) } ?: baseTextStyle
                        val fillColor = if (textGradientBrush != null) Color.Unspecified else textColor
                        renderPass(
                            fillAnnotated, fillColor, fillStyle,
                            // shortcut: the band sits under the fill only, so it covers a glyph stroke's outer half; paint it first if strokes need it.
                            textWidthMod.markHighlights(fillAnnotated, { fillLayout }, scaleFactor)
                                .let { if (drawsUnderline) it.underline({ fillLayout }, fillColor) else it }
                        ) { fillLayout = it }
                        glitchCopies.filter { it.colorHex == null }.forEach { copy ->
                            renderPass(
                                fillAnnotated, fillColor, fillStyle,
                                textBandlessMod
                                    .offset(x = with(density) { (copy.dxPx * scaleFactor).toDp() })
                                    .drawWithContent {
                                        val topY = (size.height * (copy.clipTopPct / 100f)).coerceIn(0f, size.height)
                                        val botY = (size.height * (copy.clipBottomPct / 100f)).coerceIn(topY, size.height)
                                        clipRect(left = 0f, top = topY, right = size.width, bottom = botY) {
                                            this@drawWithContent.drawContent()
                                        }
                                    },
                                null
                            )
                        }
                        }
                        if (capLetter == null) {
                            textBody()
                        } else {
                            // core/drop-cap.ts: a bold letter floated left, 2.2x (3.2x over three lines), line height 0.85.
                            // shortcut: a Row indents every line, not just the first N; a float is exact only when the rest fits in N lines.
                            val capScale = if (layer.style.dropCapLines == 3) 3.2f else 2.2f
                            Row(verticalAlignment = Alignment.Top) {
                                Text(
                                    text = capLetter.toString(),
                                    fontFamily = fontFamily,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = pixelLockedSp * capScale,
                                    lineHeight = pixelLockedSp * capScale * 0.85f,
                                    style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false), textMotion = TextMotion.Animated),
                                    color = layer.style.dropCapColorHex?.let { parseOimColor(it, palette, textColor) } ?: textColor,
                                    modifier = Modifier
                                        .padding(end = with(density) { (layer.style.dropCapMarginRight * scaleFactor).toDp() })
                                        // CSS centres the glyph in a 0.85em line box, shorter than the font: Compose won't shrink below it.
                                        .layout { m, c ->
                                            val pl = m.measure(c)
                                            val box = (pixelLockedSp * capScale * 0.85f).toPx().roundToInt()
                                            layout(pl.width, box) { pl.place(0, (box - pl.height) / 2) }
                                        }
                                )
                                Box(Modifier.weight(1f), contentAlignment = boxContentAlignment) { textBody() }
                            }
                        }
                        }
                    }
                }
            }

            if (hasChromeEffects) {
                Box(
                    modifier = semanticsMod
                        .then(textAnimMod)
                        .then(debugModifier)
                        .then(interactiveMod)
                        .testTag("oim_layer_${layer.id}")
                ) {
                    if (shadowColor.alpha > 0f) {
                        Box(
                            modifier = Modifier
                                .matchParentSize()
                                .offset(x = shadowDxDp, y = shadowDyDp)
                                .then(
                                    if (shadowBlurDp > 0.2.dp) {
                                        Modifier.blur(radius = shadowBlurDp, edgeTreatment = BlurredEdgeTreatment.Unbounded)
                                    } else Modifier
                                )
                                .background(shadowColor, shape)
                        )
                    }
                    if (layer.style.glowEnabled && glowColor.alpha > 0f && glowRadiusPx > 0f) {
                        listOf(glowOuterBlurDp, glowInnerBlurDp).forEach { passDp ->
                            Box(
                                modifier = Modifier
                                    .matchParentSize()
                                    .then(
                                        if (passDp > 0.2.dp) {
                                            Modifier.blur(radius = passDp, edgeTreatment = BlurredEdgeTreatment.Unbounded)
                                        } else Modifier
                                    )
                                    .background(glowColor, shape)
                            )
                        }
                    }
                    renderTextBoxContent(Modifier)
                }
            } else {
                renderTextBoxContent(
                    semanticsMod
                        .then(debugModifier)
                        .then(interactiveMod)
                        .testTag("oim_layer_${layer.id}")
                )
            }
        }
    }
}

/** The words or characters a text animation moves one by one, and how each looks now ([frameAt] is read while drawing). */
private class TextUnits(
    val ranges: List<TextRange>,
    /** Each unit shows only inside its own line box (`reveal-mask`). */
    val masked: Boolean,
    val frameAt: (index: Int, fontSizePx: Float) -> TextUnitFrame
)

private data class AnimatedTextRender(
    val fillText: AnnotatedString,
    val plainText: AnnotatedString,
    val strokeText: AnnotatedString = plainText,
    val glitchState: GlitchRenderState? = null,
    val units: TextUnits? = null,
    val animated: Boolean = false
)

/**
 * Draws a text unit by unit while an animation moves them. The text keeps its own layout, so its
 * lines do not change; each unit, laid out alone once, is drawn where that layout puts it.
 * shortcut: a gradient fill runs across each unit, not across the text; pass the text's size to the brush if a file needs it.
 */
@Composable
private fun Modifier.textUnits(units: TextUnits?, text: AnnotatedString, style: TextStyle, layout: () -> TextLayoutResult?): Modifier {
    if (units == null) return this
    val measurer = rememberTextMeasurer(cacheSize = 0)
    val alone = remember(units.ranges, text, style) {
        units.ranges.map { measurer.measure(text.subSequence(it.start, it.end), style, softWrap = false) }
    }
    return drawWithContent {
        val whole = layout() ?: return@drawWithContent
        val fontPx = style.fontSize.toPx()
        val fade = androidx.compose.ui.graphics.Paint()
        units.ranges.forEachIndexed { i, range ->
            if (range.start >= whole.layoutInput.text.length) return@forEachIndexed
            val frame = units.frameAt(i, fontPx)
            if (frame.opacity <= 0f || frame.scale <= 0f) return@forEachIndexed
            val unit = alone[i]
            val width = unit.size.width.toFloat()
            val height = unit.size.height.toFloat()
            // Compose trims a line taller than its font; the web's unit is as tall as the line.
            val spare = ((style.lineHeight.toPx() - height) / 2f).coerceAtLeast(0f)
            val left = minOf(whole.getBoundingBox(range.start).left, whole.getBoundingBox(range.end - 1).left)
            withTransform({
                translate(left, whole.getLineBaseline(whole.getLineForOffset(range.start)) - unit.firstBaseline)
                if (units.masked) clipRect(0f, -spare, width, height + spare)
                translate(0f, frame.translateYEm * fontPx)
                scale(frame.scale, frame.scale, Offset(width / 2f, height / 2f))
                rotate(frame.rotateDeg, Offset(width / 2f, height / 2f))
            }) {
                if (frame.opacity >= 1f) drawText(unit) else {
                    // A layer of its own: the opacity reaches the marks' colours too.
                    fade.alpha = frame.opacity
                    drawContext.canvas.saveLayer(Rect(-fontPx, -fontPx, width + fontPx, height + fontPx), fade)
                    drawText(unit)
                    drawContext.canvas.restore()
                }
            }
        }
    }
}

@Composable
private fun rememberAnimatedTextRender(
    rawText: String,
    marks: Map<String, OimTextMarkStyle>,
    palette: Map<String, String>,
    style: OimLayerStyle,
    canvasUnitPx: Float,
    playTrigger: Int,
    disableAnimations: Boolean
): AnimatedTextRender {
    val fillBase = remember(rawText, marks, palette) {
        buildMarkedAnnotatedString(
            rawText = rawText,
            marks = marks,
            palette = palette,
            includeHighlightBackground = true
        )
    }
    val plainBase = remember(rawText, marks, palette) {
        buildMarkedAnnotatedString(
            rawText = rawText,
            marks = marks,
            palette = palette,
            includeHighlightBackground = false
        )
    }

    val effect = style.textAnimationType?.trim()?.lowercase()?.ifBlank { null }
    val isEntrance = OimTextAnimator.isEntranceEffect(effect)
    val isTypewriter = OimTextAnimator.isTypewriterEffect(effect)
    val isWave = OimTextAnimator.isWaveEffect(effect)
    val isGlitch = OimTextAnimator.isGlitchEffect(effect)
    if (effect == null || fillBase.isEmpty() || disableAnimations || !isEntrance && !isTypewriter && !isWave && !isGlitch) {
        return AnimatedTextRender(fillText = fillBase, plainText = plainBase)
    }

    val delay = (style.textAnimationDelay ?: 0.0).coerceAtLeast(0.0)
    val speed = style.textAnimationSpeed
    val ranges = remember(fillBase.text, effect) {
        if (isEntrance || isWave) OimTextAnimator.unitRanges(fillBase.text, effect).map { TextRange(it.first, it.last + 1) } else emptyList()
    }
    // How long the text keeps changing: an entrance ends, a typewriter then only blinks, the rest never stops.
    val endSec = when {
        isEntrance -> OimTextAnimator.entranceTotalDurationSec(ranges.size, speed ?: OimTextAnimator.DEFAULT_ENTRANCE_STAGGER, delay)
        isTypewriter -> delay + fillBase.length / maxOf(0.1, speed ?: OimTextAnimator.DEFAULT_TYPEWRITER_SPEED) + 0.05
        else -> Double.POSITIVE_INFINITY
    }
    val elapsed = remember(fillBase, effect, speed, delay, playTrigger) { mutableStateOf(0.0) }
    LaunchedEffect(elapsed) {
        var startNanos = -1L
        while (true) {
            withFrameNanos { frameNanos ->
                if (startNanos < 0L) startNanos = frameNanos
                elapsed.value = (frameNanos - startNanos) / 1_000_000_000.0
            }
            if (elapsed.value >= endSec) {
                if (!isTypewriter || !style.typewriterCursor) break
                kotlinx.coroutines.delay(50)
            }
        }
    }

    if (isTypewriter) {
        val typed by remember(elapsed) {
            derivedStateOf {
                val count = OimTextAnimator.typewriterVisibleCount(fillBase.length, elapsed.value, speed ?: OimTextAnimator.DEFAULT_TYPEWRITER_SPEED, delay)
                count to OimTextAnimator.typewriterCursorVisible(elapsed.value)
            }
        }
        fun typedOf(base: AnnotatedString) = buildAnnotatedString {
            append(base.subSequence(0, typed.first.coerceAtMost(base.length)))
            // The cursor keeps its place when hidden, so the line does not jump.
            if (style.typewriterCursor) {
                if (typed.second) append("|") else withStyle(SpanStyle(color = Color.Transparent)) { append("|") }
            }
        }
        return AnimatedTextRender(fillText = typedOf(fillBase), plainText = typedOf(plainBase), animated = true)
    }

    if (isGlitch) {
        val glitch by remember(elapsed, style.textAnimationIntensity) {
            derivedStateOf {
                OimTextAnimator.calculateGlitchRenderState(effect, elapsed.value, speed ?: 1.0, delay, style.textAnimationIntensity ?: 50.0)
            }
        }
        return AnimatedTextRender(fillText = fillBase, plainText = plainBase, glitchState = glitch, animated = true)
    }

    val units = remember(elapsed, ranges, canvasUnitPx) {
        TextUnits(ranges, masked = effect == "reveal-mask") { i, fontPx ->
            if (isWave) TextUnitFrame(1f, OimTextAnimator.waveOffsetPx(i, elapsed.value, speed ?: 0.05, delay) * canvasUnitPx / fontPx, 1f, 0f)
            else OimTextAnimator.entranceFrameAt(effect, elapsed.value, i, speed ?: OimTextAnimator.DEFAULT_ENTRANCE_STAGGER, delay)
        }
    }
    return AnimatedTextRender(fillText = fillBase, plainText = plainBase, units = units, animated = true)
}

@Composable
private fun OimCroppedImage(
    bitmap: ImageBitmap,
    fill: OimImageFill,
    contentDescription: String?,
    colorFilter: ColorFilter?,
    blurSigmaPx: Float = 0f
) {
    val semanticMod = if (!contentDescription.isNullOrBlank()) {
        Modifier.semantics { this.contentDescription = contentDescription }
    } else Modifier
    val hasCrop = fill.cropX != null || fill.cropY != null || fill.cropZoom != 1f
    val cropXPct = (fill.cropX ?: 50f).coerceIn(0f, 100f)
    val cropYPct = (fill.cropY ?: 50f).coerceIn(0f, 100f)
    val zoom = fill.cropZoom.coerceAtLeast(0.1f)

    fun computePlacementRect(width: Float, height: Float): RectF {
        val imgW = bitmap.width.toFloat().coerceAtLeast(1f)
        val imgH = bitmap.height.toFloat().coerceAtLeast(1f)
        val (dw, dh) = when {
            hasCrop -> {
                val s = maxOf(width / imgW, height / imgH) * zoom
                (imgW * s) to (imgH * s)
            }
            fill.fit.equals("contain", ignoreCase = true) || fill.fit.equals("scale-down", ignoreCase = true) -> {
                val s = minOf(width / imgW, height / imgH)
                (imgW * s) to (imgH * s)
            }
            fill.fit.equals("fill", ignoreCase = true) -> width to height
            else -> {
                val s = maxOf(width / imgW, height / imgH)
                (imgW * s) to (imgH * s)
            }
        }
        val dx = (width - dw) * (cropXPct / 100f)
        val dy = (height - dh) * (cropYPct / 100f)
        return RectF(dx, dy, dx + dw, dy + dh)
    }

    if (blurSigmaPx > 0.25f) {
        BoxWithConstraints(modifier = semanticMod.fillMaxSize().clipToBounds()) {
            val wPx = constraints.maxWidth.coerceAtLeast(1)
            val hPx = constraints.maxHeight.coerceAtLeast(1)
            val blurredImage = remember(
                bitmap,
                wPx,
                hPx,
                blurSigmaPx,
                cropXPct,
                cropYPct,
                zoom,
                fill.fit,
                fill.flipX,
                fill.flipY
            ) {
                val dstRect = computePlacementRect(wPx.toFloat(), hPx.toFloat())
                val offscreen = Bitmap.createBitmap(wPx, hPx, Bitmap.Config.ARGB_8888)
                val canvas = AndroidCanvas(offscreen)
                if (fill.flipX || fill.flipY) {
                    canvas.scale(
                        if (fill.flipX) -1f else 1f,
                        if (fill.flipY) -1f else 1f,
                        wPx / 2f,
                        hPx / 2f
                    )
                }
                val paint = AndroidPaint(AndroidPaint.ANTI_ALIAS_FLAG or AndroidPaint.FILTER_BITMAP_FLAG)
                canvas.drawBitmap(
                    bitmap.asAndroidBitmap(),
                    null,
                    dstRect,
                    paint
                )
                val blurred = blurBitmapGaussian(offscreen, blurSigmaPx)
                if (blurred !== offscreen) offscreen.recycle()
                blurred.asImageBitmap()
            }
            Canvas(modifier = Modifier.fillMaxSize()) {
                drawImage(
                    image = blurredImage,
                    dstOffset = IntOffset.Zero,
                    dstSize = IntSize(size.width.roundToInt().coerceAtLeast(1), size.height.roundToInt().coerceAtLeast(1)),
                    alpha = fill.opacity,
                    colorFilter = colorFilter
                )
            }
        }
        return
    }

    Canvas(modifier = semanticMod.fillMaxSize().clipToBounds()) {
        val dstRect = computePlacementRect(size.width, size.height)

        withTransform({
            if (fill.flipX || fill.flipY) {
                scale(
                    scaleX = if (fill.flipX) -1f else 1f,
                    scaleY = if (fill.flipY) -1f else 1f,
                    pivot = Offset(size.width / 2f, size.height / 2f)
                )
            }
        }) {
            drawImage(
                image = bitmap,
                dstOffset = IntOffset(dstRect.left.roundToInt(), dstRect.top.roundToInt()),
                dstSize = IntSize(dstRect.width().roundToInt().coerceAtLeast(1), dstRect.height().roundToInt().coerceAtLeast(1)),
                alpha = fill.opacity,
                colorFilter = colorFilter
            )
        }
    }
}

private fun tintAnnotatedTextSilhouette(src: AnnotatedString, tint: Color): AnnotatedString {
    if (src.spanStyles.isEmpty()) return src
    return buildAnnotatedString {
        append(src.text)
        src.spanStyles.forEach { range ->
            val orig = range.item
            val mappedColor = if (orig.color != Color.Unspecified) {
                tint.copy(alpha = (tint.alpha * orig.color.alpha).coerceIn(0f, 1f))
            } else {
                Color.Unspecified
            }
            addStyle(orig.copy(color = mappedColor, background = Color.Transparent), range.start, range.end)
        }
    }
}

private fun isLayerBlurHandledInternally(layer: OimLayer): Boolean {
    // A colour or a lone gradient fill: blurred in software (Modifier.blur is a no-op below API 31).
    if (layer.kind == OimLayerKind.GEO &&
        layer.style.imageFill == null &&
        layer.style.patternFill == null &&
        layer.style.generativeFill == null
    ) {
        return true
    }
    if (layer.kind == OimLayerKind.TEXT &&
        layer.style.artistic == null &&
        layer.style.textMarks.isEmpty() &&
        layer.style.dropCapLines <= 0 &&
        layer.style.blockHighlightHex.isNullOrBlank() &&
        (layer.style.backgroundColorHex.isBlank() || layer.style.backgroundColorHex.equals("#00000000", ignoreCase = true)) &&
        layer.style.borderWidthRatio <= 0f &&
        layer.style.textAnimationType.isNullOrBlank() &&
        !layer.style.shadowEnabled &&
        !layer.style.glowEnabled
    ) {
        return true
    }
    return false
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawAndroidBlurredPath(
    path: AndroidPath,
    fillColor: Color,
    strokeColor: Color,
    strokeWidthPx: Float,
    blurSigmaPx: Float,
    cap: AndroidPaint.Cap = AndroidPaint.Cap.BUTT,
    join: AndroidPaint.Join = AndroidPaint.Join.MITER
) {
    val mask = createCssBlurMaskFilter(blurSigmaPx)
    drawIntoCanvas { composeCanvas ->
        val native = composeCanvas.nativeCanvas
        if (fillColor != Color.Transparent) {
            val fillPaint = AndroidPaint(AndroidPaint.ANTI_ALIAS_FLAG).apply {
                style = AndroidPaint.Style.FILL
                color = fillColor.toArgb()
                maskFilter = mask
            }
            native.drawPath(path, fillPaint)
        }
        if (strokeColor != Color.Transparent && strokeWidthPx > 0f) {
            val strokePaint = AndroidPaint(AndroidPaint.ANTI_ALIAS_FLAG).apply {
                style = AndroidPaint.Style.STROKE
                strokeWidth = strokeWidthPx
                strokeCap = cap
                strokeJoin = join
                color = strokeColor.toArgb()
                maskFilter = mask
            }
            native.drawPath(path, strokePaint)
        }
    }
}

/** [stroke] drawn opaque, then the gradient of the whole box kept only where it is (the web's gradient on the stroke). */
internal fun androidx.compose.ui.graphics.drawscope.DrawScope.drawGradientStroke(
    gradient: media.oim.sdk.model.OimGradientFill,
    palette: Map<String, String>,
    strokeWidthPx: Float,
    stroke: androidx.compose.ui.graphics.drawscope.DrawScope.() -> Unit
) {
    val brush = oimGradientBrush(gradient, palette) as? androidx.compose.ui.graphics.ShaderBrush ?: return
    // Half the stroke lies past the box, so the paint reaches there with the shader of the box.
    val shader = androidx.compose.ui.graphics.ShaderBrush(brush.createShader(size))
    val reach = Rect(-strokeWidthPx, -strokeWidthPx, size.width + strokeWidthPx, size.height + strokeWidthPx)
    drawIntoCanvas { it.saveLayer(reach, androidx.compose.ui.graphics.Paint()) }
    stroke()
    drawRect(shader, topLeft = reach.topLeft, size = reach.size, blendMode = BlendMode.SrcIn)
    drawIntoCanvas { it.restore() }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawGeoShape(
    geoShape: String,
    svgPath: String?,
    svgPaths: List<OimSvgPathItem>,
    svgViewBox: String?,
    palette: Map<String, String>,
    fillColor: Color,
    strokeColor: Color,
    strokeWidthPx: Float,
    cornerRadiusPx: Float,
    cornerRadiiPx: FloatArray? = null,
    tintOverride: Color? = null,
    blurSigmaPx: Float = 0f,
    trimStart: Float = 0f,
    trimEnd: Float = 1f,
    strokeStyle: String? = null,
    /** One canvas px on screen: a figure's dashes are measured in it. */
    dashUnitPx: Float = 1f,
    insetPx: Float = if (strokeColor.alpha > 0f) strokeWidthPx / 2f else 0f
) {
    // shortcut: a blurred copy (shadow, glow) keeps the whole outline; trim it too if a file shows the halo.
    if (svgPaths.isEmpty() && blurSigmaPx <= 0.1f && isStyledStroke(trimStart, trimEnd, strokeStyle)) {
        drawGeoShape(geoShape, svgPath, svgPaths, svgViewBox, palette, fillColor, Color.Transparent, 0f, cornerRadiusPx, cornerRadiiPx, tintOverride, insetPx = insetPx)
        if (strokeColor.alpha > 0f && strokeWidthPx > 0f) {
            val outline = geoOutline(geoShape, svgPath, svgViewBox, size, strokeWidthPx, cornerRadiiPx?.firstOrNull() ?: cornerRadiusPx)
            val figure = !svgPath.isNullOrBlank() || presetSilhouette(geoShape.lowercase(), size.width, size.height) != null
            if (figure) drawStrokePieces(outline, strokeColor, strokeWidthPx, trimStart, trimEnd, strokeStyle, StrokeCap.Round, StrokeJoin.Round, dashUnitPx)
            else drawStrokePieces(outline, strokeColor, strokeWidthPx, trimStart, trimEnd, strokeStyle, if (strokeStyle.isNullOrBlank() || strokeStyle == "solid") StrokeCap.Round else StrokeCap.Butt)
        }
        return
    }
    val vbParts = svgViewBox?.trim()?.split(Regex("[\\s,]+"))?.mapNotNull { it.toFloatOrNull() }
    val minX = vbParts?.getOrNull(0) ?: 0f
    val minY = vbParts?.getOrNull(1) ?: 0f

    if (svgPaths.isNotEmpty()) {
        val vbW = vbParts?.getOrNull(2)?.takeIf { it > 0f } ?: 24f
        val vbH = vbParts?.getOrNull(3)?.takeIf { it > 0f } ?: 24f
        val uniformScale = minOf(size.width / vbW, size.height / vbH)
        val offsetX = (size.width - vbW * uniformScale) / 2f
        val offsetY = (size.height - vbH * uniformScale) / 2f
        val androidMatrix = AndroidMatrix().apply {
            setTranslate(-minX, -minY)
            postScale(uniformScale, uniformScale)
            postTranslate(offsetX, offsetY)
        }
        val layerFillFallback = fillColor.takeIf { it.alpha > 0f } ?: strokeColor
        val layerStrokeFallback = strokeColor.takeIf { it.alpha > 0f } ?: fillColor
        val itemMatrix = AndroidMatrix()
        val matrixVals = FloatArray(9)

        svgPaths.forEach { item ->
            val parsed = runCatching { parsedCopy(item.d) }.getOrNull() ?: return@forEach
            val androidPath = parsed.asAndroidPath()
            itemMatrix.reset()
            val tr = item.transform
            if (tr != null && tr.size == 6) {
                itemMatrix.setValues(
                    floatArrayOf(
                        tr[0], tr[2], tr[4],
                        tr[1], tr[3], tr[5],
                        0f, 0f, 1f
                    )
                )
            }
            itemMatrix.postConcat(androidMatrix)
            androidPath.transform(itemMatrix)
            androidPath.fillType = if (item.fillRule.equals("evenodd", ignoreCase = true)) {
                android.graphics.Path.FillType.EVEN_ODD
            } else {
                android.graphics.Path.FillType.WINDING
            }
            val itemOpacity = item.opacity.coerceIn(0f, 1f)
            val baseFill = when {
                item.fill.equals("currentColor", ignoreCase = true) -> layerFillFallback
                !item.fill.isNullOrBlank() && !item.fill.equals("none", ignoreCase = true) ->
                    parseOimColor(item.fill, palette, Color.Transparent)
                else -> Color.Transparent
            }
            val baseStroke = when {
                item.stroke.equals("currentColor", ignoreCase = true) -> layerStrokeFallback
                !item.stroke.isNullOrBlank() && !item.stroke.equals("none", ignoreCase = true) ->
                    parseOimColor(item.stroke, palette, Color.Transparent)
                else -> Color.Transparent
            }
            val resolvedFill = if (tintOverride != null) {
                if (baseFill.alpha > 0f || baseStroke.alpha == 0f) {
                    tintOverride.copy(alpha = (tintOverride.alpha * itemOpacity).coerceIn(0f, 1f))
                } else {
                    Color.Transparent
                }
            } else {
                baseFill.copy(alpha = (baseFill.alpha * itemOpacity).coerceIn(0f, 1f))
            }
            val resolvedStroke = if (tintOverride != null) {
                if (baseStroke.alpha > 0f) {
                    tintOverride.copy(alpha = (tintOverride.alpha * itemOpacity).coerceIn(0f, 1f))
                } else {
                    Color.Transparent
                }
            } else {
                baseStroke.copy(alpha = (baseStroke.alpha * itemOpacity).coerceIn(0f, 1f))
            }
            itemMatrix.getValues(matrixVals)
            val det = matrixVals[0] * matrixVals[4] - matrixVals[1] * matrixVals[3]
            val itemScale = sqrt(abs(det)).coerceAtLeast(0.01f)
            val pathStrokePx = (item.strokeWidth ?: 1f) * itemScale
            if (blurSigmaPx > 0.1f) {
                val androidCap = when (item.cap?.lowercase()) {
                    "round" -> AndroidPaint.Cap.ROUND
                    "square" -> AndroidPaint.Cap.SQUARE
                    else -> AndroidPaint.Cap.BUTT
                }
                val androidJoin = when (item.join?.lowercase()) {
                    "round" -> AndroidPaint.Join.ROUND
                    "bevel" -> AndroidPaint.Join.BEVEL
                    else -> AndroidPaint.Join.MITER
                }
                drawAndroidBlurredPath(
                    path = androidPath,
                    fillColor = resolvedFill,
                    strokeColor = resolvedStroke,
                    strokeWidthPx = pathStrokePx,
                    blurSigmaPx = blurSigmaPx,
                    cap = androidCap,
                    join = androidJoin
                )
            } else {
                val gradient = item.fillGradient?.takeIf { tintOverride == null }
                if (gradient != null) {
                    drawPath(parsed, pathGradientBrush(gradient, parsed.getBounds(), itemMatrix, itemScale, palette), alpha = itemOpacity)
                } else if (resolvedFill.alpha > 0f) {
                    drawPath(parsed, resolvedFill)
                }
                if (resolvedStroke.alpha > 0f && pathStrokePx > 0f) {
                    val cap = when (item.cap?.lowercase()) {
                        "round" -> StrokeCap.Round
                        "square" -> StrokeCap.Square
                        else -> StrokeCap.Butt
                    }
                    val join = when (item.join?.lowercase()) {
                        "round" -> StrokeJoin.Round
                        "bevel" -> StrokeJoin.Bevel
                        else -> StrokeJoin.Miter
                    }
                    val dash = item.dash
                    if (dash != null) {
                        strokePieces(androidPath, trimStart, trimEnd, dash[0] * itemScale, dash[1] * itemScale).forEach {
                            drawPath(it.asComposePath(), resolvedStroke, style = Stroke(pathStrokePx, cap = cap, join = join))
                        }
                    } else {
                        drawStrokePieces(parsed, resolvedStroke, pathStrokePx, trimStart, trimEnd, null, cap, join)
                    }
                }
            }
        }
        return
    }

    if (!svgPath.isNullOrBlank()) {
        val parsed = runCatching { parsedCopy(svgPath) }.getOrNull()
        if (parsed != null) {
            val vbW = vbParts?.getOrNull(2)?.takeIf { it > 0f } ?: 100f
            val vbH = vbParts?.getOrNull(3)?.takeIf { it > 0f } ?: 100f
            val androidMatrix = AndroidMatrix().apply {
                setTranslate(-minX, -minY)
                postScale(size.width / vbW, size.height / vbH)
            }
            val androidPath = parsed.asAndroidPath().apply { transform(androidMatrix) }
            if (blurSigmaPx > 0.1f) {
                drawAndroidBlurredPath(androidPath, fillColor, strokeColor, strokeWidthPx, blurSigmaPx)
            } else {
                if (fillColor != Color.Transparent) drawPath(parsed, fillColor)
                if (strokeColor != Color.Transparent && strokeWidthPx > 0f) {
                    drawPath(parsed, strokeColor, style = Stroke(strokeWidthPx, cap = StrokeCap.Round, join = StrokeJoin.Round))
                }
            }
            return
        }
    }

    // The core catalogue first, as the clip shape does (CANONICAL: presetPath): a name missing
    // from the list below (burst, arrow, heart...) used to fall through to a rectangle.
    presetSilhouette(geoShape.lowercase(), size.width, size.height, insetPx)?.takeUnless { geoShape.equals("line", ignoreCase = true) }?.let { preset ->
        if (blurSigmaPx > 0.1f) {
            drawAndroidBlurredPath(preset.asAndroidPath(), fillColor, strokeColor, strokeWidthPx, blurSigmaPx)
        } else {
            if (fillColor != Color.Transparent) drawPath(preset, fillColor)
            if (strokeColor != Color.Transparent && strokeWidthPx > 0f) {
                drawPath(preset, strokeColor, style = Stroke(strokeWidthPx, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        }
        return
    }

    if (blurSigmaPx > 0.1f) {
        val path = when (geoShape.lowercase()) {
            "circle" -> AndroidPath().apply {
                addOval(RectF(0f, 0f, size.width, size.height), AndroidPath.Direction.CW)
            }
            "pill" -> {
                val r = minOf(size.width, size.height) / 2f
                AndroidPath().apply {
                    addRoundRect(RectF(0f, 0f, size.width, size.height), r, r, AndroidPath.Direction.CW)
                }
            }
            "triangle" -> AndroidPath().apply {
                moveTo(size.width / 2f, 0f)
                lineTo(size.width, size.height)
                lineTo(0f, size.height)
                close()
            }
            "diamond" -> AndroidPath().apply {
                moveTo(size.width / 2f, 0f)
                lineTo(size.width, size.height / 2f)
                lineTo(size.width / 2f, size.height)
                lineTo(0f, size.height / 2f)
                close()
            }
            "pentagon" -> buildRegularPolygonPath(5, size.width, size.height).asAndroidPath()
            "hexagon" -> buildRegularPolygonPath(6, size.width, size.height).asAndroidPath()
            "octagon" -> buildRegularPolygonPath(8, size.width, size.height).asAndroidPath()
            "star" -> buildStarPath(5, size.width, size.height).asAndroidPath()
            "line" -> AndroidPath().apply {
                moveTo(0f, size.height / 2f)
                lineTo(size.width, size.height / 2f)
            }
            else -> AndroidPath().apply {
                if (cornerRadiiPx != null && cornerRadiiPx.size == 4 && cornerRadiiPx.any { abs(it - cornerRadiiPx[0]) > 0.1f }) {
                    addRoundRect(
                        RectF(0f, 0f, size.width, size.height),
                        floatArrayOf(
                            cornerRadiiPx[0], cornerRadiiPx[0],
                            cornerRadiiPx[1], cornerRadiiPx[1],
                            cornerRadiiPx[2], cornerRadiiPx[2],
                            cornerRadiiPx[3], cornerRadiiPx[3]
                        ),
                        AndroidPath.Direction.CW
                    )
                } else {
                    addRoundRect(RectF(0f, 0f, size.width, size.height), cornerRadiusPx, cornerRadiusPx, AndroidPath.Direction.CW)
                }
            }
        }
        if (geoShape.equals("line", ignoreCase = true)) {
            val lineColor = strokeColor.takeIf { it.alpha > 0f } ?: fillColor
            if (lineColor.alpha > 0f) {
                drawAndroidBlurredPath(path, Color.Transparent, lineColor, strokeWidthPx.coerceAtLeast(1f), blurSigmaPx)
            }
        } else {
            drawAndroidBlurredPath(path, fillColor, strokeColor, strokeWidthPx, blurSigmaPx)
        }
        return
    }

    when (geoShape.lowercase()) {
        "circle" -> {
            if (fillColor != Color.Transparent) drawOval(fillColor)
            if (strokeColor != Color.Transparent && strokeWidthPx > 0f) drawOval(strokeColor, style = Stroke(strokeWidthPx))
        }
        "pill" -> {
            val r = minOf(size.width, size.height) / 2f
            if (fillColor != Color.Transparent) drawRoundRect(fillColor, cornerRadius = CornerRadius(r, r))
            if (strokeColor != Color.Transparent && strokeWidthPx > 0f) {
                drawRoundRect(strokeColor, cornerRadius = CornerRadius(r, r), style = Stroke(strokeWidthPx))
            }
        }
        "triangle" -> {
            val p = Path().apply {
                moveTo(size.width / 2f, 0f)
                lineTo(size.width, size.height)
                lineTo(0f, size.height)
                close()
            }
            if (fillColor != Color.Transparent) drawPath(p, fillColor)
            if (strokeColor != Color.Transparent && strokeWidthPx > 0f) drawPath(p, strokeColor, style = Stroke(strokeWidthPx))
        }
        "diamond" -> {
            val p = Path().apply {
                moveTo(size.width / 2f, 0f)
                lineTo(size.width, size.height / 2f)
                lineTo(size.width / 2f, size.height)
                lineTo(0f, size.height / 2f)
                close()
            }
            if (fillColor != Color.Transparent) drawPath(p, fillColor)
            if (strokeColor != Color.Transparent && strokeWidthPx > 0f) drawPath(p, strokeColor, style = Stroke(strokeWidthPx))
        }
        "pentagon" -> drawRegularPolygon(5, fillColor, strokeColor, strokeWidthPx)
        "hexagon" -> drawRegularPolygon(6, fillColor, strokeColor, strokeWidthPx)
        "octagon" -> drawRegularPolygon(8, fillColor, strokeColor, strokeWidthPx)
        "star" -> drawStar(5, fillColor, strokeColor, strokeWidthPx)
        "line" -> {
            val lineColor = strokeColor.takeIf { it.alpha > 0f } ?: fillColor
            if (lineColor.alpha > 0f) {
                val width = strokeWidthPx.coerceAtLeast(1f)
                val i = (width / 2f).coerceAtMost(minOf(size.width, size.height) / 4f)
                drawLine(
                    color = lineColor,
                    start = Offset(i, size.height / 2f),
                    end = Offset(size.width - i, size.height / 2f),
                    strokeWidth = width,
                    cap = StrokeCap.Round
                )
            }
        }
        else -> {
            if (cornerRadiiPx != null && cornerRadiiPx.size == 4 && cornerRadiiPx.any { abs(it - cornerRadiiPx[0]) > 0.1f }) {
                val p = Path().apply {
                    addRoundRect(
                        RoundRect(
                            left = 0f,
                            top = 0f,
                            right = size.width,
                            bottom = size.height,
                            topLeftCornerRadius = CornerRadius(cornerRadiiPx[0], cornerRadiiPx[0]),
                            topRightCornerRadius = CornerRadius(cornerRadiiPx[1], cornerRadiiPx[1]),
                            bottomRightCornerRadius = CornerRadius(cornerRadiiPx[2], cornerRadiiPx[2]),
                            bottomLeftCornerRadius = CornerRadius(cornerRadiiPx[3], cornerRadiiPx[3])
                        )
                    )
                }
                if (fillColor != Color.Transparent) drawPath(p, fillColor)
                if (strokeColor != Color.Transparent && strokeWidthPx > 0f) {
                    drawPath(p, strokeColor, style = Stroke(strokeWidthPx))
                }
            } else {
                if (fillColor != Color.Transparent) {
                    drawRoundRect(fillColor, cornerRadius = CornerRadius(cornerRadiusPx, cornerRadiusPx))
                }
                if (strokeColor != Color.Transparent && strokeWidthPx > 0f) {
                    drawRoundRect(strokeColor, cornerRadius = CornerRadius(cornerRadiusPx, cornerRadiusPx), style = Stroke(strokeWidthPx))
                }
            }
        }
    }
}

/**
 * The outline a trimmed or dashed stroke follows. A rectangle is drawn as a path inset by half the
 * stroke that starts after its top-left corner, as the web's (scene boxOutline).
 */
private fun geoOutline(geoShape: String, svgPath: String?, svgViewBox: String?, size: Size, strokeWidthPx: Float, cornerPx: Float): Path {
    val w = size.width
    val h = size.height
    if (!svgPath.isNullOrBlank()) {
        runCatching { parsedCopy(svgPath) }.getOrNull()?.let { parsed ->
            val vb = svgViewBox?.trim()?.split(Regex("[\\s,]+"))?.mapNotNull { it.toFloatOrNull() }
            val vbW = vb?.getOrNull(2)?.takeIf { it > 0f } ?: 100f
            val vbH = vb?.getOrNull(3)?.takeIf { it > 0f } ?: 100f
            val m = AndroidMatrix().apply {
                setTranslate(-(vb?.getOrNull(0) ?: 0f), -(vb?.getOrNull(1) ?: 0f))
                postScale(w / vbW, h / vbH)
            }
            return parsed.asAndroidPath().apply { transform(m) }.asComposePath()
        }
    }
    presetSilhouette(geoShape.lowercase(), w, h, strokeWidthPx / 2f)?.let { return it }
    return when (geoShape.lowercase()) {
        "circle" -> Path().apply { addOval(Rect(0f, 0f, w, h)) }
        "pill" -> Path().apply { val r = minOf(w, h) / 2f; addRoundRect(RoundRect(0f, 0f, w, h, CornerRadius(r, r))) }
        "triangle" -> Path().apply { moveTo(w / 2f, 0f); lineTo(w, h); lineTo(0f, h); close() }
        "diamond" -> Path().apply { moveTo(w / 2f, 0f); lineTo(w, h / 2f); lineTo(w / 2f, h); lineTo(0f, h / 2f); close() }
        "pentagon" -> buildRegularPolygonPath(5, w, h)
        "hexagon" -> buildRegularPolygonPath(6, w, h)
        "octagon" -> buildRegularPolygonPath(8, w, h)
        "star" -> buildStarPath(5, w, h)
        "line" -> Path().apply { moveTo(0f, h / 2f); lineTo(w, h / 2f) }
        // shortcut: one radius (corners[0]) for all four corners, as the web's trimmed outline.
        else -> rectOutline(w, h, strokeWidthPx / 2f, cornerPx)
    }
}

private fun buildRegularPolygonPath(sides: Int, width: Float, height: Float): Path {
    val cx = width / 2f
    val cy = height / 2f
    val rx = width / 2f
    val ry = height / 2f
    return Path().apply {
        for (i in 0 until sides) {
            val angle = -PI / 2.0 + (2.0 * PI * i / sides)
            val x = cx + (rx * cos(angle)).toFloat()
            val y = cy + (ry * sin(angle)).toFloat()
            if (i == 0) moveTo(x, y) else lineTo(x, y)
        }
        close()
    }
}

private fun buildStarPath(points: Int, width: Float, height: Float): Path {
    val cx = width / 2f
    val cy = height / 2f
    val outerR = minOf(width, height) / 2f
    val innerR = outerR * 0.42f
    return Path().apply {
        for (i in 0 until points * 2) {
            val r = if (i % 2 == 0) outerR else innerR
            val angle = -PI / 2.0 + (PI * i / points)
            val x = cx + (r * cos(angle)).toFloat()
            val y = cy + (r * sin(angle)).toFloat()
            if (i == 0) moveTo(x, y) else lineTo(x, y)
        }
        close()
    }
}

private fun buildGeoClipShape(geoKindStr: String, cornerShape: RoundedCornerShape): Shape {
    // The core catalogue first, so the frame matches the web player's (CANONICAL: presetPath).
    if (presetSilhouette(geoKindStr.lowercase(), 100f, 100f) != null) {
        return GenericShape { size, _ -> presetSilhouette(geoKindStr.lowercase(), size.width, size.height)?.let { addPath(it) } }
    }
    return when (geoKindStr.lowercase()) {
        "circle" -> CircleShape
        "pill" -> RoundedCornerShape(50)
        "triangle" -> GenericShape { size, _ ->
            moveTo(size.width / 2f, 0f)
            lineTo(size.width, size.height)
            lineTo(0f, size.height)
            close()
        }
        "diamond" -> GenericShape { size, _ ->
            moveTo(size.width / 2f, 0f)
            lineTo(size.width, size.height / 2f)
            lineTo(size.width / 2f, size.height)
            lineTo(0f, size.height / 2f)
            close()
        }
        "pentagon" -> GenericShape { size, _ -> addPath(buildRegularPolygonPath(5, size.width, size.height)) }
        "hexagon" -> GenericShape { size, _ -> addPath(buildRegularPolygonPath(6, size.width, size.height)) }
        "octagon" -> GenericShape { size, _ -> addPath(buildRegularPolygonPath(8, size.width, size.height)) }
        "star" -> GenericShape { size, _ -> addPath(buildStarPath(5, size.width, size.height)) }
        else -> cornerShape
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawRegularPolygon(
    sides: Int,
    fillColor: Color,
    strokeColor: Color,
    strokeWidthPx: Float
) {
    val path = buildRegularPolygonPath(sides, size.width, size.height)
    if (fillColor != Color.Transparent) drawPath(path, fillColor)
    if (strokeColor != Color.Transparent && strokeWidthPx > 0f) drawPath(path, strokeColor, style = Stroke(strokeWidthPx))
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawStar(
    points: Int,
    fillColor: Color,
    strokeColor: Color,
    strokeWidthPx: Float
) {
    val path = buildStarPath(points, size.width, size.height)
    if (fillColor != Color.Transparent) drawPath(path, fillColor)
    if (strokeColor != Color.Transparent && strokeWidthPx > 0f) drawPath(path, strokeColor, style = Stroke(strokeWidthPx))
}

private fun buildCornerShape(
    radii: OimCornerRadii?,
    fallbackRatio: Float,
    canvasWidthPx: Float,
    canvasHeightPx: Float,
    naturalWidth: Int,
    density: androidx.compose.ui.unit.Density
): RoundedCornerShape {
    if (radii == null) {
        val dp = with(density) { (canvasWidthPx * fallbackRatio).toDp() }
        return RoundedCornerShape(dp)
    }
    fun toDp(dim: media.oim.sdk.model.OimDimension): Dp = with(density) {
        dim.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true).toDp()
    }
    return RoundedCornerShape(
        topStart = toDp(radii.topStart),
        topEnd = toDp(radii.topEnd),
        bottomEnd = toDp(radii.bottomEnd),
        bottomStart = toDp(radii.bottomStart)
    )
}

private fun buildComposeColorFilter(filter: OimFilterSpec?): ColorFilter? =
    filter?.let { cssFilterMatrix(mediaFilterCss(it)) }?.let(ColorFilter::colorMatrix)

/** Same order as `mediaFilterCss` in @oim-media/core: preset, brightness, contrast, saturate, hue-rotate (blur is drawn apart). */
internal fun mediaFilterCss(f: OimFilterSpec): String = buildList {
    f.preset?.let { FILTER_PRESET_CSS[it] }?.let(::add)
    if (f.brightness != 1f) add("brightness(${f.brightness})")
    if (f.contrast != 1f) add("contrast(${f.contrast})")
    if (f.saturate != 1f) add("saturate(${f.saturate})")
    if (f.hueRotateDeg != 0f) add("hue-rotate(${f.hueRotateDeg}deg)")
}.joinToString(" ")

private val MARK_TAG_REGEX = Regex("^\\{(/?)([a-z][a-z0-9-]{0,23})\\}")

private const val MARK_HIGHLIGHT_TAG = "oim-hl"

/**
 * CSS `text-decoration: underline` as Chrome draws it for Inter: from 0.0625em below each line's
 * baseline, 0.083em thick, across the line's ink.
 * shortcut: fixed em ratios measured on Inter, not read from each font's post table; fine until a vector with another font disagrees.
 */
private fun Modifier.underline(layout: () -> TextLayoutResult?, color: Color): Modifier = drawBehind {
    val l = layout() ?: return@drawBehind
    val em = l.layoutInput.style.fontSize.toPx()
    val paint = if (color.isSpecified) color else Color.Black
    for (line in 0 until l.lineCount) {
        val left = l.getLineLeft(line)
        val right = l.getLineRight(line)
        if (right <= left) continue
        drawRect(paint, Offset(left, l.getLineBaseline(line) + 0.0625f * em), Size(right - left, 0.083f * em))
    }
}

/**
 * marked-text.ts: a mark's highlight is a box behind its letters, padded (2px 4px) and rounded
 * (3px; pill round, box square), or a band over the lower 0.4em (underline-thick).
 * shortcut: CSS padding also pushes the letters after the mark 2 x paddingX to the right; here the box grows without moving them.
 */
private fun Modifier.markHighlights(text: AnnotatedString, layout: () -> TextLayoutResult?, scale: Float): Modifier {
    val marks = text.getStringAnnotations(MARK_HIGHLIGHT_TAG, 0, text.length)
    if (marks.isEmpty()) return this
    return drawBehind {
        val l = layout() ?: return@drawBehind
        for (m in marks) {
            if (m.end <= m.start || m.end > l.layoutInput.text.length) continue
            val (argb, style, radius, padX, padY) = m.item.split(';')
            val color = Color(argb.toInt())
            for (line in l.getLineForOffset(m.start)..l.getLineForOffset(m.end - 1)) {
                val from = maxOf(m.start, l.getLineStart(line))
                val to = minOf(m.end, l.getLineEnd(line, visibleEnd = true))
                if (to <= from) continue
                val a = l.getHorizontalPosition(from, usePrimaryDirection = true)
                val b = l.getHorizontalPosition(to, usePrimaryDirection = true)
                val px = padX.toFloat() * scale
                // The line box (1.25em) already spans the font's content area plus the 2px of paddingY the web adds.
                val top = l.getLineTop(line)
                val bottom = l.getLineBottom(line)
                val boxTop = if (style == "underline-thick") bottom - padY.toFloat() * scale - 0.4f * (bottom - top) / 1.25f else top
                val h = bottom - boxTop
                val r = minOf(radius.toFloat() * scale, h / 2f)
                drawRoundRect(color, Offset(minOf(a, b) - px, boxTop), Size(kotlin.math.abs(b - a) + 2 * px, h), CornerRadius(r, r))
            }
        }
    }
}

private fun buildMarkedAnnotatedString(
    rawText: String,
    marks: Map<String, OimTextMarkStyle>,
    palette: Map<String, String>,
    includeHighlightBackground: Boolean
): AnnotatedString {
    if (marks.isEmpty() || !rawText.contains('{')) return AnnotatedString(rawText)
    return buildAnnotatedString {
        var openMark: String? = null
        var i = 0
        fun emitText(s: String) {
            if (s.isEmpty()) return
            val style = openMark?.let { marks[it] }
            if (style == null) {
                append(s)
            } else {
                val fg = resolveSlotColor(style.colorRole, style.colorHex, palette, Color.Unspecified)
                val hl = if (includeHighlightBackground && (!style.highlightColorHex.isNullOrBlank() || !style.highlightColorRole.isNullOrBlank())) {
                    resolveSlotColor(style.highlightColorRole, style.highlightColorHex, palette, Color(0x59F59E0B))
                } else {
                    Color.Unspecified
                }
                if (hl != Color.Unspecified) {
                    val radius = when (style.highlightStyle) { "pill" -> 9999f; "box" -> 0f; else -> style.highlightRadius }
                    pushStringAnnotation(MARK_HIGHLIGHT_TAG, "${hl.toArgb()};${style.highlightStyle};$radius;${style.highlightPaddingX};${style.highlightPaddingY}")
                }
                pushStyle(
                    SpanStyle(
                        color = fg,
                        fontWeight = if (style.bold) FontWeight.Bold else null,
                        fontStyle = if (style.italic) FontStyle.Italic else null,
                        textDecoration = if (style.underline) TextDecoration.Underline else null
                    )
                )
                append(s)
                pop()
                if (hl != Color.Unspecified) pop()
            }
        }

        while (i < rawText.length) {
            val ch = rawText[i]
            if (ch == '{' || ch == '}') {
                if (i + 1 < rawText.length && rawText[i + 1] == ch) {
                    emitText(ch.toString())
                    i += 2
                    continue
                }
                if (ch == '{') {
                    val m = MARK_TAG_REGEX.find(rawText.substring(i))
                    if (m != null) {
                        val isClose = m.groupValues[1].isNotEmpty()
                        val name = m.groupValues[2]
                        if (name in marks) {
                            if (!isClose && openMark == null) {
                                openMark = name
                                i += m.value.length
                                continue
                            } else if (isClose && openMark == name) {
                                openMark = null
                                i += m.value.length
                                continue
                            }
                        }
                    }
                }
                emitText(ch.toString())
                i += 1
            } else {
                var j = i
                while (j < rawText.length && rawText[j] != '{' && rawText[j] != '}') j++
                emitText(rawText.substring(i, j))
                i = j
            }
        }
    }
}

/**
 * Where image fills decode. The parity test sets it to Dispatchers.Unconfined: under Robolectric a decode
 * that ended on another thread together with a second one could leave that layer on its fallback colour
 * (never on a device, checked 30 of 30 on an emulator).
 */
@VisibleForTesting
internal var imageDecodeDispatcher: kotlinx.coroutines.CoroutineDispatcher = Dispatchers.Default

/**
 * The picture in [src], a `data:` URI. In a still work it is decoded near the [width] by [height] px it is seen at
 * (0: not known); anywhere else whole, because the reader may zoom in.
 */
@Composable
private fun rememberPicture(src: String?, width: Float, height: Float): ImageBitmap? {
    val still = LocalStillWork.current != null
    val w = if (still) width else 0f
    val h = if (still) height else 0f
    val loaded by produceState<Pair<String, ImageBitmap?>?>(initialValue = null, src, w, h) {
        if (!src.isNullOrBlank()) value = src to withContext(imageDecodeDispatcher) { decodeDataUriBitmap(src, w, h) }
    }
    AwaitedByStillWork(done = src.isNullOrBlank() || loaded?.first == src)
    return loaded?.takeIf { it.first == src }?.second
}

/** The author's picture of a texture, at all its sizes: the one in [src], decoded once for every layer that shares it. */
@Composable
private fun rememberTexturePicture(src: String?): List<Bitmap>? {
    val loaded by produceState<Pair<String, List<Bitmap>?>?>(initialValue = null, src) {
        if (src != null) value = src to withContext(imageDecodeDispatcher) {
            OimTextures.picture(src) { decodeDataUriBitmap(src, 0f, 0f)?.asAndroidBitmap() }
        }
    }
    AwaitedByStillWork(done = src == null || loaded?.first == src)
    return loaded?.takeIf { it.first == src }?.second
}

private fun decodeDataUriBitmap(content: String, width: Float, height: Float): ImageBitmap? =
    traced("oim:decode-image") { decodeDataUriBitmapUntraced(content, width, height) }

/** The largest halving that still covers [width] by [height]. */
internal fun sampleSize(sourceWidth: Int, sourceHeight: Int, width: Float, height: Float): Int {
    if (width <= 0f || height <= 0f) return 1
    var n = 1
    while (sourceWidth / (n * 2) >= width && sourceHeight / (n * 2) >= height) n *= 2
    return n
}

private fun decodeDataUriBitmapUntraced(content: String, width: Float, height: Float): ImageBitmap? {
    if (!content.startsWith("data:image/")) return null
    val commaIdx = content.indexOf(',')
    if (commaIdx < 0) return null
    return try {
        val b64 = content.substring(commaIdx + 1)
        val bytes = Base64Codec.decode(b64)
        val options = BitmapFactory.Options()
        if (width > 0f && height > 0f) {
            options.inJustDecodeBounds = true
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            options.inSampleSize = sampleSize(options.outWidth, options.outHeight, width, height)
            options.inJustDecodeBounds = false
        }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.asImageBitmap()
    } catch (_: Exception) {
        null
    }
}

internal fun resolveSlotColor(
    role: String?,
    rawValue: String?,
    palette: Map<String, String>,
    fallback: Color
): Color {
    if (!role.isNullOrBlank()) {
        palette[role]?.let { roleColor ->
            return parseOimColor(roleColor, palette, fallback)
        }
    }
    return parseOimColor(rawValue, palette, fallback)
}

internal fun parseOimColor(raw: String?, palette: Map<String, String>, fallback: Color): Color =
    resolveOimColorString(raw, palette, fallback)

@Composable
private fun OimPixelPerfectGridOverlay(
    layers: List<OimLayer>,
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier) {
        val stepX = size.width / 10f
        val stepY = size.height / 10f
        val minorColor = Color(0x3322D3EE)
        val majorColor = Color(0x8822D3EE)

        for (i in 1..9) {
            val isCenter = i == 5
            drawLine(
                color = if (isCenter) majorColor else minorColor,
                start = Offset(stepX * i, 0f),
                end = Offset(stepX * i, size.height),
                strokeWidth = if (isCenter) 2f else 1f
            )
            drawLine(
                color = if (isCenter) majorColor else minorColor,
                start = Offset(0f, stepY * i),
                end = Offset(size.width, stepY * i),
                strokeWidth = if (isCenter) 2f else 1f
            )
        }

        layers.forEach { layer ->
            val cx = (layer.x.toFloat() / 100f) * size.width
            val cy = (layer.y.toFloat() / 100f) * size.height
            drawLine(OimAmberAccent, Offset(cx - 8f, cy), Offset(cx + 8f, cy), strokeWidth = 2f)
            drawLine(OimAmberAccent, Offset(cx, cy - 8f), Offset(cx, cy + 8f), strokeWidth = 2f)
            drawCircle(OimAmberAccent, radius = 3.5f, center = Offset(cx, cy))
        }
    }
}

@Composable
private fun OimRefusedSecurityGate(
    reason: String,
    computedHash: String,
    declaredHash: String,
    modifier: Modifier = Modifier
) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .background(
                Brush.linearGradient(
                    listOf(Color(0xFF1F0911), Color(0xFF12070D), Color(0xFF0E1015))
                )
            )
            .border(1.5.dp, OimCrimsonRefusal.copy(alpha = 0.85f), RoundedCornerShape(20.dp))
            .padding(20.dp)
            .testTag("oim_refused_security_gate")
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Surface(
                shape = CircleShape,
                color = OimCrimsonRefusal.copy(alpha = 0.18f),
                border = BorderStroke(1.dp, OimCrimsonRefusal.copy(alpha = 0.6f))
            ) {
                Icon(
                    imageVector = OimIcons.GppBad,
                    contentDescription = "OIM file refused: it was tampered with",
                    tint = OimCrimsonRefusal,
                    modifier = Modifier
                        .padding(14.dp)
                        .size(34.dp)
                )
            }
            Text(
                text = "Renderizado Bloqueado (is_refused = true)",
                style = OimType.titleMedium,
                color = Color(0xFFFECDD3),
                textAlign = TextAlign.Center
            )
            Text(
                text = reason,
                style = OimType.bodySmall,
                color = Color(0xFFFDA4AF),
                textAlign = TextAlign.Center
            )
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = Color(0x99090C12),
                border = BorderStroke(1.dp, OimCrimsonRefusal.copy(alpha = 0.35f))
            ) {
                Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)) {
                    Text(
                        text = "Esperado:  ${declaredHash.take(24)}…",
                        style = OimType.labelSmall,
                        color = Color(0xFF94A3B8)
                    )
                    Text(
                        text = "Calculado: ${computedHash.take(24)}…",
                        style = OimType.labelSmall,
                        color = OimCrimsonRefusal
                    )
                }
            }
        }
    }
}

/**
 * A window mask (CANONICAL_SPEC_2 3.11): its fill covers the whole canvas (only its own box
 * with the scope `group`) except its own silhouette, which stays a window onto the layers below; its stroke rings the silhouette.
 * Same result as applyWindowMask in @oim-media/scene.
 */
@Composable
private fun OimWindowMask(
    layer: OimLayer,
    naturalWidth: Int,
    naturalHeight: Int,
    canvasWidthPx: Float,
    canvasHeightPx: Float,
    palette: Map<String, String>
) {
    val scale = canvasWidthPx / naturalWidth.coerceAtLeast(1)
    val left = (layer.x / 100.0 * canvasWidthPx).toFloat()
    val top = (layer.y / 100.0 * canvasHeightPx).toFloat()
    val w = layer.widthDim?.resolvePx(canvasWidthPx, canvasHeightPx, naturalWidth, isHorizontal = true) ?: 0f
    val h = layer.heightDim?.resolvePx(canvasWidthPx, canvasHeightPx, naturalHeight, isHorizontal = false) ?: 0f
    if (w <= 0f || h <= 0f) return
    val fill = resolveSlotColor(layer.style.fillColorRole, layer.style.fillColorHex, palette, Color.Transparent)
    val stroke = resolveSlotColor(layer.style.strokeColorRole, layer.style.borderColorHex, palette, Color.Transparent)
    val strokeWidth = (layer.style.strokeWidthPx ?: 0f) * scale
    val window = androidx.compose.ui.geometry.Rect(left, top, left + w, top + h)
    val silhouette = maskSilhouette(layer.style.geoShape, window)
    // The fill (color, gradient or pattern) spans the canvas, clipped to everything but the window.
    val outside = androidx.compose.foundation.shape.GenericShape { size, _ ->
        fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd
        addPath(windowMaskPath(layer, window, size))
    }
    Box(Modifier.fillMaxSize().clip(outside).background(fill)) {
        layer.style.gradientFill?.let { OimGradientBox(gradient = it, palette = palette, modifier = Modifier.fillMaxSize()) }
        layer.style.patternFill?.let {
            OimPatternCanvas(pattern = it, palette = palette, canvasWidthPx = canvasWidthPx, naturalWidth = naturalWidth, modifier = Modifier.fillMaxSize())
        }
    }
    if (strokeWidth > 0f) {
        androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
            drawPath(silhouette, stroke, style = androidx.compose.ui.graphics.drawscope.Stroke(width = strokeWidth))
        }
    }
}

/** What a window mask paints: the canvas of [size], or only its [window] box, less its silhouette (evenodd). */
internal fun windowMaskPath(mask: OimLayer, window: Rect, size: Size) = Path().apply {
    fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd
    addRect(if (mask.style.maskInBox) window else Rect(0f, 0f, size.width, size.height))
    addPath(maskSilhouette(mask.style.geoShape, window))
}

/** Shows outside the mask's box and inside its figure, the player's evenodd clip path. */
private fun cutoutShape(mask: OimLayer, naturalWidth: Int, naturalHeight: Int) = androidx.compose.foundation.shape.GenericShape { size, _ ->
    // addPath keeps the segments, not the fill rule: set evenodd on the shape's own path too.
    fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd
    addPath(cutoutPath(mask, size, naturalWidth, naturalHeight))
}

/** The cutout's evenodd outline; [pad] grows the canvas rectangle so a blur of it keeps the canvas edge opaque. */
internal fun cutoutPath(mask: OimLayer, size: Size, naturalWidth: Int, naturalHeight: Int, pad: Float = 0f) = Path().apply {
    val left = (mask.x / 100.0 * size.width).toFloat()
    val top = (mask.y / 100.0 * size.height).toFloat()
    val w = mask.widthDim?.resolvePx(size.width, size.height, naturalWidth, isHorizontal = true) ?: 0f
    val h = mask.heightDim?.resolvePx(size.width, size.height, naturalHeight, isHorizontal = false) ?: 0f
    val box = androidx.compose.ui.geometry.Rect(left, top, left + w, top + h)
    fillType = androidx.compose.ui.graphics.PathFillType.EvenOdd
    addRect(androidx.compose.ui.geometry.Rect(-pad, -pad, size.width + pad, size.height + pad))
    addRect(box)
    addPath(maskSilhouette(mask.style.geoShape, box))
}

/**
 * A feathered cutout: the layers before it keep only where its outline, blurred by [featherPx] (a CSS standard
 * deviation), covers them, as the web's blurred mask image (scene applyCutoutMask).
 */
private fun Modifier.featheredCutout(mask: OimLayer, naturalWidth: Int, naturalHeight: Int, featherPx: Float) =
    graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }
        .drawWithContent {
            drawContent()
            val paint = AndroidPaint(AndroidPaint.ANTI_ALIAS_FLAG).apply {
                xfermode = android.graphics.PorterDuffXfermode(android.graphics.PorterDuff.Mode.DST_IN)
                maskFilter = android.graphics.BlurMaskFilter(cssSigmaToBlurRadius(featherPx), android.graphics.BlurMaskFilter.Blur.NORMAL)
            }
            val outline = cutoutPath(mask, size, naturalWidth, naturalHeight, pad = featherPx * 3)
            drawIntoCanvas { it.nativeCanvas.drawPath(outline.asAndroidPath(), paint) }
        }

/**
 * A single unpainted path is a custom frame (geometryOutline in @oim-media/core): its
 * viewBox is stretched over the box, like the web's preserveAspectRatio="none".
 */
private fun customFrameShape(paths: List<OimSvgPathItem>, viewBox: String?): Shape? {
    if (customFrameOutline(paths, viewBox, 1f, 1f) == null) return null
    return GenericShape { size, _ -> customFrameOutline(paths, viewBox, size.width, size.height)?.let { addPath(it) } }
}

private fun customFrameOutline(paths: List<OimSvgPathItem>, viewBox: String?, w: Float, h: Float): androidx.compose.ui.graphics.Path? {
    val only = paths.singleOrNull()?.takeIf { it.fill == null && it.stroke == null && it.transform == null } ?: return null
    val vb = viewBox?.trim()?.split(Regex("[\\s,]+"))?.mapNotNull { it.toFloatOrNull() }?.takeIf { it.size == 4 && it[2] > 0f && it[3] > 0f } ?: return null
    return parsedCopy(only.d).also {
        it.asAndroidPath().transform(AndroidMatrix().apply {
            setTranslate(-vb[0], -vb[1])
            postScale(w / vb[2], h / vb[3])
        })
    }
}

private fun boxShape(layer: OimLayer, naturalWidth: Int, naturalHeight: Int) = androidx.compose.foundation.shape.GenericShape { size, _ ->
    val left = (layer.x / 100.0 * size.width).toFloat()
    val top = (layer.y / 100.0 * size.height).toFloat()
    val w = layer.widthDim?.resolvePx(size.width, size.height, naturalWidth, isHorizontal = true) ?: 0f
    val h = layer.heightDim?.resolvePx(size.width, size.height, naturalHeight, isHorizontal = false) ?: 0f
    // filterClipPath in @oim-media/core: a preset backdrop shows through the mask outline of its figure.
    val box = androidx.compose.ui.geometry.Rect(left, top, left + w, top + h)
    val name = layer.style.geoShape
    if (name == null || name == "rectangle" || name == "line" || name == "scribble") addRect(box) else addPath(maskSilhouette(name, box))
}

/**
 * Where a copy of a loop shows, in the copy's own space: the layer's box, which the copy left by [offset] along the
 * way it runs, as the web's track. Across it there is room to spare, so a shadow is not cut.
 */
private fun loopTrackShape(vertical: Boolean, offset: Float) = androidx.compose.foundation.shape.GenericShape { size, _ ->
    val spare = (size.width + size.height) * 4f
    addRect(
        if (vertical) androidx.compose.ui.geometry.Rect(-spare, -offset, size.width + spare, size.height - offset)
        else androidx.compose.ui.geometry.Rect(-offset, -spare, size.width - offset, size.height + spare)
    )
}

/** DUOTONE_COLORS of @oim-media/scene: luminance (0.33 per channel) mapped from shadows to lights, in sRGB. */
private val DUOTONE_SHADOWS = floatArrayOf(0x1e / 255f, 0x1b / 255f, 0x4b / 255f)
private val DUOTONE_LIGHTS = floatArrayOf(0xfb / 255f, 0xbf / 255f, 0x24 / 255f)

private fun duotoneMatrix(): androidx.compose.ui.graphics.ColorMatrix {
    // The two-stop table is linear in the grey, so one colour matrix draws the whole filter.
    val m = FloatArray(20)
    for (c in 0..2) {
        val k = (DUOTONE_LIGHTS[c] - DUOTONE_SHADOWS[c]) * 0.33f
        m[c * 5] = k; m[c * 5 + 1] = k; m[c * 5 + 2] = k; m[c * 5 + 4] = DUOTONE_SHADOWS[c] * 255f
    }
    m[18] = 1f
    return androidx.compose.ui.graphics.ColorMatrix(m)
}

private fun Modifier.colorMatrixLayer(matrix: androidx.compose.ui.graphics.ColorMatrix): Modifier = drawWithContent {
    val paint = androidx.compose.ui.graphics.Paint().apply {
        colorFilter = androidx.compose.ui.graphics.ColorFilter.colorMatrix(matrix)
    }
    drawContext.canvas.saveLayer(androidx.compose.ui.geometry.Rect(0f, 0f, size.width, size.height), paint)
    drawContent()
    drawContext.canvas.restore()
}

/** CSS mix-blend-mode names as Compose blend modes. */
private val CSS_BLEND_MODES = mapOf(
    "multiply" to BlendMode.Multiply, "screen" to BlendMode.Screen, "overlay" to BlendMode.Overlay,
    "darken" to BlendMode.Darken, "lighten" to BlendMode.Lighten, "color-dodge" to BlendMode.ColorDodge,
    "color-burn" to BlendMode.ColorBurn, "hard-light" to BlendMode.Hardlight, "soft-light" to BlendMode.Softlight,
    "difference" to BlendMode.Difference, "exclusion" to BlendMode.Exclusion, "hue" to BlendMode.Hue,
    "saturation" to BlendMode.Saturation, "color" to BlendMode.Color, "luminosity" to BlendMode.Luminosity,
)

/** Paints the content as one layer and blends it onto what lies under it, as mix-blend-mode does. */
private fun Modifier.blendLayer(mode: BlendMode): Modifier = drawWithContent {
    val paint = androidx.compose.ui.graphics.Paint().apply { blendMode = mode }
    drawContext.canvas.saveLayer(androidx.compose.ui.geometry.Rect(0f, 0f, size.width, size.height), paint)
    drawContent()
    drawContext.canvas.restore()
}

/**
 * A Gaussian standard deviation (what CSS blur lengths mean) as the radius Modifier.blur takes:
 * Android turns a blur radius into sigma = 0.57735 * radius + 0.5 (HWUI Blur::convertRadiusToSigma).
 */
internal fun cssSigmaToBlurRadius(sigma: Float): Float = if (sigma <= 0.5f) sigma else (sigma - 0.5f) / 0.57735f

/** The standard deviation of a blur of 1: in CSS, half in `text-shadow` and whole in `drop-shadow()`. */
internal fun cssShadowSigmaPerBlur(kind: OimLayerKind): Float =
    if (kind == OimLayerKind.TEXT || kind == OimLayerKind.ARTISTIC_TEXT) 0.5f else 1f

/** languageOf in @oim-media/scene: the file's tag equal to the reader's, else one with its main subtag, else the file's first. */
internal fun documentLanguage(languages: List<String>, reader: String): String {
    fun main(tag: String) = tag.lowercase().substringBefore('-')
    return languages.firstOrNull { it.equals(reader, ignoreCase = true) }
        ?: languages.firstOrNull { main(it) == main(reader) }
        ?: languages.firstOrNull()
        ?: reader
}

internal data class AndroidExtrusionStep(
    val dx: Float,
    val dy: Float,
    val color: Color
)

/** Darkens a Compose color toward black by `percent` (matching `shadeHexColor` in @oim-media/core). */
private fun shadeExtrusionColor(base: Color, percent: Float): Color {
    val factor = (1f - percent).coerceIn(0f, 1f)
    return Color(
        red = (base.red * factor).coerceIn(0f, 1f),
        green = (base.green * factor).coerceIn(0f, 1f),
        blue = (base.blue * factor).coerceIn(0f, 1f),
        alpha = base.alpha
    )
}

/** `calculate3DExtrusionLayers` of @oim-media/core: clamped 0..200, max 60 steps, deepest first. */
internal fun computeAndroidExtrusionLayers(
    depth: Float,
    angleDegrees: Float,
    baseColor: Color,
    shading: Boolean
): List<AndroidExtrusionStep> {
    val clamped = depth.coerceIn(0f, 200f)
    if (clamped <= 0f) return emptyList()
    val steps = if (clamped <= 60f) kotlin.math.round(clamped).toInt().coerceAtLeast(1) else 60
    val rad = angleDegrees * kotlin.math.PI / 180.0
    val cos = kotlin.math.cos(rad)
    val sin = kotlin.math.sin(rad)
    return buildList(steps) {
        for (i in steps downTo 1) {
            val t = i.toFloat() / steps.toFloat()
            val dist = if (clamped <= 60f) i.toDouble() else (clamped.toDouble() * i.toDouble()) / steps.toDouble()
            val dx = (kotlin.math.round(cos * dist * 10.0) / 10.0).toFloat()
            val dy = (kotlin.math.round(sin * dist * 10.0) / 10.0).toFloat()
            val color = if (shading) shadeExtrusionColor(baseColor, 1f - t * 0.5f) else baseColor
            add(AndroidExtrusionStep(dx = dx, dy = dy, color = color))
        }
    }
}

/**
 * A layer's opacity goes through an offscreen buffer the size of its box, which cuts a blur that
 * spills past the box (a soft glow looked square). When the layer draws its own blur, the alpha
 * is applied per draw instead.
 */
/** Visible when the layer and every group around it are, after the actions' overrides (by id or name). */
internal fun OimLayer.isShown(overrides: Map<String, Boolean>): Boolean =
    (overrides[id] ?: name?.let { overrides[it] } ?: style.isVisible) &&
        groups.all { g -> overrides[g.id] ?: g.name?.let { overrides[it] } ?: g.visible }

private val OimLayer.hasWords get() = kind == OimLayerKind.TEXT || kind == OimLayerKind.ARTISTIC_TEXT

/** What a pressable group is called: its children's alternative text, or their text. */
private fun groupLabel(doc: media.oim.sdk.model.OimDocument, id: String, language: String, states: PageStatesRun?): String =
    doc.layers.filter { l -> !l.style.decorative && l.showsIn(language) && l.groups.any { it.id == id } }.map { l ->
        fun text(of: Map<String, String>) = OimCanonicalizerAndVerifier.resolveContent(of, language, doc.defaultLanguage).text
        text(l.style.alt).ifBlank { if (l.hasWords) text(states?.words(l.id) ?: l.content) else "" }
    }.filter { it.isNotBlank() }.joinToString(" ")

/** Whether a layer, and every group around it, is for [language]. */
private fun OimLayer.showsIn(language: String): Boolean =
    (groups.map { it.languages } + listOf(slotLanguages)).all { of -> "*" in of || of.any { it.equals(language, ignoreCase = true) } }

/** A layer that answers a tap by itself, page states aside. */
/** Whether the animation, or the one it keeps for an action, waits for a [what]. */
private fun OimAnimationSpec.plays(what: String): Boolean = (what == "press" && press) || onAction?.plays(what) == true

private val OimLayer.takesTaps
    get() = isInteractive || animation.plays("press") || groups.any { it.animation.plays("press") } || kind == OimLayerKind.HOTSPOT || detailContent.isNotEmpty() || states?.active != null

internal fun layerAlphaClipsItsBlur(handlesBlurInternally: Boolean, blurSigmaPx: Float): Boolean =
    handlesBlurInternally && blurSigmaPx > 0f

/** The layer with [s] as its only shadow, for one extra shadow pass. */
internal fun OimLayer.withShadow(s: OimShadow): OimLayer = copy(
    style = style.copy(
        shadowEnabled = true,
        shadowColorHex = s.colorHex,
        shadowColorRole = s.colorRole,
        shadowBlur = s.blur,
        shadowOffsetX = s.offsetX,
        shadowOffsetY = s.offsetY,
        shadowOpacity = s.opacity,
        extraShadows = emptyList(),
    )
)

/** A path gradient as a brush over the drawn (already transformed) path, as SVG paints it. */
// shortcut: a bounding-box radial is drawn round, not stretched to the box; make it elliptical if a file shows it.
internal fun pathGradientBrush(g: media.oim.sdk.model.OimPathGradient, bounds: androidx.compose.ui.geometry.Rect, matrix: AndroidMatrix, scale: Float, palette: Map<String, String>): Brush {
    fun at(x: Float, y: Float): Offset = if (g.userSpace) {
        val p = floatArrayOf(x, y).also { matrix.mapPoints(it) }
        Offset(p[0], p[1])
    } else Offset(bounds.left + x * bounds.width, bounds.top + y * bounds.height)
    val stops = g.stops.mapIndexed { i, (o, c) ->
        val color = parseOimColor(c, palette, Color.Black)
        o.coerceIn(0f, 1f) to color.copy(alpha = color.alpha * (g.opacities.getOrNull(i) ?: 1f))
    }.toTypedArray()
    val k = g.geo
    return if (g.linear) {
        Brush.linearGradient(*stops, start = at(k.getValue("x1"), k.getValue("y1")), end = at(k.getValue("x2"), k.getValue("y2")))
    } else {
        val r = k.getValue("r") * if (g.userSpace) scale else maxOf(bounds.width, bounds.height)
        Brush.radialGradient(*stops, center = at(k.getValue("cx"), k.getValue("cy")), radius = r.coerceAtLeast(0.01f))
    }
}
