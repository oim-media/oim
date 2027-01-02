/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
package media.oim.sdk.model

import android.graphics.Bitmap

/**
 * Core contract constants mirroring `@oim-media/core`.
 */
object OimContract {
    const val CONTRACT_VERSION = "2.0.0-draft.1"
    const val DEFAULT_LANGUAGE = "en"
    const val PRIMARY_CHUNK_KEYWORD = "OIM_Data"
    const val IMAGE_HASH_ALG_SHA256_IDAT = "sha256-idat"
    const val MAX_SAFE_INTEGER = 9_007_199_254_740_991.0 // 2^53 - 1
    const val MIN_SAFE_INTEGER = -9_007_199_254_740_991.0
    const val CANONICAL_MAX_DECIMALS = 6
    const val MAX_DECOMPRESSED_METADATA_BYTES = 10 * 1024 * 1024 // 10 MB zip-bomb ceiling
    const val MAX_SLOTS = 200
}

/**
 * Security verdict aligned with `@oim-media/player-oim` (`security.ts`).
 */
enum class SecurityStatus(
    val isRefused: Boolean,
    /** Whether the player paints the layers. False without being refused: only the PNG shows (CANONICAL_SPEC_2 6.4). */
    val paintsLayers: Boolean = !isRefused
) {
    VERIFIED_TRUSTED(isRefused = false),
    VERIFIED_SELF_SIGNED(isRefused = false),
    IMAGE_UNSEALED(isRefused = false),
    UNSIGNED(isRefused = false, paintsLayers = false),
    UNKNOWN_KEY(isRefused = false, paintsLayers = false),
    EXPIRED_KEY(isRefused = false, paintsLayers = false),
    INVALID_SIGNATURE(isRefused = true),
    REFUSED_TAMPERED(isRefused = true)
}

/**
 * Mirrors `@oim-media/core/reeditPermission.ts`.
 * Unknown values ALWAYS fall back to `AUTHOR_ONLY`, never `PUBLIC`.
 */
enum class ReeditPermission(val wireName: String) {
    PUBLIC("public"),
    AUTHOR_ONLY("author_only"),
    SEALED("sealed")
}

enum class OimLayerKind {
    TEXT,
    IMAGE,
    GEO,
    ARTISTIC_TEXT,
    BADGE,
    HOTSPOT,
    CALLOUT,
    VECTOR_FRAME,
    MASK,
    LOTTIE,
    CONTAINER,
    OTHER
}

enum class OimAnimationKind {
    NONE,
    FADE_IN,
    SLIDE_UP,
    PULSE_GLOW,
    FLOAT_BREATHE,
    PULSE,
    FLOAT,
    BOUNCE,
    SPIN,
    GLOW
}

enum class OimTextAlign {
    START,
    CENTER,
    END,
    JUSTIFY
}

enum class DecodeBackend(val label: String) {
    NDK_JNI_CPP("NDK C++17 (liboim_native.so)"),
    JVM_DIRECT_BUFFER("Zero-Copy DirectBuffer (JVM Fast-Path)")
}

/**
 * Represents an OIM CSS/container dimension (`cqw`, `%`, or `px`).
 */
sealed class OimDimension {
    data class Cqw(val value: Double) : OimDimension()
    data class Percent(val value: Double) : OimDimension()
    data class Px(val value: Double) : OimDimension()

    companion object {
        /** The longest side Compose measures when both are that long; a longer one throws. */
        const val MAX_PX = 32_766f
    }

    fun resolvePx(canvasWidthPx: Float, canvasHeightPx: Float, naturalReferencePx: Int, isHorizontal: Boolean): Float {
        val px = when (this) {
            is Cqw -> ((value / 100.0) * canvasWidthPx).toFloat()
            is Percent -> ((value / 100.0) * if (isHorizontal) canvasWidthPx else canvasHeightPx).toFloat()
            is Px -> {
                val ref = naturalReferencePx.coerceAtLeast(1)
                val targetAxis = if (isHorizontal) canvasWidthPx else canvasHeightPx
                ((value / ref) * targetAxis).toFloat()
            }
        }
        return px.coerceAtMost(MAX_PX)
    }

    fun toPercentOf(canvasWidth: Int, canvasHeight: Int, isHorizontal: Boolean): Double {
        return when (this) {
            is Percent -> value
            is Cqw -> if (isHorizontal || canvasHeight <= 0) value else (value * canvasWidth) / canvasHeight.toDouble()
            is Px -> {
                val ref = if (isHorizontal) canvasWidth else canvasHeight
                if (ref > 0) (value / ref) * 100.0 else value
            }
        }
    }
}

data class OimAuthor(
    val name: String,
    val handle: String,
    val keyId: String,
    val website: String = "https://oim.media"
)

data class OimGradientStop(
    val color: String,
    val position: Float? = null
)

data class OimGradientFill(
    val type: String = "linear",
    val angleDeg: Float = 180f,
    val stops: List<OimGradientStop> = emptyList()
)

data class OimPatternFill(
    val preset: String,
    val bg: String = "#00000000",
    val colors: List<String> = emptyList(),
    val scale: Float = 1f,
    val motionDirection: String? = null,
    val motionPeriodSec: Float = 0f,
    val rawBg: String? = null,
    val rawColors: List<String> = emptyList(),
    val tileViewBox: List<Float>? = null,
    /** The author's own drawing of the tile; with it the figures below are ignored. */
    val tilePaths: List<OimSvgPathItem> = emptyList(),
    /** One to several figures: a preset's name, an SVG icon, a path `d` or text such as an emoji. Empty draws [preset]. */
    val svgs: List<String> = emptyList(),
    /** Per figure: size (1 is normal), how many in a 160-unit tile, and disorder from 0 to 1. */
    val sizes: List<Double> = emptyList(),
    val counts: List<Double> = emptyList(),
    val dispersions: List<Double> = emptyList(),
    /** 160-unit tiles a side before the drawing repeats, 1 to 4. */
    val spread: Int = 1
)

data class OimMotionLoop(
    val speedPxSec: Float,
    /** left_to_right, right_to_left, top_to_bottom or bottom_to_top. */
    val direction: String = "right_to_left",
    val mirror: Boolean = true
) {
    /** Runs along the height: its copies are stacked, each as tall as the layer. */
    val vertical: Boolean get() = direction == "top_to_bottom" || direction == "bottom_to_top"

    /** Moves right or down. */
    val forward: Boolean get() = direction == "left_to_right" || direction == "top_to_bottom"
}

data class OimGenerativeFill(
    val generatorId: String = "stacked-waves",
    val seed: Int = 42,
    val params: Map<String, Any> = emptyMap(),
    val colorMode: String = "monochrome",
    val colorStops: List<String> = listOf("#3b82f6", "#0f172a"),
    val colorDirection: String = "forward",
    val backgroundColorHex: String? = null,
    val backgroundVisible: Boolean = true
)

data class OimCanvasSpec(
    val width: Int,
    val height: Int,
    val backgroundColorHex: String = "#0E1015",
    val gradientFill: OimGradientFill? = null,
    val patternFill: OimPatternFill? = null,
    val generativeFill: OimGenerativeFill? = null,
    /** A picture over the canvas colour, as the web paints it. */
    val imageFill: OimImageFill? = null
) {
    val naturalWidth: Int get() = width
    val naturalHeight: Int get() = height
    val aspectRatio: Float
        get() = if (height > 0) width.toFloat() / height.toFloat() else 4f / 3f
}

data class OimParallaxConfig(
    val enabled: Boolean = true,
    val maxOffsetPercent: Float = 2.8f,
    val smoothing: Float = 0.16f
)

data class OimKeyframe(
    val t: Double,
    val o: Double? = null,
    val s: Double? = null,
    val r: Double? = null,
    val x: Double? = null,
    val y: Double? = null,
    val b: Double? = null,
    /** `trimStart` / `trimEnd` tracks, 0..1 of the outline. */
    val ts: Double? = null,
    val te: Double? = null,
    val easingKeyword: String? = null,
    val cubicBezier: List<Double>? = null
)

data class OimStateAction(
    val target: String,
    val type: String, // "show", "hide", "toggle", "setText", "play", "fire" (an event of the page states)
    val value: String? = null,
    /** A `setText` with one text per language; wins over [value]. */
    val values: Map<String, String>? = null
)

data class OimInteractiveState(
    val scale: Double? = null,
    val rotation: Double? = null,
    val opacity: Double? = null, // 0..100
    val transitionDurationMs: Int? = null,
    val actions: List<OimStateAction> = emptyList()
)

data class OimSlotStates(
    val hover: OimInteractiveState? = null,
    val active: OimInteractiveState? = null
)

data class OimReveal(
    val effect: String = "fade", // fade, slide-up, slide-down, slide-left, slide-right, scale
    val durationMs: Int = 300,
    val delayMs: Int = 0,
    val easingKeyword: String? = null,
    val cubicBezier: List<Double>? = null
)

data class OimCornerRadii(
    val topStart: OimDimension,
    val topEnd: OimDimension,
    val bottomEnd: OimDimension,
    val bottomStart: OimDimension
)

data class OimEmbeddedFont(
    val family: String,
    val name: String,
    val weight: Int = 400,
    val style: String = "normal",
    val format: String = "woff",
    val dataBase64: String? = null
) {
    /** Tells this font from any other. Worked out once: it digests the whole file. */
    internal val cacheKey: String by lazy {
        java.security.MessageDigest.getInstance("SHA-256").digest("sfnt2|$family|$weight|$style|$dataBase64".toByteArray())
            .joinToString("") { "%02x".format(it) }.take(24)
    }
}

data class OimSvgPathItem(
    val d: String,
    val fill: String? = null,
    val fillRule: String? = null,
    val stroke: String? = null,
    val strokeWidth: Float? = null,
    val cap: String? = null,
    val join: String? = null,
    val opacity: Float = 1f,
    val transform: List<Float>? = null,
    /** [dash, gap] in viewBox units; null draws the stroke solid. */
    val dash: List<Float>? = null,
    /** The path's own fill gradient; it wins over [fill]. */
    val fillGradient: OimPathGradient? = null
)

/** An SVG gradient of one path: `geo` holds x1..y2 (linear) or cx, cy, r (radial), SVG defaults applied. */
data class OimPathGradient(
    val linear: Boolean,
    val userSpace: Boolean,
    val geo: Map<String, Float>,
    val stops: List<Pair<Float, String>>,
    /** `stop-opacity` of each stop, in the order of [stops]; empty when all are opaque. */
    val opacities: List<Float> = emptyList()
)

/** The author's own picture as a texture: [src] is a `data:` URI, and one repeat measures [width] by [height] canvas units. */
data class OimTextureImage(val src: String, val width: Float, val height: Float)

/** A `texture` effect: a catalog tile, or the author's [image], blended over the layer (inside the glyphs for text). Defaults already resolved. */
data class OimTextureEffect(
    val preset: String,
    val colorHex: String = "#ffffff",
    val colorRole: String? = null,
    val intensity: Float,
    val blend: String,
    val scale: Float = 1f,
    val image: OimTextureImage? = null
)

data class OimFilterSpec(
    val brightness: Float = 1f,
    val contrast: Float = 1f,
    val saturate: Float = 1f,
    val blurPx: Float = 0f,
    /** A FILTER_PRESET_CSS name (noir, sepia...), applied before the adjustments. */
    val preset: String? = null,
    val hueRotateDeg: Float = 0f
)

data class OimTextMarkStyle(
    val colorHex: String? = null,
    val colorRole: String? = null,
    val bold: Boolean = false,
    val italic: Boolean = false,
    val underline: Boolean = false,
    val highlightColorHex: String? = null,
    val highlightColorRole: String? = null,
    val highlightStyle: String? = null,
    /** CSS of the highlight box in canvas px (marked-text.ts): radius 3, padding 2px 4px. */
    val highlightRadius: Float = 3f,
    val highlightPaddingX: Float = 4f,
    val highlightPaddingY: Float = 2f
)

data class OimImageFill(
    val src: String,
    val fit: String = "cover",
    val cropX: Float? = null,
    val cropY: Float? = null,
    val cropZoom: Float = 1f,
    val flipX: Boolean = false,
    val flipY: Boolean = false,
    val opacity: Float = 1f,
    val filters: OimFilterSpec? = null
)

data class OimArtisticStyle(
    val curveAmount: Float = 0f,
    val curveType: String = "arc",
    val extrusionColorHex: String? = null,
    val extrusionDepthPx: Float = 0f,
    val extrusionAngleDeg: Float = 45f,
    val extrusionShading: Boolean = true,
    val outerStrokeColorHex: String? = null,
    val outerStrokeWidthPx: Float = 0f,
    val innerStrokeColorHex: String? = null,
    val innerStrokeWidthPx: Float = 0f,
    val textGradientType: String? = null
)

data class OimLayerStyle(
    val fontSizeRatio: Float = 0.032f,
    val fontSizeDim: OimDimension? = null,
    val fontFamily: String? = null,
    val fontWeight: Int = 400,
    val fontStyleItalic: Boolean = false,
    val lineHeightFactor: Float? = null,
    val letterSpacingEm: Float = 0f,
    val textColorHex: String = "#F8FAFC",
    val colorRole: String? = null,
    val fillColorHex: String? = null,
    val fillColorRole: String? = null,
    val backgroundColorHex: String = "#00000000",
    val borderColorHex: String = "#00000000",
    val strokeColorRole: String? = null,
    val borderWidthRatio: Float = 0f,
    val strokeWidthPx: Float? = null,
    /** A shape's stroke painted with a gradient instead of [borderColorHex]; linear or radial. */
    val strokeGradient: OimGradientFill? = null,
    val cornerRadiusRatio: Float = 0.014f,
    val cornerRadii: OimCornerRadii? = null,
    val textAlign: OimTextAlign = OimTextAlign.START,
    val monospace: Boolean = false,
    val geoShape: String? = null,
    val svgPath: String? = null,
    val svgPaths: List<OimSvgPathItem> = emptyList(),
    val svgViewBox: String? = null,
    /** `geometry.trim`: the share of the outline the stroke draws, 0..1. */
    val trimStart: Float = 0f,
    val trimEnd: Float = 1f,
    /** `style` of the first stroke: solid, dashed or dotted. */
    val strokeStyle: String? = null,
    /** `mask.mode` of a v2 layer (`window` or `cutout`); null when the layer is not a mask. */
    val maskMode: String? = null,
    /** `mask.feather` of a cutout: the edge's blur, a standard deviation in design px. */
    val maskFeather: Float = 0f,
    /** `mask.scope: "group"`: a window mask frames its own box instead of the whole canvas. */
    val maskInBox: Boolean = false,
    /** `preset` of the layer's first `backdrop` effect: duotone or a FILTER_PRESET_CSS name. */
    val backdropPreset: String? = null,
    /** `blur` of that backdrop effect, in design px. */
    val backdropBlur: Double = 0.0,
    /** The colour filters of that backdrop effect: its preset and its brightness, contrast, saturate and hue. */
    val backdropColors: OimFilterSpec? = null,
    /** CSS mix-blend-mode of a v2 layer (`blend`); null or `normal` paints over. */
    val blendMode: String? = null,
    val flipX: Boolean = false,
    val flipY: Boolean = false,
    val isVisible: Boolean = true,
    val decorative: Boolean = false,
    val alt: Map<String, String> = emptyMap(),
    /** v2 `text.highlight` (block): a band behind the whole body, as wide as the box. */
    val blockHighlightHex: String? = null,
    /** v2 `text.dropCap`: lines it spans (0 = none), color and gap to the rest. */
    val dropCapLines: Int = 0,
    val dropCapColorHex: String? = null,
    val dropCapMarginRight: Float = 8f,
    /** v2 `text.decoration` (`underline`, `line-through`). */
    val textDecoration: String? = null,
    val textAnimationType: String? = null,
    val textAnimationSpeed: Double? = null,
    val textAnimationDelay: Double? = null,
    /** A glitch's strength, 1..100 (50 when absent). */
    val textAnimationIntensity: Double? = null,
    /** Whether a typewriter shows its blinking `|`. */
    val typewriterCursor: Boolean = true,
    val shadowEnabled: Boolean = false,
    val shadowColorHex: String? = null,
    val shadowColorRole: String? = null,
    val shadowBlur: Float = 0f,
    val shadowOffsetX: Float = 0f,
    val shadowOffsetY: Float = 0f,
    val shadowOpacity: Float = 0.35f,
    /** Shadows after the first, in file order (the first one stays in the fields above). */
    val extraShadows: List<OimShadow> = emptyList(),
    val glowEnabled: Boolean = false,
    val glowColorHex: String? = null,
    val glowColorRole: String? = null,
    val glowRadiusPx: Float = 0f,
    val fillGradient: String? = null,
    val gradientFill: OimGradientFill? = null,
    val patternFill: OimPatternFill? = null,
    val generativeFill: OimGenerativeFill? = null,
    val blurRadiusPx: Float = 0f,
    val filter: OimFilterSpec? = null,
    val texture: OimTextureEffect? = null,
    val imageFill: OimImageFill? = null,
    val artistic: OimArtisticStyle? = null,
    val textMarks: Map<String, OimTextMarkStyle> = emptyMap(),
    val objectFit: String? = null
)

data class OimAnimationSpec(
    val kind: OimAnimationKind = OimAnimationKind.NONE,
    val hoverKind: String? = null,
    val durationMs: Int = 650,
    val delayMs: Int = 0,
    val loop: Boolean = false,
    val keyframes: List<OimKeyframe> = emptyList(),
    val trigger: String = "load", // "load" or "action"
    /** `once` stays on the last keyframe; `forever` loops. A play action toggles either (core `animationCycle`). */
    val repeat: String = "once",
    /** `on: "press"`: a tap on the layer itself plays it. */
    val press: Boolean = false,
    /** The loop that starts behind this entrance, at its own [delayMs]. */
    val then: OimAnimationSpec? = null,
    /** Eases the whole lap; each keyframe's own easing shapes its stretch. */
    val easingKeyword: String? = null,
    val cubicBezier: List<Double>? = null,
    /** What a tap or a play action runs, when the layer also comes in or loops on its own. */
    val onAction: OimAnimationSpec? = null
)

/**
 * Interactive layer/slot positioned on the normalized 0..100 OIM coordinate grid.
 */
/** One `effects[]` shadow of a layer, in design px. */
data class OimShadow(
    val colorHex: String?,
    val colorRole: String?,
    val blur: Float,
    val offsetX: Float,
    val offsetY: Float,
    val opacity: Float,
)

/** A group a layer sits in: groups are flattened, so their visibility travels with each child. */
data class OimGroupRef(
    val id: String,
    val name: String? = null,
    val visible: Boolean = true,
    /** The group's own rotation and opacity, already carried into its children. */
    val rotationDeg: Double = 0.0,
    val opacity: Double = 1.0,
    /** The group's own languages: its children show only in these too. */
    val languages: List<String> = listOf("*"),
    /** The group's own movement, around [centerX], [centerY] (canvas px): its children turn and grow with it as one. */
    val animation: OimAnimationSpec = OimAnimationSpec(),
    val centerX: Double = 0.0,
    val centerY: Double = 0.0
)

data class OimLayer(
    val id: String,
    val name: String? = null,
    val kind: OimLayerKind,
    val rawType: String = "text",
    val zIndex: Int,
    val x: Double,
    val y: Double,
    val width: Double? = null,
    val height: Double? = null,
    val widthDim: OimDimension? = null,
    val heightDim: OimDimension? = null,
    val maxWidthDim: OimDimension? = null,
    val anchorX: Double = 0.0,
    val anchorY: Double = 0.0,
    val rotationDeg: Double = 0.0,
    val opacity: Double = 1.0,
    val parallaxDepth: Double = 0.0,
    val slotLanguages: List<String> = listOf("*"),
    val content: Map<String, String> = emptyMap(),
    /** Enclosing groups, outermost first: a hidden group hides the layer, and actions may target it. */
    val groups: List<OimGroupRef> = emptyList(),
    val detailContent: Map<String, String> = emptyMap(),
    val style: OimLayerStyle = OimLayerStyle(),
    val animation: OimAnimationSpec = OimAnimationSpec(),
    val isInteractive: Boolean = false,
    val states: OimSlotStates? = null,
    val reveal: OimReveal? = null,
    val accentColorHex: String = "#F59E0B",
    val motionLoop: OimMotionLoop? = null,
    /** A Lottie layer: its JSON text or a URL (v2 `lottie.src`), and whether it repeats. */
    val lottieSrc: String? = null,
    val lottieLoop: Boolean = true,
    /** The layer's own opacity: [opacity] carries its groups' too. */
    val ownOpacity: Double = opacity
)

data class OimSecurityBlock(
    val imageHash: String,
    val imageHashAlg: String? = null,
    val signature: String?,
    val keyId: String?,
    val algorithm: String = "ECDSA-P256-SHA256",
    val issuedAtIso: String = "",
    val signedAtIso: String? = null,
    val expiresAtEpochSec: Long? = null,
    val immutableLock: Boolean = false,
    val reeditPermission: ReeditPermission = ReeditPermission.AUTHOR_ONLY
)

data class OimDocument(
    val contractVersion: String = OimContract.CONTRACT_VERSION,
    val minPlayer: String? = null,
    val id: String,
    val title: Map<String, String>,
    val description: Map<String, String>,
    val author: OimAuthor,
    val canvas: OimCanvasSpec,
    val languages: List<String>,
    val defaultLanguage: String = OimContract.DEFAULT_LANGUAGE,
    val palettes: Map<String, Map<String, String>> = emptyMap(),
    val defaultPalette: String? = null,
    val fonts: List<OimEmbeddedFont> = emptyList(),
    val parallax: OimParallaxConfig = OimParallaxConfig(),
    val layers: List<OimLayer>,
    val security: OimSecurityBlock,
    /**
     * Whether the PNG is the picture's base, painted under the layers. A 2.0 file's PNG is only a
     * poster unless some image layer shows `oim:base` (hasBaseLayer in @oim-media/core).
     */
    val pngIsBase: Boolean = true,
    /** Experimental `extensions["oim:states"]`; null when absent or invalid. */
    val pageStates: media.oim.sdk.animation.OimPageStates? = null
)

/** A document with the PNG and nothing the file declares: what a file with no trusted signature shows. */
internal fun pngOnlyDocument(width: Int, height: Int) = OimDocument(
    id = "",
    title = emptyMap(),
    description = emptyMap(),
    author = OimAuthor(name = "", handle = "", keyId = ""),
    canvas = OimCanvasSpec(width, height, backgroundColorHex = "#00000000"),
    languages = emptyList(),
    layers = emptyList(),
    security = OimSecurityBlock(imageHash = "", signature = null, keyId = null)
)

data class PngChunkRecord(
    val index: Int,
    val type: String,
    val offsetBytes: Int,
    val lengthBytes: Int,
    val crcHex: String,
    val crcValid: Boolean,
    val isOimChunk: Boolean,
    val isWinningOimChunk: Boolean = false,
    val keyword: String? = null
)

data class OimDecodeTelemetry(
    val backend: DecodeBackend,
    val pngScanUs: Long,
    val inflateUs: Long,
    val canonicalizeUs: Long,
    val sha256Us: Long,
    val ecdsaVerifyUs: Long,
    val bitmapDecodeUs: Long,
    val fileSizeBytes: Int,
    val compressedChunkBytes: Int,
    val uncompressedJsonBytes: Int,
    val chunkCount: Int
) {
    val totalUs: Long
        get() = pngScanUs + inflateUs + canonicalizeUs + sha256Us + ecdsaVerifyUs + bitmapDecodeUs

    val totalMs: Double
        get() = totalUs / 1000.0
}

data class ResolvedTextResult(
    val text: String,
    val matchedKey: String,
    val fallbackPath: List<String>,
    val wasFinalWildcard: Boolean
)

data class OimVerificationReport(
    val status: SecurityStatus,
    val isRefused: Boolean,
    val effectiveReeditPermission: ReeditPermission,
    val imageHashMatches: Boolean,
    val signatureValid: Boolean,
    val hasOutOfRangeNumbers: Boolean,
    val keyTrustedOffline: Boolean,
    val keyExpired: Boolean,
    val computedImageHash: String,
    val declaredImageHash: String,
    val canonicalJson: String,
    val reason: String
)

/** A picture nobody holds here: decoded when read, and again if it was let go since. */
internal class Unheld<T : Any>(private val decode: () -> T?) : Lazy<T?> {
    private var last = java.lang.ref.WeakReference<T>(null)

    override val value: T? get() = synchronized(this) { last.get() ?: decode()?.also { last = java.lang.ref.WeakReference(it) } }
    override fun isInitialized() = false
}

data class OimLoadedAsset(
    val sourceLabel: String,
    val rawBytes: ByteArray,
    private val picture: Lazy<Bitmap?>,
    val document: OimDocument?,
    val rawJson: String?,
    val chunks: List<PngChunkRecord>,
    val verification: OimVerificationReport,
    val telemetry: OimDecodeTelemetry
) {
    constructor(
        sourceLabel: String,
        rawBytes: ByteArray,
        bitmap: Bitmap?,
        document: OimDocument?,
        rawJson: String?,
        chunks: List<PngChunkRecord>,
        verification: OimVerificationReport,
        telemetry: OimDecodeTelemetry
    ) : this(sourceLabel, rawBytes, lazyOf(bitmap), document, rawJson, chunks, verification, telemetry)

    /**
     * The PNG, or null in a refused file. When the player does not paint it, it is decoded as it is read and not
     * kept: read it once, away from the main thread.
     */
    val bitmap: Bitmap? get() = picture.value

    /** Whether the player paints the PNG: under the layers, or alone when the signature earns no layers. */
    internal val paintsPicture: Boolean get() = !verification.status.paintsLayers || document?.pngIsBase != false

    /** About the bytes it holds in memory. The document's text is counted as another copy of the JSON. */
    internal val heldBytes: Long
        get() = rawBytes.size + 2L * (rawJson?.length ?: 0) + verification.canonicalJson.length +
            (if (picture.isInitialized()) runCatching { bitmap?.allocationByteCount }.getOrNull() ?: 0 else 0)
}

sealed class OimError(message: String) : Exception(message) {
    class InvalidPngSignature : OimError("The file does not start with the PNG signature (89 50 4E 47).")
    class TruncatedChunk(offset: Int) : OimError("PNG chunk truncated at offset $offset.")
    class MissingOimPayload : OimError("No OIM metadata chunk found (tEXt/zTXt/iTXt/oIMd).")
    class DecompressionFailed(cause: String) : OimError("Could not decompress the OIM payload: $cause")
    class MalformedJson(cause: String) : OimError("Invalid or incomplete OIM JSON: $cause")
    class UnsupportedVersion(version: String) : OimError("OIM $version files are not supported; only OIM 2.x documents are supported.")
}
