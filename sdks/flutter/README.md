# oim_flutter

Native Dart and Flutter SDK for `.oim` interactive images. It reads the file,
verifies its signature and image seal offline, and renders it with the
`OimPlayer` widget. It passes the same conformance vectors as
`@oim-media/player-oim` (`packages/spec/vectors`).

## Install

Requirements: Dart 3, Flutter 3.10+. Works on Android, iOS, web and desktop.

```bash
flutter pub add oim_flutter
```

Or add it directly in `pubspec.yaml` from [pub.dev](https://pub.dev/packages/oim_flutter).

### Dependencies

The SDK is a viewer, like the web player, so it depends on as little as it can:

| Package | Why |
|---|---|
| `pointycastle` | ECDSA P-256 signature check and the SHA-256 image seal. |
| `lottie` | Lottie layers. |
| `brotli` | Embedded WOFF2 fonts. |
| `flutter_svg` | SVG paths and pattern tiles. |

It makes no network calls: you load the bytes however you like (`http`, `dio`, an asset, a file picker) and hand them over.

## Render a file

```dart
import 'package:oim_flutter/oim_flutter.dart';

OimPlayer(
  bytes: fileBytes,          // the whole .oim.png
  language: 'es',            // optional; English when unset
  errorBuilder: (context, error) => const Text('Cannot open this file'),
)
```

## Options

| Parameter | Default | What it does |
|---|---|---|
| `bytes` | required | The whole `.oim.png`. |
| `language` | English | Language to show; falls back through the file's languages. |
| `palette` | file default | Palette name to apply. |
| `prefersDark` | app theme | Picks the file's dark or light palette when no `palette` is given. |
| `allowDynamicColors` | `true` | `false` ignores the work's palettes. |
| `isInteractive` | `true` | `false` turns off taps, hovers and state changes. |
| `showBaseImage` | `true` | Paint the file's base image under the layers. |
| `allowLottie` | `true` | `false` skips Lottie layers. |
| `disableAnimations` | `false` | Show the final frame, with no animation (e.g. behind a modal or under reduced motion). |
| `fontFamily` | platform | Family for text that names none. Embedded fonts and named families still win. |
| `errorBuilder` | none | Widget shown when the file cannot be read, or is refused (`OimRefusedException`). |
| `verifySignature` | `true` | Check the signature and image seal before painting. |
| `statesController` | none | Fires named events into the file's page states (see Page states). |
| `onState` | none | Called with the name of each page state entered. |
| `keys` | `oimEmbeddedKeys` | Public keys the signature is checked against. |
| `onSecurityStatus` | none | Called with the file's `OimSecurityStatus`. |

Like the web player, `OimPlayer` paints the layers only of a verified file (or a valid one without an image
seal). An unsigned file, or one signed with an unknown or expired key, shows its PNG alone; an altered one is
refused through `errorBuilder`. Set `verifySignature: false` only for bytes you verified yourself.

## Page states (experimental)

A 2.x file can carry `extensions["oim:states"]`: named states of the whole work, moved between by `press`, `hover`, `leave` and named events. The player runs them by itself. Send your own events with a controller:

```dart
final states = OimStatesController();

OimPlayer(bytes: bytes, statesController: states, onState: (name) => debugPrint(name));

states.fire('flip');
```

The player starts at the file's first state, plays each transition once and holds its end; an event halfway starts from the values on screen. `isInteractive: false` leaves the states out, for lists of thumbnails; `disableAnimations` jumps to each state.

Not covered: a state's `loop` is ignored, and a mask layer does not turn or scale about the centre of a group's state.

## Read and verify without rendering

```dart
final result = extractOIM(fileBytes);
final status = verifyOim(result);   // OimSecurityStatus
if (isRefused(status)) {
  // altered file: show neither its image nor its layers
}
final permission = permissionOf(result.metadata); // reedit permission
```

`verifyOim` checks against the keys the SDK ships (`oimEmbeddedKeys`); pass `keys:` to use your own list.
`OimSecurityStatus` uses the same vocabulary as the web player, plus
`unknownKey`: the SDK never contacts a server, so a `key_version` it does not
carry is reported instead of fetched. Files written with the legacy Spanish
`reedicion` key are read the same as `reedit`.

## Test

```bash
flutter test
```

`test/conformance_test.dart` and `test/v2_conformance_test.dart` run the conformance vectors in `packages/spec/vectors` and `packages/spec/vectors-2`.
Set `OIM_RENDER_OUT=<dir>` to have `test/render_snapshot_test.dart` write a PNG
of each rendered vector.

## License

Apache-2.0. See the repository [LICENSE](../../LICENSE).
