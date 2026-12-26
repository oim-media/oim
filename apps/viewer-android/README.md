# OIM Viewer for Android

Sample app for the [OIM Android SDK](../../sdks/android): a gallery of the public OIM library and an immersive viewer for `.oim` / `.oim.png` files, with signature verification, language and palette switching, zoom and parallax.

- **Home** ([`LibraryScreen.kt`](app/src/main/java/media/oim/viewer/ui/screens/LibraryScreen.kt)): the last works opened, the public library (`https://library.oim.media/v1/showcase`) with infinite scroll, categories and search, and a button to open local files (`ACTION_OPEN_DOCUMENT`).
- **Viewer** ([`ViewerScreen.kt`](app/src/main/java/media/oim/viewer/ui/screens/ViewerScreen.kt)): the work's picture shows at once and the live work takes its place. The screen takes the colour of the work's edge, a tap hides the controls, and a wide work turns the phone. Pinch to zoom, pan, double tap to reset, sensor and touch parallax, animation replay and sharing.
- **Panels** ([`ViewerPanels.kt`](app/src/main/java/media/oim/viewer/ui/screens/ViewerPanels.kt)): colours and languages, what the signature says in plain words, and the technical data.
- **Language**: files open in the device's language when it is Spanish, otherwise in English; if a file lacks it, in the file's default language. A language the reader picks applies to the next files too.
- UI strings in English (`res/values`) and Spanish (`res/values-es`).

## Build and run

Requirements: JDK 17+ and the Android SDK (`compileSdk = 36`, `minSdk = 24`). The build includes `../../sdks/android`, so the SDK is compiled from source and both share `sdks/android/gradle/libs.versions.toml`.

```bash
cd apps/viewer-android
./gradlew :app:testDebugUnitTest :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
