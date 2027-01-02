# Changelog

All packages share one version, equal to the contract version (`CONTRACT_VERSION`
in `@oim-media/core`). A release tag `vX.Y.Z` publishes all of them.

## 1.55.0

- Contract: a state can change the words of a text layer (`text`, one for all or one per language) and leave by itself after 1 to 60 seconds (`after`). Painted by the web player, Android and Flutter. Since this version a key a reader does not know in a state is ignored; earlier readers refuse the whole block, so there a work that uses `text` or `after` stays in its initial look.
- Player: a touch is not a hover. A tap did the hover and undid it at once.
- Player: `setText` keeps the letter animation of its text, and the words read aloud are the ones on screen.
- Player: a player left behind by a jump to another part of the page stops. It kept playing out of sight.
- Files do not need to be signed again.

## 1.54.4

- Player: the texture of a layer stays under the layers on top of it. It was painted over them, so one cloth showed through another. Files do not need to be signed again.

## 1.54.3

- Player: a layer whose look changes on hover, or whose animation starts on a press, reacts without carrying an action too. The pointer passed through it. Files do not need to be signed again.

## 1.54.2

- Android, Flutter: a texture with the author's own picture is painted, as on the web. Its preset was painted instead.
- Player: the texture of an SVG layer stays on its drawing, as in the editor. It covered the whole box. Files do not need to be signed again.
- Player, Android: an SVG of one path painted with its own gradient is painted. It was left out. Files do not need to be signed again.
- Android: the gradient of a path keeps the transparency of its stops.
- Flutter: an SVG of one path with its own colour, such as an icon, is painted. It was left out.

## 1.54.1

- Player: the texture of a photo with transparent parts stays on the photo, as in the editor. It covered the whole box. Files do not need to be signed again.

## 1.54.0

- Contract: a `texture` effect can carry the author's own picture (`image`), repeated over the layer instead of the preset. Layers that share it store it once (`shareTextureImages`). A reader that does not know it paints the preset. Painted by the web player; Android, Flutter and the native viewer paint the preset for now.
- Player: the texture of a heart, a star and other figures follows their outline. It was cut with another drawing of the same figure and left a strip bare. Files do not need to be signed again.
- Player: the stroke of a layer with a picture is seen at its full width, as in the editor. The picture covered the half that falls inside the box. Files do not need to be signed again.
- Player: a flipped photo in a frame, cropped away from its centre, fills its frame, as in the editor. It was mirrored about the crop point and left part of the frame empty. Files do not need to be signed again.
- Android, Flutter: a text taller than its box overflows it above and below by the same, as on the web. Android pushed it down; Flutter cut the lines that did not fit.
- Flutter: a line of text that is all marked keeps the line height of its text. It sat higher.
- Flutter: a colour written as `rgb()` or `rgba()` is painted. A fill, a stroke, a text or a shadow with one lost it; a mask's frame came out blue.
- Android, Flutter: a backdrop filter applies its brightness, contrast, saturation and hue, as strong as its layer is opaque, as on the web. Only its blur and its preset were applied. On Flutter it follows the round corners of its layer.
- Desktop, Android and Flutter viewers: a pack of the library says how many pages it has, and opens with all of them: a preview of each and arrows to go from one to the next. Before, only its cover was seen.
- Font Studio: strokes of a hand-drawn letter that cross add up. Where they crossed the letter came out hollow. A font with very thick strokes is built: one character, often « or k, refused the whole font. The thickest settings are still refused, naming the character.
- Flutter viewer: a work opens in the reader's language, Spanish or English, when it has it. It opened in the first language of the file.

## 1.53.0

- Contract: four things that no reader uses are no longer written: the list of languages repeated in `variables.modes`, a shadow's `spread` when it is 0, and, by the signer and the editor, `timestamp` and `text.runs`. Files that carry them stay valid and look the same; nothing has to be signed again. The Android SDK no longer reads `runs`, which it never painted.
- Spec: `filter-presets.json` lists what each named image filter does, and the specification says the order, the units and the limits of the settings. A new reader no longer has to copy them from our code.
- Player: with `disable-animations`, moving patterns, infinite layers and waving text no longer move. They started after the scene had been told to rest. A text whose animation splits it in letters now rests as it was written: it keeps the colours of its marks, and typed text is all there.
- Player and Android: a window mask limited to its own box (`mask.scope: "group"`) paints only there. It painted the whole canvas and hid the background. No file has to be signed again. The specification now says what each scope covers.
- Shapes: a stroke can be a linear or radial gradient, on the web, Android and Flutter. `upgrade` drops it no longer: a shape with `strokePaint: "gradient"` lost its stroke when it was exported. Files already signed keep looking as they do until they are exported again.
- Android and Flutter: shadows and glows of shapes and pictures spread as far as on the web. Their blur was half as wide. The specification now says how each kind of layer measures it.

## 1.52.6

- Desktop viewer (Tauri): text from a file or from the library can no longer become part of the page: palettes, languages, versions and names are escaped, the window has a content security policy, and the unused permission to read files is gone. Downloads are HTTPS only and stop at 100 MB as they arrive. Files open without blocking the window and travel to it as bytes, not as text; one that cannot be opened now says so.
- Flutter viewer app: a file is read and verified once, away from the interface; it was done twice, on it. The library uses the cache of the SDK, so a work already seen opens from disk, and a work that cannot be fetched says so.
- Desktop viewer (Tauri): the panel reads format 2.0. It showed no layers and hid the controls of colour themes, animations and Lottie in every 2.0 work.
- core: a palette named `__proto__` in a file could write on the prototype every object shares. Only the palettes the document names are read.
- Android: `OimImage` shows a work the way `Image` shows a picture: `OimImage("https://…", contentDescription = "Offer")`, with `contentScale`, `alignment`, a loading and an error slot. The same work in several places is downloaded once, its pictures decode near the size they are seen, and it ends as a single image. Still by default; `interactive = true` plays it.
- Android: the PNG of a work is decoded only when the player paints it, which most 2.x works never do. `OimLoadedAsset.bitmap` decodes it when it is read, and does not keep it. Embedded fonts are unpacked while the file loads, no longer as it opens, and `disableAnimations` also rests Lottie layers.
- Android: the memory cache counts all a file holds, and a copy on disk goes when the server says the file is gone or no longer allowed.
- Flutter: `OimImage` shows a work the way `Image` shows a picture: `OimImage.network(url)`, `.asset`, `.file` or `.memory`, with `fit`, `alignment`, a loading and an error widget. It downloads once and keeps the file in memory and on disk, reads and verifies it away from the interface, decodes its pictures at the size they are seen, and ends as a single image. Still by default; `interactive: true` plays it. `OimFile.load` and `OimPlayer.file` do the reading in the background for those who want the player.
- Flutter: a file is read and verified several times faster. SHA-256 comes from `crypto`, about six times as fast as before.
- Android viewer app: a new home and a new viewer. The home is one screen, with the last works opened, the library and a button to open a file. In the viewer the work fills the screen on the colour of its own edge; a tap hides the controls, wide works turn the phone, and a panel changes colours and language while the work stays in sight. What the signature says is told in plain words, with the technical data behind a button. Works can be shared.
- Android, Flutter: every generated background is drawn as on the web (bars, blurred fields, rings, rays, triangles, blobs, scatters, cubes, gradients and their mixes). All but the waves, peaks, steps, zigzag and soft mesh came out as waves.
- Core: rings painted with a reversed palette of three or more colours, or with a single one, no longer throw, and a very tall, very thin box no longer asks for millions of cells.
- Android, Flutter: animations play as on the web.
  - A keyframed opacity takes the place of the layer's own; they were multiplied, and a layer at 50 % came out darker or fainter than designed.
  - A group moves as one piece around its own centre. Flutter turned it around the centre of the canvas and answered the pointer anywhere on it; Android turned each layer on its own.
  - The easing of an animation shapes its whole lap, and may overshoot; an entrance and a loop both play, whichever comes first in the file.
- Flutter: a hover waits for the pointer; one made of tracks played by itself on load. Tracks with different times keep their values, and an entrance shown by an action no longer plays on load.
- Android: the named loops (`pulse`, `float`, `bounce`, `spin`), the entrances, the wave, the glitch and the typewriter with its cursor have the web's timing and distances. Text that moves letter by letter keeps its colour, outline and shadow, and texts rest when animations are off.
- Android, Flutter: the stroke of a figure (an ellipse, an arch, a star) is drawn inside its box with round ends, as on the web.
- Android, Flutter: a curve or a dash that no design needs (not finite, or thousands of pieces per layer) is ignored.
- Android: a texture (dust, paper, grain) and the grain of a generated background are made while the file is read, once, and no longer at the first draw. A work with dust and scratches froze the screen for seconds as it opened.

## 1.52.5

- Player: a text that comes in letter by letter, or waves, keeps its words whole. A line could break between any two letters («gift / s, wrapped i / n light»).
- Player: with animations off, a title with an elastic loop rests at its own size. It stopped at its largest moment, cut by the edge.
- Android: with animations off, a layer whose loop fades in stays visible, as on the web. It rested on its first, invisible frame.
- Android, Flutter: a layer comes in and then loops, as on the web. Android played only the loop, and Flutter only the last animation of the list.
- Flutter: a keyframed loop waits for its `delay`, and keyframes move and blur at the scale the work is shown at. They moved in screen pixels, too far in a small view.

## 1.52.4

- Player: a layer can come in and then loop. With both on the same property (a slide, then a float), the loop held its first frame while it waited and the slide was not seen.
- Player: a layer that is pressed through states is a real button for the keyboard and screen readers: Tab reaches it, its focus is visible, and pressing it keeps the focus. The browser warned that the focus was inside a hidden area.
- `@oim-media/svg-studio` 0.1.3: carries the shape operations of 1.52.2 (`./boolean`) and leaves its test font out of the package.

## 1.52.3

- Player: when a work cannot load, what the page put inside `<oim-player>` shows in its place (an `<img>`, for example), as in `<video>`. It left an empty box. An altered file still shows its warning and nothing else.
- Player: a page served over plain `http` gives the browser no way to check the signature, and the work came out blank. It shows the content inside the element, or the work's own picture, and the console says that the page needs `https`.
- Player: a file that is not there (404) is downloaded once less per load.
- `@oim-media/spec`: the package no longer carries the 1.x golden images, most of them equal to the 2.0 ones. They stay in the repository. `tools/parity.mjs` compares with the 2.0 goldens by default.
- `@oim-media/color-field`: its tests are no longer in the published package.

## 1.52.2

- SVG Studio: two or more shapes can be united, subtracted or intersected into one editable path (`@oim-media/svg-studio/boolean`). Baking a scaled layer into its nodes scales its outline too; it kept the old width.
- 1.x to 2.0: an SVG layer's fill paints only the figures that take it (`currentColor`, or no fill of their own); with a palette role it repainted every filled figure, so a drawing with several colours came out in one. A published 2.0 file keeps the colours it was exported with.

## 1.52.1

Published for the Android and Flutter SDKs; the npm packages stay at 1.52.0.

- Flutter: a pattern's figure is outlined only when it states a `stroke`, as on the web: an icon with `fill="none"` and no `stroke` was outlined, and one with a `stroke` and no width was not.
- Android: a pattern draws its own `svgs` (icons, paths, emoji), `sizes`, `counts`, `dispersions` and `spread`, on the web's layout, and every preset is the web's (`grid`, `waves`, `stripes`, `zigzags` and `bubbles` were its own drawings). `zoom-in`, `zoom-out` and `pulse` take the period there and back; they took twice as long.
- Android: a file with no signature, or signed with an unknown or expired key, shows only its PNG, as the specification says; its layers were painted. A host that shows its own files signs them with a key registered through `registerTrustedPublicKey`.
- Flutter: a box number that is none (a word, a list, an infinite) is left out, as on Android; the player showed an error in place of the whole work.
- Flutter: a text with no `width` fits its content, up to its `maxWidth` (80 % of the canvas without one) and the canvas edge, as on the web; it failed to lay out.
- Android: an endless loop shows its copies only inside its layer, and rests when the host turns animations off (`disableAnimations`); a layer smaller than the canvas showed a second copy beside it, and the loop kept moving. A turned or flipped layer loops along its own side and inside its turned box, as on the web; its copies ran along the canvas.
- Android: a group's `hover` holds while the mouse goes from one of its layers to another; it left the group and hovered it again, which flickered.
- SVG Studio: an SVG whose arcs are written compactly (`a40 40 0 0180 0`, common in minified icons) keeps its shape when opened and exported; the arc was lost or bent. Rounding no longer joins two numbers written without a space (`1.04.5`).

## 1.52.0

- Patterns: `spread` (1 to 4) lets the figures cover up to 640 units before they repeat, on one shared grid where none sits on another; the 160-unit tile repeated in sight and piled its figures up at a high dispersion. Without it every pattern is drawn as before. 1.x: `fillPatternSpread`. An older player draws the 160-unit tile, and an older validator refuses the file.
- Patterns: `bubbles` draws its ring; it had no colour, so only the highlight showed. A published work with this pattern changes its look.
- Flutter: a 2.x pattern keeps its `sizes`, `counts`, `dispersions`, own `svgs` and `motion`; the player dropped them, so it drew 15 still figures of the preset.
- Android does not draw `spread` yet, nor a pattern's `sizes`, `counts`, `dispersions` or `svgs`: it keeps its own 160-unit tile.
- Android: a group with its own `languages` hides its children in the others, as on the web.
- Android: a layer or a group whose box is huge, or holds something that is not a number, no longer crashes the player.

## 1.51.0

- Patterns: a figure drawn from an SVG takes its colour. `currentColor` came out black, an outline icon lost the `fill="none" stroke` of its root, and a drawing on a viewBox other than 24 came out at its own size. A published file whose pattern showed any of these looks different with this player.
- Upgrade: a 1.x pattern whose first figure is a long SVG gives a valid 2.x document; its markup went into `preset`, over the 64 characters allowed, and the file was refused.
- Contract: a loop's `direction` also takes `top_to_bottom` and `bottom_to_top` (1.x `parallax.infinite` and 2.x `motion.loop`). An older player loops them sideways, and an older validator refuses the file.
- Flutter and Android: vertical loops run as on the web. Flutter: a 2.x `motion.loop` moves its layer (it was read and not run), and a pattern's figure keeps the paint and viewBox of its root.
- Flutter and Android: both players run the experimental `oim:states`, with the web's rules: taps, hovers and named events move between states, a tween holds its end, and an event halfway starts from the values on screen. Flutter: `statesController`, `onState`. Android: `statesController`, `onState` and `disableActions`. A state's `loop` is read and not run.
- Flutter: a group inside a group is painted inside it, so it follows its parent's opacity, rotation, visibility and actions; it was painted apart.
- Flutter: a turned layer takes taps on its drawn figure, not on its unturned box.
- Core: `oim:states` refuses the easings a browser throws on: a `cubic-bezier` with an x outside 0..1, and `steps()` with no jump or more than 1000.

## 1.50.2

- Web player: a layer placed by an anchor (a text set by its centre or right edge) turns and scales about its own centre, so a state's `rotation` or `scale` pivots there; it pivoted about a point off to one side. The static picture is unchanged.

## 1.50.1

- Web player: a state's `fill` on a layer drawn as SVG (a circle, a star, a one-colour drawing) paints its shape; it painted a rectangle behind it.

## 1.50.0

- 1.x state actions take `fire` (value: the event name), carried to the 2.x `fire` action of the experimental `oim:states`, so an editor can send named events.

## 1.49.0

- Experimental `oim:states` (2.x `extensions`): named states, events (`press`, `hover`, `leave`, named) and a tween between states that holds its end. The web player loads it only when actions are allowed; `player.fire(name)`, the `fire` interaction action and the `oim:state` event.

## 1.48.1

- Upgrade: an SVG layer's fill colour paints only the figures its drawing fills; `fill="none"` stays unfilled, and a path with its own gradient keeps it.
- Flutter and Android: a 2.x drawing paints each path's own fill gradient, as the web does. Flutter and Android also play `repeat` and press/action toggles like the web.

## 1.48.0

- Contract (1.x): `style.animation.trigger` also takes `"press"` and `"hover"`, and `style.animation.repeat` (`"once"` | `"forever"`) says how the timeline plays. The upgrade writes them to the 2.0 `on` and `repeat` as written; without `repeat` nothing changes.

## 1.47.1

- Player: a press or `play` action on an animation that says its `repeat` toggles: `once` plays forward and holds the end, the next press plays back from where it is; `forever` starts, the next press stops it and eases back to rest. Without `repeat` a press plays as before.
- Player: a hover with `repeat: "forever"` loops while hovered and eases back to rest on leave.
- Core/player: a looping rotation that ends where it starts keeps turning forward (`animationFrames` runs tracks through `seamlessTrack`).
- Player: a page builds at most one scene per frame, works on screen first.

## 1.47.0

- Core (2.x): animations take an optional `repeat` (`once` | `forever`). `animationCycle` reads trigger and repeat from any animation; `on: "loop"` is read as `load` + `forever`, and the upgrade now writes that instead of `loop`.
- Core: `seamlessTrack` plays a looping rotation that ends where it starts the same way all round (no spin back on restart); `loopJumps` tells when a loop would jump.
- Readers older than 1.47.0 reject a 2.x file that carries `repeat` (strict schema).

## 1.46.1

- Android and Flutter: a path dash of zero length (e.g. `[0, 6]`) draws as SVG does: dots with a round cap, squares with a square cap, nothing with a butt cap. Android used to draw it solid and Flutter not at all.
- Android and Flutter draw a per-path SVG dash (1.46.0).
- Spec: `svg-path-dash-zero` vector; refreshed 1.x goldens of `svg-path-dash`, `frame-shapes` and `shape-shadows`; CI runs the web player against the 1.x goldens.

## 1.46.0

- Core: a 2.x drawing path can carry its own `dash: [dash, gap]`. `normalizeSvg` keeps different dashes on their own paths (a negative dash draws solid, a huge one is capped), and the 1.x upgrade keeps a dash shared by every path of an SVG layer.
- Scene: each path draws its own dash; a trim keeps it.

## 1.45.0

- Core: `pathsToSvg` writes clean SVG from the paths `normalizeSvg` returns, and `normalizeSvg` reads it back with no loss and the same paths.

## 1.44.0

- Core: `normalizeSvg` turns any SVG into 2.0 paths without a DOM. It reads `<style>`, `style`, `<use>`/`<symbol>` and gradients, refuses what cannot be drawn safely (masks, clips, external references, entities), and names every loss. `upgrade()` now returns `losses` per SVG layer, and `svgToPaths` is a thin wrapper over it.

## 1.43.1

- Player: reads a `.oim` once its base image has arrived, so a server without cache headers sends each file once instead of twice.

## 1.43.0

- Format 2.0: a `paths` geometry may carry `network`, the editable points its single path was drawn from (1.x `style.pathNetwork`). The upgrade keeps it when valid; renderers ignore it.
- Flutter: a figure's stroke now paints its `strokeCap` and its custom `strokeDash`, and 2.0 files carry the stroke's cap, join and dash through to it.

## 1.42.3

- Player: an embedded font is added to the page once, not on every mount. A gallery scrolled up and down piled up copies of each font until the tab ran out of memory.

## 1.42.2

- Restored original grain contrast and layer texture overlay opacity (`film-grain-35mm`, `vintage-paper`, `rough-canvas`) so previously published `.oim` files render with their original subtle texture intensity.

## 1.42.1

- `prism-bars`: base now fades to transparent so the canvas `colors.background` shows behind the bars, and added a `flip` (`Espejo` / `Flip`) toggle under `direction` to mirror the bar profile horizontally/vertically.

## 1.42.0

- New `prism-bars` generative background (`bars` primitive) supporting 6 envelopes (`ramp`, `crest`, `valley`, `wave`, `flat`, `pulse`), vertical/horizontal orientation, edge or center anchoring, blur softness, and bar gaps.
- Custom SVG `<defs><linearGradient>` and `<radialGradient>` fills/strokes are now preserved as structured `fillGradient` / `strokeGradient` in OIM 2.0 `paths` geometry and rendered by `@oim-media/scene` / `@oim-media/player-oim`.
- Improved analog grain contrast in `TEXTURE_CATALOG` (`film-grain-35mm`, `vintage-paper`, `rough-canvas`) and fixed double-opacity attenuation on non-text texture overlays.

## 1.41.0

- Stroke ends, corners and dash: 1.x `strokeCap`, `strokeJoin`, `strokeDash` → 2.0 `Stroke.cap`, `join`, `dash`. The player draws them on figures; absent, ends and corners stay round as before.

## 1.40.1

- A filled free path keeps its texture inside the path: `layerTextureMask` accepts `svgPath` + `svgViewBox`, and the scene masks with it (#384).

## 1.40.0

- `@oim-media/core`: new optional `style.pathNetwork`, the editable points of a free path, with a radius per corner. `networkToPathData` outlines it and `pathDataToNetwork` reads existing path data. Players are unchanged: the editor writes the outline into `svgPath`.

## 1.39.8

- `@oim-media/scene` / `@oim-media/player-oim`: without `mode="full"` the player is still, and a layer that fades in on a loop now shows at its most visible frame instead of staying invisible.

## 1.39.7

- `@oim-media/player-oim`: changing the language no longer adds a still copy of an image that loops (a parallax belt): the new picture goes into every copy of the track.

## 1.39.6

- `@oim-media/player-oim`: changing the language or the theme keeps animations going: the scene keeps its clock, a language change replays a text's entrance or timed text on the new words at the current time, and a palette change no longer restarts the scene.

## 1.39.5

- `@oim-media/core`: the 2.0 upgrade keeps the palette role of the canvas colour (`backgroundColorRole`) as `{ var, fallback }`; it was dropped, so a dark palette left the background light while the texts turned light and disappeared.

## 1.39.4

- `oim_flutter`: `text.letterSpacing` is design px (it was read as em, piling glyphs on one another); a radial gradient fill is CSS's farthest-corner ellipse, not a circle.
- Android SDK: `letterSpacing` in design px on all text; radial gradients as CSS's ellipse; a blurred gradient shape blurs in software (it stayed sharp below API 31); a layer larger than the canvas keeps its size and place; a texture no longer cuts a blur that spills past its box; a font without weight is 400, not 600.

## 1.39.3

- `@oim-media/core`: the 2.0 upgrade reads a negative 1.x position as a percentage off the canvas; it was read as a fraction, so a layer placed off an edge jumped thousands of px and the export failed.

## 1.39.2

- `@oim-media/core`: `compileRaw` keeps a layer's position off the canvas as the editor places it (a blob bleeding off an edge); it was clamped to the canvas and the layer moved.
- `@oim-media/scene`: blur, shadow and glow lengths are canvas-relative, so they scale with the displayed size instead of staying in fixed px.

## 1.39.1

- `@oim-media/core`: the 2.0 upgrade reads `conic-gradient(from Xdeg at 50% 50%, ...)`, which the editor writes; such a fill was refused and the layer fell back to its flat colour.
- `@oim-media/scene`: a blurred figure with a gradient, pattern or generative fill blurs past its silhouette instead of being cut back to a hard edge by its own mask.

## 1.39.0

- `@oim-media/core`: five generative fills, `field-rings`, `field-waves`, `field-blobs`, `field-fan` and `field-portal` (banded, blurred colour fields on a new `field` primitive). `GeneratorSpec.defaultColors` gives a generator its opening colours. Older players draw these ids as `stacked-waves`.
- `@oim-media/core` / `@oim-media/scene`: a texture on a geometric shape (circle, star…) stays inside its figure instead of covering its box (`layerTextureMask` takes `geoShape`, `width`, `height`).

## 1.38.7

- `@oim-media/scene` / `@oim-media/player-oim` skip painting `document.canvas.fills` over the base PNG when a 2.0 document carries an `oim:base` layer (`fixedInImage: true` baked layers stay visible under live layers).

## 1.38.6

- `@oim-media/core/v2` exports the animation frames and timing the player hands to WAAPI (`animationFrames`, `animationTiming`, `canAnimate`, `presetFrames`, `entranceFrames`, ...), so an exporter can paint any moment of an animation exactly as the player plays it.

## 1.38.5

- Android: a hidden group hides its children, and show/hide/toggle actions can target a group (groups were flattened and their visibility lost).

## 1.38.4

- Android: image filters keep their preset (noir, sepia...) and hue rotation; a shared image resource with `filters: { preset: "noir" }` painted in colour.

## 1.38.3

- viewers (Android, Flutter): the update button opens the release page instead of starting the APK download, which hung on some phones.

## 1.38.2

- android: a layer draws every shadow in its `effects`, not just the first (stacked text shadows).
- android: a blurred shape with opacity no longer gets its blur cut square at its box.
- player: the viewport snaps to whole device pixels and scales its layers from that exact size, so at a fractional devicePixelRatio the base no longer shows as a light line along the edge of a full-bleed dark layer.

## 1.38.1

- scene: only layers with interactions take the pointer. A label or icon drawn over a button no longer swallows the click meant for the button.

## 1.38.0

- format: a `setText` action takes one text per language (`value: { es, en }`) as well as a single text. The web player, Flutter and Android show the reader's language.

## 1.37.6

- player: reverts the 1 px overlay overscan from 1.37.5. It scaled the overlay against the base image, so layers drifted up to 1 px toward the edges (parity bench mask zone 0.2 % → 2.0 %). The 1.37.5 poster fix stays.

## 1.37.5

- player: a 2.0 poster whose layers are turned off shows its base image again instead of an empty frame.
- player: overlays get 1 px of overscan, so no hairline seam shows at fractional sizes.

## 1.37.4

- player: `@oim-media/player-oim/testing` is a separate build that trusts extra signing keys declared by the page, so end-to-end suites can verify files signed by a local backend's development key. The normal bundle is unchanged and has no trace of the hook.
- integrations: the Liquid banner section lives in `integrations/liquid-themes` and uses neutral wording.

## 1.37.3

## 1.37.2

## 1.37.1

- scene: a keyframe loop built while the player is paused (offscreen, not yet visible) starts when it plays; it used to be cancelled and never ran.

## 1.37.0

- android: the SDK only shows `.oim` files. `fetchPublicLibrary`, `OimLibraryClient`, `OimLibraryItem` and `OimLibraryLoadState` move to the viewer app; key sync stays as `OimKeysClient`. The test helpers `signCanonicalPayload`, `getLocalAuthorityKeyPair`, `encodeSignedOimPng`, `createTamperedCopy` and `serializeDocumentToJson` are no longer public.
- android: the SDK is ready for Maven Central as `media.oim:oim-sdk`, with the shared version, sources, javadoc and a signed POM; `release.yml` publishes it on demand (`maven`). CI keeps the AAR under 1 MB.
- flutter: a drawing of several paths paints every path, each with its own colour, stroke and transform, as the web does (it painted the first path only).
- flutter: a 2.0 pattern paints the `tile` the file carries, as the web does, instead of regenerating the preset with another layout; the canvas fill stays under the background pattern layer instead of covering it.
- player: a 2.0 layer whose fills, strokes, effects, animations, interactions, tracks, keyframes, actions, gradient stops or paths exceed the schema's limits is refused before painting (`LAYER_LIST_LIMITS` in `@oim-media/core`).
- scene, android: a cutout mask's `feather` blurs its edge (a standard deviation in canvas units), as Flutter already did; in all three the canvas edge stays opaque.
- core, scene, android, flutter: length bindings `{ var }` on a font size, a text's `maxWidth` and a stroke's width are resolved from the document's variables (`resolveLengthBindings`; cases in `@oim-media/spec/length-binding-cases.json`).
- trim: a rectangle and every path of a drawing are trimmed in the scene, Flutter and Android, and a dashed or dotted stroke keeps its dashes inside the trim. Android draws `geometry.trim`, the `trimStart` / `trimEnd` tracks and dashed and dotted strokes for the first time; Flutter now plays 2.0 tracks (it read the old `prop` / `frames` names).
- flutter: `OimPlayer` checks the signature by default (`verifySignature`), like the web player: an unsigned file shows its PNG alone and an altered one is refused through `errorBuilder`.
- spec: the retired `OIM_Seal` chunk is gone from the `filter-shape` and `mask-frame-fill` vectors.
- core, scene, android, flutter: a gradient paint's `preset` paints on any fill (and on a drawing's stroke on the web), not only on artistic text; the three presets live in `GRADIENT_PRESETS`, copied to `@oim-media/spec/gradient-presets.json`.

## 1.36.10

- viewers: the Flutter and Android viewers tell you when GitHub has a newer release, with its notes.
- viewers: accessibility fixes found with TalkBack (tap actions, security shield label, translated labels).
- flutter: v2 media filters (contrast, brightness, saturation) paint as factors, per-language font sizes apply, and a backdrop is clipped to its shape.
- flutter, android: a canvas image fill paints over the whole canvas.
- scene: a word a little wider than its box runs past it whole instead of breaking.
- core: a turned box keeps its position off the canvas instead of being clamped.
- deps: Rust lockfiles and okio updated for security advisories.

## 1.36.9

- core: an auto-width text compiles to `maxWidth: 100cqw` instead of `"none"`, so players no longer wrap it at 80 % of the canvas.
- android: an uncoloured path still clips an image fill; curved artistic text drops linear text.
- native: match the web on shape strokes, generative fills and the arrow preset.
- liquid themes: the banner section paints the PNG before the player script loads.

## 1.36.8

- android: native Canvas rendering for curved (`arc`/`wave`) and straight artistic text with 3D extrusion, outside/inside strokes, and gradient face presets (`artistic-text` passes golden parity without exception).
- android, player-oim: drop remaining OIM v1 (`1.x`) parsing/serialization and dead `slots_raw` normalization (`OimError.UnsupportedVersion` on Android).

## 1.36.7

- core, flutter, android: stretch 3D artistic text extrusion up to 200 px (1 px per step up to 60 px, capped at 60 evenly spaced steps above 60 px).
- android: full 3D artistic text parity (angle, progressive shading, outside/inside strokes, face gradients `sunset-gold`/`metallic-chrome`/`neon-glow`), 2.0 layers, embedded WOFF2 fonts, Gaussian blur, zoom state, and parity motion loops.
- flutter: closed 2.0 visual parity gaps and gated CI on `vectors-2`.
- cli: moved `@oim-media/cli` into `oim-open` with English documentation, help output, and messages.
- viewer-android: opens files in the device's language (Spanish or English), on the blurred thumbnail, without the menu blur.

## 1.36.6

- scene: a figure whose fill is cut to its silhouette (gradient, pattern, generative) keeps its shadow and glow; the mask used to cut them too.

## 1.36.5

- scene: a paused Lottie (animations off, or paused before it loads) rests on its middle frame, like the editor and the static export; frame 0 is empty in most Lotties.

## 1.36.4

- scene: a figure's stroke is in layer pixels and scales with the figure (no `non-scaling-stroke`), so it keeps its share of the figure at any display size.

## 1.36.3

- core, scene: a stroked preset is drawn half its stroke width inside its box (`presetPath` `inset`), so the centred stroke is no longer cut at the edge.

## 1.36.2

- core: `upgrade()` fills a custom `svgPath` with its colour, as the editor draws it. It used to drop the colour, as the 1.x player did.

## 1.36.1

- **Changed rendering** (core, scene): a preset shape fills its box. The 5% inset is gone, and the shapes with a radius (`arch`, `pill`, `bubble`, `circle`/ellipse) are built in pixels from the real box, so their curves are no longer stretched. Every other preset keeps its drawing, normalised to span the box. New `presetPath(name, width, height)` in core is the only place a preset becomes a path; `frameSilhouette(style, box?)`, `geometryOutline(geometry, box?)` and `shapeMaskCss(shape, custom?, box?)` take the box size and return pixel-space outlines (a polygon is now a `d` path, no longer `points`). Custom `paths` geometry still stretches its own `viewBox`. The `frame-shapes` and `shape-shadows` goldens are regenerated. The editor, the static export and the Flutter SDK follow in their own changes.
- core: `upgrade()` draws a custom `svgPath` with no `svgViewBox` in the layer's own pixels, as the editor does, instead of a 24 x 24 view box.
- core: writers emit `oim: "2.0.0"` (`DOCUMENT_VERSION`, and so `upgrade()`). Readers still accept any `2.x.y`, including the `2.0.0-draft.1` that every signed vector carries; nothing is re-signed.
- core: the root `timestamp` the production signer writes is part of the 2.0 schema (optional string, outside the signature). `oim2.schema.json` is regenerated.
- core: `trimDash()` (the dash of a trim) and `unsupportedRequired()` (the `extensionsRequired` a reader cannot honour), shared by every renderer.
- scene: paints a layer's own `languages`, an animation `on: "press"`, `animation.stagger`, `geometry.trim` with the `trimStart` / `trimEnd` tracks, and a cutout mask inside a group.
- player: a file whose `extensionsRequired` lists an extension the player does not implement is not painted; `oim:error` fires with `code: "unsupported-extension"`.
- spec: CANONICAL_SPEC_2.md section 1.2 and Appendix D follow.

## 1.36.0

- core: `compileRaw`, `rawToDocument` and `canonizeStyle` (from `@oim-media/core/v2`) build a 2.0 document from raw pixel slots without the network. A pure port of the backend's `/v1/oim/compile`, checked against its output on 15 fixtures; `rawToDocument` keeps the author's pixels without the 4-decimal rounding of the old round trip. `/v1/oim/compile` stays for older clients.
- core: `compileRaw` reads an `undefined` value as absent (the backend only ever saw JSON), so a client can pass its objects without serializing them first.

## 1.35.2

- spec: the seven `vectors-2` files that still declared 1.x (animation-presets, color-grade, duotone, generative-fill, mask-cutout, text-decorations, texture) are signed 2.0 documents now.

## 1.35.1

- scene: a gradient, pattern or generative fill on a preset shape (cloud, star…) or an SVG icon paints again, cut to the figure. Since the player switched to scene (1.33) those fills were dropped and the shapes vanished.

## 1.35.0

- player: paints 2.0 files only. A 1.x file shows its thumbnail and fires `oim:error` with `code: "unsupported-version"`; upgrade it with `upgrade()` from `@oim-media/core` or re-export it. The separate `vendor/oim-upgrade-*.js` script is no longer built or fetched.
- player: `languages` and `auto-rotate-lang` read a 2.0 file's `languages` (they looked for 1.x slots and found none).

## 1.34.5

- player: the thumbnail stays until the scene has painted, so gallery cards no longer flash black while scrolling.
- scene: parallax loops and moving pattern backgrounds run again (their keyframes now live inside the player's shadow root).

## 1.34.4

- core: upgrading a 1.x file keeps its base picture as the bottom layer (`oim-base`), so a background that lived only in the PNG is no longer lost.
- scene: a text missing the current language shows the English, else the Spanish, else the first words, as 1.x did.

## 1.34.3

- core: `upgrade` reads a 1.x file's languages from its content when the file lists none (backend `/compile` output showed only Spanish).

## 1.34.2

- core: `upgrade` paints no canvas fill for a 1.x `backgroundType: "image"`; the base PNG shows again.

## 1.34.1

- scene: 2.0 `shape` layers with `paths` geometry are painted again (the figure SVG is built by the renderer).
- player: a host without its own height sizes a 2.0 document from its width, like 1.x.
- ci: cdn-next sends `Access-Control-Allow-Origin: *`, needed by the SRI vendor loads.

## 1.34.0

- format: 2.0 ids (layers, `ref` targets, document) and font `family` reject `<`, `>`, `"` and
  control characters.
- player: the CDN build pins `lottie_light`, `upgrade`, `generative` and `patterns` with SRI
  (+0.35 KB gzip).
- player: 2.0 documents are capped at 1000 layers in total and 150 per list, nesting at 32 levels.
- player: the retirement window comes from the key that verified the signature.
- scene: artistic text escapes every SVG attribute; embedded font data must be strict base64.
- ci: wrangler pinned in the player-next deploy.

## 1.33.0

- format: `OIM_Seal` is retired. Writers stop emitting it; readers ignore it. The image stays
  sealed by the metadata's `image_hash`.
- player: a file is read once, whole. Its PNG is painted while it arrives (a PNG runs nothing);
  layers mount only after the whole file is verified. No more Range requests or partial reads
  (-1.3 KB gzip).

## 1.32.5

- player: a file whose poster read already held it whole loads; the resume request got HTTP 416
  and the player gave up (small `.oim` files on oim.media showed no layers).
- player: a 2.0 file that shows its own picture (`oim:base`) keeps it; the canvas colour was
  painted over the base PNG and hid the photo.

## 1.32.4

- player: resuming a download sends If-Range with the first response's ETag, so a head served
  from the HTTP cache is never spliced with a newer file (HTTP 416 or a corrupt file before).

## 1.32.3

- player: a drawing painted by its fill layer (gradient, pattern, generative) or a shape's
  silhouette moves with its loop timeline or loop preset; it stood still (the cards rocket).

## 1.32.2

- core: an SVG layer's gradient stroke (`strokePaint: "gradient"`) upgrades to a gradient
  `strokes[0].paint`; new `svgGradientAttrs`, the SVG gradient geometry the editor and player share.
- player: a drawing's gradient stroke is painted on its paths; a looping shape carries its
  silhouette in every track piece, so it scrolls. Player budget raised to 56 KB gzip.

## 1.32.1

- core: an SVG icon whose exported markup bakes a gradient, pattern or generative fill
  (`<defs>`, `url()`) upgrades from its original `svgRawXml` instead of becoming a rectangle.
- player: a 2.0 drawing with a gradient fill paints it cut to its paths, as pattern and
  generative already did; it used to paint the gradient over the whole box.

## 1.32.0

- Additive: every new field is optional, and a document without them renders as before. No `min_player` or capability is set for the new values.
- `maskShape` accepts the twelve frame shapes (`FRAME_SHAPES`) besides the eleven 1.x shapes and `custom`. A mask whose outline cannot be drawn (unknown name, invalid path) falls back to its box, not to a circle, and the player warns once.
- A window mask (`maskMode: "window"`) paints its frame with the shape fill model: `fillType`, `fillColor`, `fillColorRole`, `fillGradient` and `fillImage`. The 1.x `maskBgColor` keeps working as a plain colour.
- A `filter` slot accepts `geoShape` (`rectangle` by default, `circle` or a frame shape). Its clip follows `borderRadius*`, clamped to half the short side.
- The player draws the duotone filter in sRGB (`color-interpolation-filters="sRGB"`), as the editor does. Duotone layers change pixels.
- The player no longer shifts window frames and filters vertically.
- Exception to the pixel guarantee: the player draws every mask silhouette from the shared catalogue (`maskOutlinePath`). Silhouettes it used to draw from its own table change, and `svgPath` cutouts with `Q`, `S`, `T` or `A` segments are fitted into their box instead of being drawn unscaled.
- New public functions in `@oim-media/core`: `normalizePathData`, `transformPathData` (the SVG path parser shared by player and editor), `maskOutlinePath`, `maskFrameFillCss`, `filterClipPath` and `clampRadius`.

## 1.31.0

- No format change. The 2.0 scene painter paints a layer's blur, shadow, glow and backdrop effects, through the same `effectsToStyle` as the legacy renderer. Grain, texture, colour-grade, filter and duotone are not painted by the scene yet.

## 1.30.2

- No format change. The player paints a 2.0 file's canvas colour and its filled drawings, and an SVG layer keeps the colours of its resolved markup.
- Centred and right-aligned text sits on its box: the 0.25em italic room no longer shifts it left (web, scene and Flutter; goldens regenerated).

## 1.30.1

- No format change. The CDN player fetches generative fills and pattern tiles from `vendor/` only when a document uses them (61.4 to 53.1 KB gzip).
- A part of the player that fails to load emits `oim:error` with `code: "chunk"` and its URL; the rest of the work is still drawn.

## 1.30.0

- New `OIM_Seal` chunk: the image hash signed on its own, written after the image and before the metadata, so a player can verify and paint the poster from a partial read. Readers that do not know it ignore it.
- Players read a URL up to the seal; `poster="only"` never downloads the metadata, and the rest of the file comes with `Range`.
- The core stream metadata reader no longer stops at IDAT (the metadata now follows the image).

## 1.29.1

- The 1.x to 2.0 upgrade retires the editor-only `textRole` field (no player read it). No format change.

## 1.29.0

- 2.0: `image.src` can reference a `resources` entry (`{ "ref": "res_x" }`), so a photo used by several layers travels once.

## 1.28.0

- The player paints a 2.0 file (layers, no slots) with the same pixels as its 1.x original, and resolves `resources` refs.
- New `poster="auto|only"` attribute: `only` shows the file's image without mounting the scene (gallery mode).
- `@oim-media/spec` ships `vectors-2/`, the conformance vectors as signed 2.0 files.

## 1.27.12

- Core (`upgrade`): an SVG layer draws its content, as 1.x did, not `svgRawXml` (the
  untouched original): colours and stroke widths edited in the content are kept.

## 1.27.11

- Core (`upgrade`): a CSS corner shorthand (`"10px 25px 50px 0px"`) keeps its four corners;
  a text whose fill 1.x left transparent stays hollow instead of painting black; only the canvas
  background tiles its raw SVG, so an SVG icon is drawn, not filled.
- Scene: the colour under a photo fill is painted beneath it, clipped to the shape, as 1.x did.

## 1.27.10

- Core: experimental `@oim-media/core/v2` entry with the draft of the 2.0 document and
  `upgrade(v1)`, which reads a 1.x document as 2.0 and reports any key it could not carry. The
  published format and the root exports do not change.
- Spec: `schema/oim2.schema.json`, generated from that draft, and `tools/upgrade-report.mjs`. The
  conformance gate also checks that every vector upgrades to valid 2.0 with nothing left behind.
- Scene: new `@oim-media/scene`, the renderer the player and the editor share. The player now
  paints from the 2.0 document that `upgrade` produces, not from the 1.x fields.
- Player: a zone is drawn as a group. Its background, corners and backdrop blur are kept; its
  layers keep their own position and its flex flow is no longer applied (a file that relied on
  that flow lays out differently).
- Flutter SDK: a hover `transitionDuration` is read in milliseconds, as the contract says. It
  was multiplied by 1000, so a 200 ms transition lasted 200 s.
- Flutter SDK: 1.x zones are painted (background, corners and backdrop blur); they were not drawn
  at all.
- Spec: two new vectors, `zone-group` and `mask-window` (39 in all).

## 1.27.9

- Rust crate: a signed decimal with many digits (for example `1.0000004999999999`) could be
  read one bit off and the file reported as tampered. `serde_json` now parses with
  `float_roundtrip`.
- Spec: `canonical-cases.json` is a known-answer case for the canonical form, checked by the
  TypeScript, Rust and Dart implementations. `BINARY_SPEC.md` 5.1 says plainly that the
  canonical form is OIM's own profile, not RFC 8785 (JCS).
- Spec: the conformance gate now also runs `tools/canonical-check.mjs`, which rebuilds the
  canonical form and verifies every vector's signature.
- Docs: one expansion of the name, Object Interactive Media; the vector count is 37.
- Contract (BINARY_SPEC 5.1 rule 3): a number in the metadata must be finite and within
  ±(2^53 − 1). Beyond that the implementations read different values (four different
  answers for `1e21`), so it has no canonical form: signers refuse it and the web player,
  the Flutter SDK and the Rust crate report the signature as invalid. No vector and no
  file made by the editor carries such a number.

## 1.27.8

- Release: the packages are published to the public registries, with no token: `@oim-media/*`
  on npm, `oim_flutter` on pub.dev and `oim-media` on crates.io. GitHub Packages is no longer
  updated.

- Flutter player: shadows, `effects` (drop-shadow, glow, blur), layer blur and filter blur scale
  with the canvas. They stayed at design pixels, so on a small player they were too large.
- Flutter player: a rectangle's stroke scales with the canvas and grows the box outward, as
  the web's CSS border does (the box keeps its vertical centre and its `textAlign` anchor). It
  used to stay at design pixels and sit inside the box.
- Spec tools: web goldens render with grey text anti-aliasing (`--disable-lcd-text`); LCD colour
  fringes depend on the screen and no other renderer draws them.
- Spec tools: web goldens render with `text-rendering: geometricPrecision`. Headless Linux
  Chrome rounded each glyph advance to whole px, so a line could fit where the exact width
  (editor, Flutter, Windows) wraps. All goldens regenerated; `artistic-text` now passes in
  Flutter without an exception.
- Flutter player: embedded fonts that share a name (one family, several weights, like
  `@font-face` rules) all load; only the first did, so bold text drew with the regular subset
  and lost glyphs. A moving pattern no longer throws when its palette changes.
- Flutter player: `allowDynamicColors: false` ignores the work's palettes and keeps the literal
  colours, like `allow-dynamic-colors="false"` on the web element.
- Flutter player: on phones and with reduced motion a language change fades the layers that
  change (120 ms), as the web does; the whole-canvas blur stays for desktop. Reduced motion used to
  swap with no transition.
- Flutter player: the `texture` effect is drawn (the eight presets, on layers and on the canvas),
  with noise that matches the browser's. It was ignored.
- Flutter player: layer effects (`blur`, and `drop-shadow` and `glow` on non-text layers) are
  drawn, following the silhouette as on the web. Only text shadows were drawn before.
- Flutter player: `artistic-text` layers are drawn (3D extrusion, curve, strokes and built-in
  gradients), as on the web. They were blank.
- Web player: artistic text is sized against the real canvas width. On a canvas wider than
  800 px it came out smaller than in the editor (107 px instead of 160 on a 1200 px canvas).
- Spec: `artistic-text-cases.json` holds the shared curve, line and extrusion cases.
- Flutter player: a text glow or drop shadow from `style.effects` is drawn, as on the web.
  It was missing, so a glowing title showed flat.
- Flutter player: line-height leading is split evenly above and below the text, as in CSS.
  A title with `lineHeight: 1` sat about 12 px too high.
- Tools: `OIM_VECTORS=<folder>` makes `render-web-goldens.mjs` and the Flutter parity test
  render any folder of works, to compare real files between web and Flutter.

## 1.27.7 — 2026-11-07

- Flutter player: text is laid out by the player, like the web, instead of following the
  editor's precalculated lines (`textRuns`). A short label such as «EST. 94» no longer breaks
  in two and spills out of its badge.
- Flutter viewer: the interface follows the system language (Spanish or English), like the
  Tauri viewer. It was Spanish only.
- Tauri viewer (Windows): the mouse pointer no longer freezes after entering full screen
  with the toolbar button.
  No format change.

## 1.27.6 — 2026-11-07

- Web player: a photo frame drawn with its own `svgPath` no longer shows a box in its
  fill colour around the photo.
- Flutter player, closer to the web:
  - `opacity` is read as 0..100, as the contract says;
  - the retired `blendMode` and the non-contract `borderColor`/`borderWidth` are not drawn;
  - media filters apply only to image layers and to an image fill's picture;
  - custom paths use their `svgViewBox`; `container` layers are painted;
  - text without a colour is black, not white;
  - text sits where the web puts it (vertical centring, slot `align`, the 0.25em padding).
- Visual parity gate: every vector has a web golden; CI compares the Flutter player
  pixel by pixel. Two new vectors: `background-pattern-order`, `shape-shadows`.
  No format change.

## 1.27.5 — 2026-11-07

- Flutter player, closer to the web:
  - embedded WOFF2 fonts are read (works made before 1.27.0);
  - the canvas background stays behind the layers when it is listed last;
  - background patterns use the tile the file carries;
  - shapes draw their outline (`strokeColor`/`strokeWidth`) and a shadow that
    follows the shape, under a picture fill;
  - SVG layers are drawn;
  - a unitless `letterSpacing` is ignored, as browsers do;
  - the viewport blurs when the language changes;
  - text no longer inherits the host app's style.
- Flutter player: parallax speed in canvas pixels, no seam between tiles,
  centred text alignment. No format change.

## 1.27.4 — 2026-11-07

- Viewers: changing a filter right after clearing the search no longer shows
  the previous results.
- Flutter player: shapes filled with a picture and image layers whose content
  is a language map now show their image (they were grey or empty).
- Flutter viewer: the gallery shows thumbnails and plays a work only on hover.
  No format change.

## 1.27.3 — 2026-11-07

- Viewers (desktop and Flutter): the library is read from
  `library.oim.media/v1/showcase`, paginated with «Load more», and search and
  category run on the server over the whole library. The viewers no longer
  ship a database URL or key. No format change.

## 1.27.2 — 2026-11-06

- Player: an image layer moved by keyframes is no longer clipped by its own
  box. A jumping layer vanished and a travelling one only showed near its
  home position. No format change.

## 1.27.1 — 2026-11-06

- Contract 1.27.1: a `"woff"` entry may carry `STAT`. Static fonts carry it
  and HarfBuzz keeps it when instancing, so 1.27.0 rejected valid exports;
  the variation tables are `fvar`, `gvar`, `avar`, `HVAR` and `MVAR`. No
  format change.
- Release: the GitHub release is created before the binary jobs upload.
- Flutter: embedded fonts. Each `"woff"` entry is unwrapped to an sfnt
  (zlib per table) and registered with `FontLoader` under its `name`; text
  uses the entry of its family and style closest to its weight. `"woff2"`
  entries (files before 1.27.0) are skipped, as the contract allows: the
  text paints in the family the platform has. Vector 34,
  `embedded-font-woff`, checks the `fonts` declaration.
- Contract 1.27.0: embedded fonts in WOFF. `fonts[].format` is `"woff"`
  (written from now on) or `"woff2"` (read forever). A `"woff"` entry is a
  static instance: no `fvar`, `gvar`, `avar`, `HVAR` or `MVAR` (`STAT` may
  stay: static fonts carry it, and HarfBuzz keeps it when instancing), so
  readers outside the browser paint the weight it declares. WOFF needs only
  zlib, which every language ships. `embeddedFontProblem(format, bytes)` in
  core checks the magic and the static rule; the web player loads both
  formats. No `min_player`: an older player skips a `"woff"` entry and paints
  the family it has.
- Flutter: masks, frame shapes and languages. A `mask` layer in `window` mode
  paints its frame with the silhouette as a hole (canvas or `container`
  coverage, outline with `maskStrokeWidth`); in `cutout` mode it clips the
  layers below it, with `maskFeather` blurring the edge; `cuts` place several
  silhouettes. Geo layers paint their `geoShape`. Layers with `languages` show
  only in those languages, and `oimLanguages(metadata)` lists the languages of
  a file, as the web player's `languages`.
- Flutter: text marks, precalculated lines and text animations. `{name}…{/name}`
  marks paint with `style.marks` (colour, bold, italic, underline; a highlight
  as a plain background); `style.textRuns` places each line where the exporter
  measured it; `typewriter`, `wave-chars`, the six entrances and both glitches
  animate as on the web, and stop with `disableAnimations`. Pinned by
  `packages/spec/marks-cases.json` and the new `text-effect-cases.json`, which
  the web also passes. Embedded `.woff2` fonts are not loaded yet.
- Flutter: gradient, pattern and grain fills. `fillGradient` (CSS linear and
  radial) fills shapes and text; pattern fills, pattern layers and the canvas
  background pattern are tiled and moved as on the web, with their colour
  roles; per-layer grain is the browser's `feTurbulence` noise (seed 7) cut to
  the layer and blended with it. The tile layout is pinned by
  `packages/spec/pattern-cases.json`, which the web core also passes.
- Flutter: interactive layers respond. `states.hover` scales, rotates and fades
  the layer and runs its actions until the pointer leaves; `states.active`
  actions (`show`, `hide`, `toggle`, `setText`, `play`) run on tap; the legacy
  `interaction.toggle_elements` works too. Layers with `isVisible: false` start
  hidden and appear with their `reveal` (fade, slides, scale). `play` runs a
  `trigger: "action"` animation once. The rule is pinned by
  `packages/spec/action-cases.json`, which the web player also passes.
- Flutter: layers with `style.animation` now move. Structured keyframes, the
  `pulse`, `float`, `bounce` and `spin` loops and the `grow`, `shrink` and
  `lift` hover effects play as on the web; `trigger: "action"` rests on its
  first keyframe until actions arrive. `glow` is not played yet.
- Core: `sampleKeyframes` and `easeProgress` state what a keyframed layer looks
  like at a given time. The cases are in `packages/spec/keyframe-cases.json`,
  and the web and Flutter players both pass them.
- Player: the `palette` attribute and the file's default palette now apply when the
  file loads; before, the palette was resolved before the file was read and no
  `--oim-palette-*` value was written until the attribute changed.
- Native Dart/Flutter SDK (`sdks/flutter`): reads `.oim` files, verifies the
  ECDSA signature and the image seal offline, and renders with `OimPlayer`.
  Passes every conformance vector.
- Flutter viewer (`apps/viewer-flutter`) for Android, iOS and Windows.
- Tauri desktop viewer (`apps/viewer-desktop`) with a public library gallery.
- Flutter SDK: default language is English and text falls back like the web
  player (requested, `en`, `es`, first); it used to start with the file's first
  language and prefer `es`.
- The desktop viewer requests only the public library columns.
- CI: pull requests from forks never run on the self-hosted runner.
- Rust crate (`sdks/rust`): reads `.oim` files, verifies the signature and the
  image seal offline, and resolves layer text and re-edit permission. Passes
  every conformance vector. Installed from git.

## 1.26.1 — 2026-11-01

- The `reedit-english` conformance vector is signed by the production service,
  and the conformance gate no longer skips unsigned vectors. No format change.

## 1.26.0 — 2026-11-01

- The player's default language is English when `lang` is not set.

## 1.25.1 — 2026-11-01

- Typings list the `expired_key` security status; dead player options are
  marked deprecated.

## 1.25.0 — 2026-11-01

- Player events carry `detail.message`. Package READMEs.

## 1.24.0 — 2026-11-01

- The player renders its `placeholder` until the `.oim` paints.

## 1.23.2 — 2026-11-01

- Typings match the runtime; license headers on every file.

## 1.23.1 — 2026-11-01

- zod 4.6 and happy-dom 21.

## 1.23.0 — 2026-11-01

- Format keys and exported names in English (`reedit: "public" | "author_only"
  | "sealed"`). Files signed with the Spanish keys are still read, forever.

## 1.22.2 — 2026-11-01

- English `player-ovm`, reference `.oim` fixture.

## 1.22.1 — 2026-10-31

- Cleanup release.

## 1.22.0 — 2026-10-31

- First release from this repository.
