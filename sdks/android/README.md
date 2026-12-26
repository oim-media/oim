# Native Android OIM SDK (`:oim-sdk` · `media.oim.sdk`)

A native Kotlin, Jetpack Compose and C++17 (Android NDK) framework to browse **OIM (Object Interactive Media)** catalogs, verify ECDSA P-256 signatures and `sha256-idat` fingerprints, and render `.oim` / `.oim.png` documents (OIM 2.x / `2.0.0-draft.1`) with parity against `@oim-media/player-oim` and `oim_flutter`.

## Dependencies

The SDK is a viewer, like the web player, so it depends on as little as it can. What it brings into your app:

| Library | Why |
|---|---|
| Compose `ui`, `ui-graphics`, `foundation` | Drawing. No Material: the SDK draws its few labels and icons itself, so your theme never reaches a work's text. |
| `kotlinx-coroutines` | `Flow` and `suspend` loading. |
| `lottie-compose` | Lottie layers. |
| `org.brotli:dec` | Embedded WOFF2 fonts. |

HTTP goes through the platform's `HttpURLConnection`; there is no OkHttp. Your app can still use Material, OkHttp or anything else: the SDK does not need them.

## Install

Requirements: `minSdk 24`, `compileSdk 36`, JDK 17+, Kotlin with Compose.

The SDK is not on Maven yet. Build it from source with a Gradle composite build:

1. Clone this repository next to your project, or add it as a Git submodule.
2. In your `settings.gradle.kts`:

   ```kotlin
   includeBuild("../oim/sdks/android")   // path to this folder
   ```

3. In your app module's `build.gradle.kts`:

   ```kotlin
   dependencies {
       implementation("media.oim:oim-sdk")
   }
   ```

Gradle swaps `media.oim:oim-sdk` for the `:oim-sdk` project. [`apps/viewer-android`](../../apps/viewer-android) is wired exactly this way.

## Show it as an image

```kotlin
OimImage("https://example.com/offer.oim.png", contentDescription = "Offer", contentScale = ContentScale.Crop)
```

The first parameter also takes a `Uri` (`content://`, `file://`, `file:///android_asset/…`), a `File`, a `ByteArray` or a raw resource (`R.raw.offer`). It is sized, scaled and aligned as `Image` is, and costs about the same in a list:

- The file is read, verified and its fonts unpacked away from the main thread, and downloaded once however many places show it.
- It is still by default. Its pictures decode near the size they are seen, and once drawn only one image of the whole work stays in memory.
- When every place that wanted a file has left the screen, its loading stops.

| Parameter | Default | What it does |
|---|---|---|
| `contentDescription` | required | What a screen reader says; `null` when it only decorates. |
| `alignment`, `contentScale` | centre, `Fit` | As in `Image`. |
| `interactive` | `false` | `true` plays the animations and answers taps and page states. Use it for the one work the user is looking at. |
| `language` | the app's | Language to show; falls back through the file's languages. |
| `palette` | file default | Palette name to apply. |
| `loading`, `error` | nothing | Shown while the file arrives, or when it cannot be shown. An altered one gives `OimLoadError.SecurityRefused`. |

Call `OimSdk.getInstance(context).trimMemory(level)` from your `onTrimMemory` to give memory back. For more control, load the file and use `OimPlayerView`:

## Show a file

```kotlin
val sdk = OimSdk.getInstance(context)

@Composable
fun Work(url: String) {
    val state by remember(url) { sdk.loadFromUrl(url) }
        .collectAsState(initial = OimLoadState.Idle)

    when (val s = state) {
        is OimLoadState.Success -> OimPlayerView(asset = s.asset, language = "es")
        is OimLoadState.DegradedFromCache -> OimPlayerView(asset = s.asset, language = "es") // offline copy
        is OimLoadState.Failure -> Text(s.error.userTitle)
        else -> CircularProgressIndicator() // Idle or Loading: your own UI
    }
}
```

Loading, error and empty screens are yours to draw with your design system. The sample app's
[`OimAsyncPlayer`](../../apps/viewer-android/app/src/main/java/media/oim/viewer/ui/OimAsyncPlayer.kt) is one way to do it.

Other sources: `loadFromUri(context, uri)` for a file picked by the user, `loadFromBytes(bytes)` for bytes you already hold, or `load(OimRequest)` for full control. Each takes an optional `priority` (`OimCachePriority`); `loadFromUrl` also takes `forceRefresh`.

## Options

`OimPlayerView`:

| Parameter | Default | What it does |
|---|---|---|
| `asset` | required | The loaded file, from `Success` or `DegradedFromCache`. |
| `language` | required | Language to show; falls back through the file's languages, then `en`, `es`. |
| `selectedPalette` | `null` | Palette name; `null` uses the file's default. |
| `parallaxEnabled` | `true` | Gravity-sensor and drag parallax, where the file declares it. |
| `replayTrigger` | `0` | Change the value to replay the entrance animations. |
| `cornerRadius` | `20.dp` | Rounding of the frame. |
| `showFrameBorder` | `true` | Thin outline around the frame. |
| `externalBlurDp` | `0.dp` | Blur the whole work, e.g. behind a dialog. |
| `zoomState` | `null` | Pass `rememberOimZoomState(key)` and put `Modifier.oimZoomGestures(zoomState)` on your screen to pinch-zoom from anywhere. `null`: zoom on the canvas only. |
| `disableActions` | `false` | `true` turns off layer taps and page states, for lists of thumbnails. |
| `statesController` | `null` | `OimStatesController`: fires named events into the file's page states (see Page states). |
| `onState` | none | Called with the name of each page state entered. |
| `hiddenLayerIds`, `selectedLayerId`, `onSelectLayer`, `showPixelGrid` | | Inspector tools: hide layers, highlight one, pick by tap, show the pixel grid. |
| `showPerformanceOverlay` | `false` | Frame-rate overlay (see Performance checks). |

`OimSdk.getInstance(context, OimSdkConfig(...))`:

| Field | Default | What it does |
|---|---|---|
| `maxMemoryCacheBytes` | 32 MB | RAM cache (L1). |
| `maxDiskCacheBytes` | 64 MB | Disk cache (L2). |
| `maxRemotePayloadBytes` | 25 MB | Larger downloads are refused. |
| `defaultTtlMs` | 6 h | When a cached file is revalidated (ETag / Last-Modified). |
| `allowStaleCacheOnNetworkError` | `true` | Serve the cached copy as `DegradedFromCache` when the network or the server fails. An answer that will not change (403, 404, 410) removes the copy. |
| `maxPictureCacheBytes` | 48 MB | Finished pictures of the still works `OimImage` shows. |
| `frequencyPromotionThreshold` | `3` | Opens before a file is promoted in the cache. |

Signatures: the SDK embeds the current public keys (`v1` and standby `v2`) and verifies signatures 100% offline out of the box without any outbound network call. Optionally, a host app can explicitly call `sdk.syncPublicKeys()` (which fetches `https://api.oim.media/v1/media/keys`) if it chooses to refresh keys. A file that fails verification loads with `asset.verification.isRefused = true`; `OimPlayerView` then shows a refusal notice instead of the work. A file with no signature, or signed with an unknown or expired key, is not refused, but `OimPlayerView` shows only its PNG and paints no layer (`asset.verification.status.paintsLayers` is `false`), as the web player does.

The SDK only shows `.oim` files: it has no gallery or catalog. The viewer app's `library.oim.media` browser lives in the app (`apps/viewer-android`).

## Page states (experimental)

A 2.x file can carry `extensions["oim:states"]`: named states of the whole work, moved between by `press`, `hover`, `leave` and named events. The player runs them by itself. Send your own events with a controller:

```kotlin
val states = remember { OimStatesController() }

OimPlayerView(asset = asset, language = "en", statesController = states, onState = { name -> Log.d("oim", name) })

states.fire("flip") // on the main thread
```

The player starts at the file's first state, plays each transition once and holds its end; an event halfway starts from the values on screen. `disableActions = true` leaves the states out, for lists of thumbnails; `disableAnimations` jumps to each state.

Not covered: a state's `loop` is ignored, and a mask and a backdrop filter do not follow a state.

---

## `:oim-sdk` architecture

1. **Entry point ([`OimSdk.kt`](oim-sdk/src/main/java/media/oim/sdk/OimSdk.kt))**
   - Singleton entry point (`OimSdk.init(context, config)` / `OimSdk.getInstance(context, config)`).
   - Reactive `Flow<OimLoadState>` streams: `load(request)`, `loadFromUrl(...)`, `loadFromUri(...)`, `loadFromBytes(...)`.
   - Lifecycle and prefetching: `prefetch(...)`, `syncPublicKeys(...)`, `pinAsCritical(...)`, `setPriority(...)`, `invalidate(...)`, `purgeExpired()`, `trimMemory(...)`, `clearAllCaches()` and `getCacheStats()`.

2. **Public keys ([`OimKeysClient.kt`](oim-sdk/src/main/java/media/oim/sdk/network/OimKeysClient.kt))**
   - Embedded keys (`v1` and standby `v2`) verify signatures offline by default. Optional explicit opt-in `syncPublicKeys(apiBaseUrl)` calls `GET https://api.oim.media/v1/media/keys` (falling back to `/keys`) and registers the ECDSA P-256 public keys (JWK) in `OimCanonicalizerAndVerifier`.

3. **Binary parser and NDK ([`OimBinaryCodec.kt`](oim-sdk/src/main/java/media/oim/sdk/parser/OimBinaryCodec.kt), [`OimNativeBridge.kt`](oim-sdk/src/main/java/media/oim/sdk/ndk/OimNativeBridge.kt), [`oim-sdk/src/main/cpp/`](oim-sdk/src/main/cpp/))**
   - Zero-copy C++17 PNG scanner (`oim_png_scanner.hpp` + `oim_ndk_engine.cpp`), optionally built as `liboim_native.so` (`-O3`, `-march=armv8-a+crc` on `arm64-v8a`), with a transparent Kotlin fallback.
   - Build it with `-PoimEnableNdk=true` when the Android NDK and CMake `3.22.1` are installed.
   - `decodeAndVerify(pngBytes, label)`: extracts the `OIM_Data` chunk (`tEXt`, `zTXt`, `iTXt`, `oIMd`; *last chunk wins*), inflates raw DEFLATE (RFC 1951) / zlib and runs the cryptographic verification.
   - `parseDocumentJson(...)` / `serializeDocumentToJson(...)`: parses OIM 2.x (`layers`; `groups` flattened to root-canvas coordinates; `palettes`; `variables`; color/gradient/pattern/image `fills`; `strokes`; `shadow`/`glow`/`blur`/`filter` `effects`; `geometry` with `paths` and `corners`; `motion.loop`; `parallax` off unless declared; `animations` / `tracks`; `text.marks` / `runs` / `artistic`; and `states`), and rejects legacy v1 payloads with `OimError.UnsupportedVersion`.
   - Extra utilities: `computeIdatSha256Hash(...)`, `encodeSignedOimPng(...)`, `createTamperedCopy(...)`.

4. **Cryptographic verification and resolution ([`OimCanonicalizerAndVerifier.kt`](oim-sdk/src/main/java/media/oim/sdk/crypto/OimCanonicalizerAndVerifier.kt))**
   - `canonicalJson(...)` / `serializeCanonicalBytes(...)`: drops `signature`, `key_version`, `timestamp` and `creator_user_id` at the root only, sorts keys recursively by Unicode code point, turns integral floats into integers, rounds the exact binary value to 6 decimals (as JS `toFixed(6)`) and emits unescaped UTF-8.
   - `hasNumberOutOfRange(...)`: rejects integers outside the IEEE-754 safe range ($\le 2^{53} - 1$).
   - `verify(...)` and `signCanonicalPayload(...)`: ECDSA P-256 signatures (a 64-byte signature is always IEEE P1363; other lengths are ASN.1 DER) plus `IDAT` raster integrity (`sha256-idat`). On tampering, `SecurityStatus` sets `isRefused = true` and `reeditPermission` drops to `ReeditPermission.AUTHOR_ONLY`.
   - `resolveContent(...)` and `resolvePalette(...)`: multilingual chain (`*`, requested language, variants, `en`, `es`, default) and palette resolution (`requested`, `dark`/`light`, `default`).

5. **L1/L2 cache and resilient transport ([`OimCacheManager.kt`](oim-sdk/src/main/java/media/oim/sdk/cache/OimCacheManager.kt), [`OimServiceClient.kt`](oim-sdk/src/main/java/media/oim/sdk/network/OimServiceClient.kt))**
   - Two-level cache: **L1 (RAM)** + **L2 (disk, atomic `.tmp -> rename` writes)** with an LRU policy weighted by `OimCachePriority` (`LOW`, `NORMAL`, `HIGH`, `CRITICAL`), TTL, `ETag` / `Last-Modified`, `onTrimMemory`, `invalidateIfHashChanged`, and unverified files rejected.
   - `OimServiceClient` with `ConnectivityManager`, retries with exponential backoff + jitter (`OimRetryPolicy`), `Content-Length` and final `IEND` checks (`hasCompletePngTrailer`), and `OimLoadState.DegradedFromCache` when the network fails.

6. **Rendering, typography and animation**
   - **[`OimPlayerView.kt`](oim-sdk/src/main/java/media/oim/sdk/ui/OimPlayerView.kt)**:
     - Normalized `0..100` projection with `cqw`-scaled type independent of `fontScale`, `.clipToBounds()` clipping under zoom/pan, and optional gravity-sensor and touch-drag parallax.
     - Shared polygon clipping (`buildGeoClipShape` / `buildRegularPolygonPath` / `buildStarPath`) for `circle`, `pill`, `triangle`, `diamond`, `pentagon`, `hexagon`, `octagon`, `star`, rectangles with 4 independent radii and multi-path `svgPaths` (`fillRule`, `opacity`, 6-float `transform`).
     - `OimCroppedImage`: `cover`, `contain`, `scale-down`, `fill`, focal framing (`cropX`, `cropY`, `cropZoom`) and mirroring (`flipX`, `flipY`).
     - `effects`: shadow (`blur`, `x`, `y`, `opacity`, `colorRole`), two-pass glow (`0.3r` and `0.7r`) with `BlurredEdgeTreatment.Unbounded` over alpha silhouettes (`BlendMode.SrcIn` for images, `tintAnnotatedTextSilhouette` for text, `tintOverride` for vectors), layer blur and filters (`OimFilterSpec`).
   - **[`OimPatternAndGradientRenderer.kt`](oim-sdk/src/main/java/media/oim/sdk/ui/OimPatternAndGradientRenderer.kt)**:
     - Vector `pattern.tile` rendering with `renderPatternTileBitmap` + `BitmapShader(TileMode.REPEAT)`, zoom matrix and animated offset (`motion`), palette recoloring (`rawBg`/`rawColors`) and `linear`/`radial` gradients (`OimGradientBox`).
   - **[`OimPatternTile.kt`](oim-sdk/src/main/java/media/oim/sdk/ui/OimPatternTile.kt)**:
     - The tile of a pattern without its own drawing: presets, SVG icons, paths and text laid out as `generatePatternSVG` does (`sizes`, `counts`, `dispersions`, `spread`). Inside an icon, `transform`, `style` and `<use>` are ignored.
   - **[`OimFontLoader.kt`](oim-sdk/src/main/java/media/oim/sdk/ui/OimFontLoader.kt)**:
     - Embedded TTF/OTF, **WOFF1** (`0x774F4646` → SFNT) and **WOFF2** ([`Woff2.kt`](oim-sdk/src/main/java/media/oim/sdk/ui/Woff2.kt): Brotli via `org.brotli:dec`, rebuilt `glyf`/`loca`), and nearest-weight selection (`findBestFont`). A transformed `hmtx` or a font collection falls back to the system font.
   - **[`OimKeyframeSampler.kt`](oim-sdk/src/main/java/media/oim/sdk/animation/OimKeyframeSampler.kt)** and **[`OimTextAnimator.kt`](oim-sdk/src/main/java/media/oim/sdk/animation/OimTextAnimator.kt)**:
     - Track sampling (`x`, `y`, `r`, `s`, `o`, `b`) with `cubic-bezier` curves and CSS easings.
     - Text effects: `fade-chars`, `slide-up`, `bounce-chars`, `reveal-mask`, `scale-in`, `rise-words`, `wave-chars`, `typewriter`, `glitch-cyberpunk` and `glitch-slice`.

---

## Build and test

```bash
cd sdks/android
./gradlew :oim-sdk:testDebugUnitTest
```

Add `sdk.dir` to `local.properties` or set `ANDROID_HOME`.

## Performance checks

- **On screen:** `OimPlayerView(..., showPerformanceOverlay = true)` draws frame rate, median and p95 frame time,
  and stutters (frames over 1.5x the display's budget) against the screen's real refresh rate (60/90/120 Hz).
  It requests a frame every vsync, so it keeps an idle player drawing: read it while the file animates or scrolls.
- **System trace:** record with Perfetto or Android Studio's profiler and look for the `oim:decode-image` and
  `oim:parse-path` sections, beside Compose's own composition and draw slices. That also measures an idle player.

## Conformance, tests and references

- **Unit suites**:
  - [`SpecConformanceTest.kt`](oim-sdk/src/test/java/media/oim/sdk/SpecConformanceTest.kt): every `@oim-media/spec` vector. The 48 v2 vectors must decode and verify; legacy v1 vectors must be rejected with `OimError.UnsupportedVersion`; `canonical-cases.json` must produce the exact canonical bytes and flag every out-of-range number.
  - [`OimBinaryCodecTest.kt`](oim-sdk/src/test/java/media/oim/sdk/OimBinaryCodecTest.kt): detailed decoding of selected vectors, v2 schema, animations, `pattern.tile` and `glow`/`shadow` effects.
  - [`OimPatternTileTest.kt`](oim-sdk/src/test/java/media/oim/sdk/OimPatternTileTest.kt): the pattern layout against the cases web and Flutter share (`pattern-cases.json`), and the paint of icons and palette roles.
  - [`OimCanonicalizerTest.kt`](oim-sdk/src/test/java/media/oim/sdk/OimCanonicalizerTest.kt): canonical JSON rules, multilingual fallback, palettes and keyframe sampling.
  - App suites in [`app/src/test/java/com/example/`](../../apps/viewer-android/app/src/test/java/media/oim/viewer/): `OimSdkUnitTest`, `OimCacheAndResilienceTest`.
- **Conformance files**: read in place from [`packages/spec`](../../packages/spec) (`vectors-2/`, legacy `vectors/`, `canonical-cases.json`); `oim-sdk/build.gradle.kts` passes the path to the tests, so there are no copies to keep in sync.
- **External references**:
  - OIM documentation: https://oim.media/docs/
  - OIM repository: https://github.com/oim-media/oim
  - Spec and reference packages used for parity: `@oim-media/core`, `@oim-media/scene`, `@oim-media/player-oim` and `@oim-media/spec`.
  - Platform endpoints: `https://library.oim.media/v1/showcase` and `https://api.oim.media/v1/media/keys`.
