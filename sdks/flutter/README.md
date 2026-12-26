# oim_flutter

Native Dart and Flutter SDK for `.oim` interactive images. It reads the file,
verifies its signature and image seal offline, and shows it: `OimImage` where you
would use an `Image`, `OimPlayer` for full control. It passes the same conformance vectors as
`@oim-media/player-oim` (`packages/spec/vectors`).

## Install

Requirements: Dart 3, Flutter 3.10+. Works on Android, iOS and desktop; on the web use the `<oim-player>` element (`@oim-media/player-oim`).

```bash
flutter pub add oim_flutter
```

Or add it directly in `pubspec.yaml` from [pub.dev](https://pub.dev/packages/oim_flutter).

### Dependencies

The SDK is a viewer, like the web player, so it depends on as little as it can:

| Package | Why |
|---|---|
| `pointycastle` | ECDSA P-256 signature check. |
| `crypto` | SHA-256: the image seal and the signed text. |
| `lottie` | Lottie layers. |
| `brotli` | Embedded WOFF2 fonts. |
| `flutter_svg` | SVG paths and pattern tiles. |

Only `OimImage.network` uses the network, and only for the address you give it. `OimPlayer` never does: you load the bytes however you like and hand them over.

## Show it as an image

```dart
import 'package:oim_flutter/oim_flutter.dart';

OimImage.network('https://example.com/offer.oim.png', width: 320, fit: BoxFit.cover)
```

Also `OimImage.asset`, `OimImage.file` and `OimImage.memory`. It takes the size, `fit` and `alignment` an `Image` takes, and costs about the same in a list:

- The file is read and verified away from the interface, and downloaded once however many widgets show it.
- It is still by default. Its pictures decode at the size they are seen, and once painted only one image of the whole work stays in memory.
- Works that fly past in a fast scroll are not loaded.

| Parameter | Default | What it does |
|---|---|---|
| `width`, `height`, `fit`, `alignment` | the work's size, `contain`, centre | As in `Image`. |
| `interactive` | `false` | `true` plays the animations and answers taps, hovers and page states. Use it for the one work the user is looking at. |
| `language` | the app's | Language to show; falls back through the file's languages. |
| `palette` | file default | Palette name to apply. |
| `semanticLabel` | the file's description or title | What a screen reader says. `excludeFromSemantics: true` for a decorative one. |
| `loadingBuilder`, `errorBuilder` | nothing | Shown while the file arrives, or when it cannot be shown (an altered one gives `OimRefusedException`). |
| `headers` (network) | none | Sent with the request. That file is then kept only in memory. |

`OimCache.instance` holds what is kept: up to 32 MB of files and 48 MB of finished pictures in memory, and 64 MB on disk, in the system's folder for temporary files. The server's `Cache-Control`, `ETag` and `Last-Modified` are followed; without them a file is asked about again after 6 hours. With no connection the last copy is shown. Its limits can be changed, and `evict(url)` and `clear()` forget.

To read a file yourself in the background, `await OimFile.load(bytes)` and give it to `OimPlayer.file(file)`.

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
| `bytes` | required | The whole `.oim.png`. It is read on the spot; `OimPlayer.file` takes one read in the background. |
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
