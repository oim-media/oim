/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Lets a reader say what it does not understand about a file.
 *
 * The format already degrades gracefully: `.passthrough()` lets unknown keys
 * through, so a `.oim` written by a new editor does not crash an old player.
 * But it degrades SILENTLY, and that silence is the problem.
 *
 * Measured at the time: the schema declared four capabilities
 * -`vector_parallax`, `infinite_parallax`, `path_morph`, `physics_2d`- and the
 * player implemented TWO. `path_morph` and `physics_2d` do not appear even once
 * in its code. A file that declared them would paint wrongly with nothing saying
 * so, and its author would have no way to tell "the player cannot do this" apart
 * from "I did it wrong".
 *
 * ## Why the file is not rejected
 *
 * Because the format degrades to PNG by design: a `.oim` that cannot be read in
 * full is still a valid image, and that is a safety net Rive and Lottie do not
 * have. Rejecting it would trade a partial loss for a total one.
 *
 * What is known gets painted, and what is not gets SAID. The friendly half of
 * compatibility already existed; this is the other half.
 *
 * ## Two different questions
 *
 * `min_player` is a coarse cut: the format changed in a way that an earlier
 * reader cannot reconstruct. `capabilities` is fine-grained: the format is the
 * same, but the document uses an effect this reader does not implement.
 *
 * A file can be fine on version and still ask for something that is missing.
 */

/**
 * The CONTRACT version, not that of any package.
 *
 * `@oim-media/core` can publish ten versions without the format changing, and
 * the format can change without the player being touched. Tying both numbers
 * together would make an internal fix look like a format break.
 */
export const CONTRACT_VERSION = "1.54.3";
// 1.54.0: a texture effect may carry the author's own picture (image: src, width, height); readers that ignore it paint the preset.
// 1.37.4: no format change; player-oim ships a separate testing build (`./testing`) for local end-to-end suites.
// 1.37.5: no format change; player fixes (2.0 poster base with layers off, 1px overlay overscan).
// 1.37.6: no format change; reverts the 1.37.5 overlay overscan, which moved layers off the base image.
// 1.38.0: setText actions take one text per language (value: { lang: text }).
// 1.38.1: no format change; only layers with interactions take the pointer.
// 1.38.2: no format change; Android draws every shadow and keeps a translucent blur, and the web viewport snaps to device pixels.
// 1.38.3: no format change; the viewers' update button opens the release page.
// 1.38.4: no format change; the Android reader applies media filter presets and hue rotation.
// 1.38.5: no format change; the Android reader honours group visibility and actions on groups.
// 1.38.6: no format change; core exports the animation frames and timing the player plays.
// 1.39.1: no format change; conic gradients with a centred "at" upgrade, blurred rich figures keep a soft edge.
// 1.39.2: no format change; off-canvas positions are kept on export, effect lengths scale with the display.
// 1.39.3: no format change; a negative 1.x position upgrades as a percentage, not a fraction.
// 1.39.4: no format change; the Flutter and Android SDKs read letterSpacing, radial gradients, blur and font weight as the web does.
// 1.39.5: no format change; the 2.0 upgrade keeps the canvas colour's palette role (backgroundColorRole).
// 1.39.6: no format change; the player keeps animations going across language and theme changes.
// 1.39.7: no format change; a language change no longer adds a still copy of a looping image.
// 1.39.8: no format change; a still scene shows a loop that fades in at its most visible frame.
// 1.40.0: optional style.pathNetwork, the editable points of a free path (path-network.ts); renderers keep drawing svgPath.
// 1.40.1: no format change; a filled free path's texture stays inside the path (layerTextureMask takes svgPath).
// 1.41.0: optional strokeCap, strokeJoin and strokeDash (2.0 Stroke.cap, join, dash) on a figure's stroke.
// 1.42.0: prism-bars generative background, per-path SVG gradients in v2 paths, and grain texture contrast/opacity fixes.
// 1.42.1: no format change; prism-bars transparent base (shows colors.background) and flip toggle.
// 1.42.2: no format change; restore original grain contrast and layer texture opacity for backwards compatibility.
// 1.42.3: no format change; the player adds each embedded font to the page once.
// 1.43.0: optional geometry.network on a 2.0 paths geometry (the 1.x style.pathNetwork); renderers ignore it.
// 1.46.0: a 2.x drawing path may carry its own dash ([dash, gap]); readers that ignore it draw it solid.
// 1.46.1: no format change; Android and Flutter draw a zero-length dash as SVG does.
// 1.47.0: 2.x animations take an optional repeat (once | forever); on: "loop" is read as load + forever.
// 1.47.1: no format change; scene plays press, play and hover by repeat, rotation loops keep turning forward, one scene build per frame.
// 1.48.0: a 1.x timeline takes trigger press or hover and repeat once or forever; they upgrade to the 2.0 on and repeat.
// 1.45.0: no format change; the player reads the file once, after the base image arrives.
// 1.39.0: no format change; scene skips canvas.fills backdrop when a 2.0 document carries an oim:base layer.
// 1.37.3: no format change; image fills keep their layer's corners on the web, and Android keeps a circle's stroke outside its box.
// 1.37.2: no format change; the Android SDK paints layer texture effects.
// 1.37.1: no format change; the scene starts keyframe loops built while the player was paused.
// 1.37.0: no format change; the Android SDK only shows .oim files (the showcase client moves to the viewer app) and is published to Maven Central.
// 1.36.10: no format change; readers fixes (Flutter v2 filters, canvas image fill) and viewer update notice.
// 1.36.9: no format change; an auto-width text is capped by the canvas, not by the player's 80 % default.
// 1.36.8: no format change; Android curved artistic text Canvas parity and OIM v1 removal in Android/player-oim.
// 1.36.7: no format change; 200px 3D artistic text extrusion and Android/Flutter 2.0 parity.
// 1.36.4: no format change; a figure's stroke scales with the figure.
// 1.36.5: no format change; a paused Lottie rests on its middle frame.
// 1.36.6: no format change; a figure masked to its silhouette keeps its shadow.
// 1.36.3: no format change; a stroked preset is drawn half its stroke inside its box.
// 1.36.2: no format change; core gains compileRaw and rawToDocument, the client-side port of /compile.
// 1.35.2: no format change; every vectors-2 file is a signed 2.0 document.
// 1.35.1: no format change; the player paints 2.0 only (a 1.x file reports unsupported-version) and reads 2.0 languages.
// 1.34.0: 2.0 ids, refs and font families reject < > " and control characters; the CDN player pins its on-demand scripts with SRI and caps 2.0 layers at 1000 total, 150 per list.
// 1.34.1: the player paints 2.0 shapes drawn with paths, and a 2.0 player with no height of its own fills its width.
// 1.34.2: upgrading a 1.x file whose background is its base picture no longer paints the fallback colour over it.
// 1.34.3: upgrading a 1.x file with no languages list reads its languages from the content.
// 1.34.4: upgrading a 1.x file keeps its base picture as the bottom layer, and a text missing the current language falls back as 1.x did.
// 1.34.5: no format change; the player shows the thumbnail until the scene paints, and loops and moving patterns run inside its shadow root.
// 1.33.0: OIM_Seal retired: writers stop emitting it and readers ignore it; the player reads a file once, whole, and paints its PNG while it arrives.
// 1.32.5: no format change; a 2.0 file that shows its own picture keeps it under the canvas colour, and a file the poster read held whole loads (no HTTP 416).
// 1.32.4: the player sends If-Range when it resumes a download, so a cached old head is never spliced with a new file; no format change.
// 1.32.3: a drawing painted by its fill layer (or a shape silhouette) moves with its loop animation; no format change.
// 1.32.2: an SVG layer's gradient stroke (strokePaint: gradient) upgrades to strokes[0].paint and the player paints it; a looping shape scrolls its silhouette; no format change.
// 1.32.1: an SVG icon with a gradient, pattern or generative fill keeps its paths (upgrade falls back to svgRawXml) and the player cuts that fill to them; no format change.
// 1.32.0: additive, no existing file changes: a mask takes any frame shape and a window frame takes the fill* paints; a filter takes a shape (geoShape) and a rounded clip; the player draws duotone in sRGB and no longer offsets window frames and filters vertically; mask silhouettes come from the shared catalogue (one changed-pixel exception, see CHANGELOG).
// 1.31.0: no format change; the 2.0 scene painter paints blur, shadow, glow and backdrop effects.
// 1.30.2: no format change; 2.0 canvas colour, drawings and icon paint, and text centred on its box despite the italic room.
// 1.30.1: no format change; the CDN player loads generative fills and pattern tiles on demand.
// 1.30.0: OIM_Seal, a signed poster seal after the image, before the metadata; readers that do not know it ignore it.
// 1.29.1: the 1.x to 2.0 upgrade retires the editor-only textRole field; no format change.
// 1.29.0: a 2.0 image src can be { ref } to a resources entry of kind image.
// 1.29.0: the player reads 2.0 files and has a poster attribute; 2.0 conformance vectors ship in @oim-media/spec.
// 1.29.0: an SVG layer upgrades from its content, not svgRawXml; no format change.
// 1.27.11: fixes to the 2.0 upgrade (corner shorthand, hollow text, SVG icons, colour under a photo); no format change.
// 1.27.10: no format change; the player paints from 2.0 and a zone is a group without its flow.
// 1.27.9: numbers beyond +/-(2^53 - 1) have no canonical form; the Rust crate parses decimals exactly.
// 1.27.8: Flutter stroke and effects scale with the canvas; packages on npm, pub.dev and crates.io.
// 1.27.7: Flutter ignores textRuns and lays text out like the web; the Flutter viewer follows the system language; no format change.
// 1.27.6: a custom svgPath frame masks its fill-colour layer (web player); Flutter fixes (opacity 0..100, retired blendMode, media-filter scope, svgViewBox, container fills, default text colour); no format change.
// 1.27.5: Flutter player parity with the web (WOFF2, background order, stored pattern tiles, strokes, svg layers, letterSpacing, language blur); no format change.
// 1.27.4: viewer fixes (library filters, Flutter picture fills and image content); no format change.
// 1.27.3: the viewers read the library through library.oim.media/v1/showcase; no format change.
// 1.27.2: an image moved by keyframes is not clipped by its own box; no format change.
// 1.27.1: a "woff" entry may carry STAT (static fonts do); no format change.
// 1.27.0: embedded fonts in WOFF. `fonts[].format` is "woff" (written) or
// "woff2" (read forever); a "woff" entry is a static instance (no fvar, gvar,
// avar, HVAR or MVAR; STAT may stay), so every reader paints its declared weight. WOFF
// only needs zlib, which every language ships. No min_player: an older player
// skips the entry and paints the family it has.
// 1.26.1: the reedit-english vector is signed; no format change.
// 1.26.0: player default language is English when lang is not set; no format change.
// 1.25.1: typings list expired_key; dead options marked deprecated; no format change.
// 1.25.0: player events carry detail.message (mensaje deprecated); package READMEs; no format change.
// 1.24.0: player renders the placeholder image until the .oim paints; no format change.
// 1.23.2: typings match runtime, license headers, tooling warnings; no format change.
// 1.23.1: zod 4.6 regenerates the JSON Schema. `signed_at` and `timestamp` now
// require seconds (the only writer, the backend, always emits them); fixed-length
// tuples gain `maxItems`. No field added or removed.
// 1.23.0: format keys in English. `reedit` replaces `reedicion` (values `public`,
// `author_only`, `sealed`); `reedicion` is read forever as a legacy alias and never written.
// Exported names in English with deprecated aliases until 2.0.0. The `data-oim-*`
// attributes are doubled in the player (Task 4), not a format change.
// 1.22.2: patch. The format is unchanged; the schema version follows the release tag.
// 1.22.1: patch. The format is unchanged; the schema version follows the release tag.
// 1.22.0: per-layer reveal transition (`reveal`), `animation.trigger` and the `play` action.
// Additive, no capability: a reader without them fades and autoplays, as before.
// 1.21.0: colour roles for patterns, backgrounds and shadows (`backgroundPatternColorRole`,
// `backgroundPatternBgColorRole`, `fillPatternColorRole`, `fillPatternBgColorRole`,
// `shadowColorRole`, ...). A reader without them paints the fixed colours, as before.
// 1.20.0: named palettes (`palettes`, `defaultPalette`) and four text roles
// (`text-primary`, `text-secondary`, `text-muted`, `text-on-accent`). A reader
// without them paints the fixed colour of each layer, as before.
// 1.19.0: twelve more frame shapes, a custom SVG outline for a photo frame (`svgPath`)
// and mirroring the photo inside a frame (`fillImageFlipX`/`Y`). Declared by the
// `frame_shapes` capability: a reader without it paints the frame as a rectangle
// with the whole photo.
// 1.18.0: filters on image layers and image fills (`filterPreset`, `filterBlur`, ...).
// Declared by the `media_filters` capability: a reader without it paints the picture unfiltered.
// 1.17.0: a shape filled with a picture (`fillType: "image"`, `fillImage`,
// `fillImageCrop`). Declared by the `image_fill` capability: a reader without it
// paints `fillColor`.
// 1.16.0: `alt`/`decorative` per layer and `description` per document, for
// screen readers. Additive: a reader that does not know them stays silent.
// 1.15.0: `imageCrop` per image layer (crop.ts). Additive: a reader that does
// not know it shows the whole image with its objectFit.
// 1.14.0: `flipX`/`flipY` per layer (flip.ts). Additive: a reader that does
// not know them shows the layer unflipped, the style schema lets them pass.
// 1.13.0: three entrance text effects, `reveal-mask`, `scale-in` and
// `rise-words` (text-effects.ts). Additive and without a capability, like the
// grain in 1.10.0: a reader that does not know them shows the text still,
// which is an acceptable fallback.
// 1.11.0: text marks. A text layer's `content` may carry `{name}...{/name}`
// tags, with literal braces doubled (`{{`, `}}`), and `style.marks` defines
// each mark's closed style (colour or role, bold, italic, underline,
// highlight). Declared by the `text_marks` capability. The syntax has ONE
// interpretation, text-marks.ts; the backend's twin shares its test cases.
// 1.10.0: a layer's grain gains `grainSize` (1-100) and `grainBlend`
// (overlay | soft-light | multiply); `grain` and `grainIntensity` already
// existed. Additive and without a capability on purpose: a reader that does
// not know the grain paints the layer without it, which is an acceptable
// fallback, and requiring 1.10.0 would lock out readers that show everything
// else perfectly.
// 1.9.0: a .oim no longer carries raw CSS. `custom_loop_css`,
// `custom_keyframes` and `custom_hover_css` are marked retired and the player
// does not apply them: they ended up in a stylesheet where `@import`,
// `image-set()` or a `}` that escaped the rule requested resources from third
// parties or rewrote the player. The editor never wrote them. `cssAnimation` is
// limited to the one form the editor writes.
// 1.8.0: the style keys declared in 1.6 stop being free text. The sixteen
// colors share `cssColor` -the portable twin of `isSafeCssColor`, it accepts
// `var()` and `none`-; roles, pattern, direction and text animation become an
// `enum` with the editor's vocabulary; and the three `z.any()` -`cuts`,
// `fillGenerative`, `fillGradient`- now have a shape. `fillGradient` no longer
// accepts a second image: with it, a file could request resources from a third party.
// 1.7.0: `allowed_domains` is retired (marked, not deleted). The .oim is a
// sandbox: opening it connects to no one, and the player stops checking where
// it is opened. The `domain_blocked` verdict disappears.
// 1.6.0: `path_morph` and `physics_2d` are removed from the contract's
// `capabilities`, since no reader or player ever implemented them; it is
// limited to the implemented ones (`vector_parallax` and `infinite_parallax`).
// 1.5.0: the SEVEN `style` aliases are removed -`size`, `font`, `color`,
// `bold`, `italic`, `underline`, `fontSizeOverrides`-. There was no deprecation
// phase: the published .oim files are test files, so there was no compatibility
// to protect. The compiler now emits only the canonical keys (`canonizar_estilo`),
// and `fillColor` inherits the pattern that `color` had -which turned out to be
// better specified than it. `style` goes from 46 to 39.
// 1.4.0: the root declares `reedicion` -- who may re-edit the work -- and
// `name`. Both were in every published file and in no version of the
// contract, so a reader built from the contract alone could not know they
// exist; `reedicion` decides a permission, which is the worst kind of field to
// leave undeclared. The same release MARKS `terms_accepted` and
// `redirect_membership_verified` as deprecated: they were left behind by
// `allow_external_urls` in 1.1.0 and their only readers cannot fire for a
// conforming file. Nothing is removed and no min_player rises: an old file
// stays valid and a reader that ignores all four behaves as before.
// 1.3.0: the root may carry `fonts`, the font files a work uses, subset and
// base64 woff2. It raises no min_player: a reader that ignores it still paints
// the family by asking Google, as it always did.
// 1.2.0: `content` may carry the principal under "*". A key of its own is
// final for that language, even when empty. The schema does not change
// (content is already a string record); the meaning of "*" does, and that is
// what a reader in another language needs to know.
// 1.1.0: `allow_external_urls` is removed. The player no longer loads external
// URLs -- a .oim gets shared, and a request to a third party on opening it would
// reveal the IP and browser of whoever views it. No file used it (0 of 20
// measured) and the editor never wrote it. The schemas are `.passthrough()`, so
// an old file that still carries it REMAINS valid: the field is ignored.

/**
 * The first version of the format. Whatever requires nothing more requires this.
 *
 * Kept separate from `CONTRACT_VERSION` because they are two different things:
 * that one rises when the format changes, this one never moves.
 */
export const BASE_CONTRACT_VERSION = "1.0.0";

/**
 * What the player implements TODAY, measured and not assumed.
 *
 * `path_morph` and `physics_2d` are in the schema's enum but not in the code:
 * zero occurrences. They are left out on purpose -declaring what is not done is
 * exactly the silence this is meant to break.
 */
export const PLAYER_CAPABILITIES = ["vector_parallax", "infinite_parallax", "text_marks", "image_fill", "media_filters", "frame_shapes"] as const;

export interface Reader {
  /** The contract version this reader implements. */
  version: string;
  capabilities: readonly string[];
}

export interface MissingSupport {
  /** What the file requires, exactly as it came. `null` if it requires nothing. */
  requiredVersion: string | null;
  /** The file asks for a format version later than the reader's. */
  versionTooOld: boolean;
  /** Capabilities the document declares and the reader does not implement. */
  missingCapabilities: string[];
  /** Required capabilities the document demands and the reader does not implement. */
  missingRequiredCapabilities: string[];
  /** Is a required capability missing, or is the version too old to render faithfully? */
  cannotRender: boolean;
  /** Is there anything to report? */
  hasNotice: boolean;
  /** @deprecated use hasNotice; removed in 2.0.0 */
  hayAlgoQueDecir: boolean;
}

/** `1.2.10` -> [1, 2, 10]. Anything that is not that shape gives `null`. */
function parseVersion(version: unknown): [number, number, number] | null {
  if (typeof version !== "string") return null;
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/**
 * Is `a` later than `b`? If either cannot be read, NO.
 *
 * An unreadable version must not become a warning: a file can carry anything
 * there, and shouting about a mistyped field would teach people to ignore the
 * warning exactly when it matters.
 */
function isNewer(a: unknown, b: unknown): boolean {
  const pa = parseVersion(a), pb = parseVersion(b);
  if (!pa || !pb) return false;
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return true;
    if (pa[i] < pb[i]) return false;
  }
  return false;
}

/**
 * What this reader cannot honor in this file.
 *
 * A file without `min_player` requires nothing: that covers every published file
 * so far, and treating them as suspect would turn the warning into background noise.
 */
export function whatTheReaderCannotDo(metadata: any, reader: Reader): MissingSupport {
  const required = metadata && typeof metadata.min_player === "string" ? metadata.min_player : null;

  const declared: unknown[] = Array.isArray(metadata?.capabilities) ? metadata.capabilities : [];
  const missingCapabilities = declared
    .filter((c): c is string => typeof c === "string" && c !== "")
    .filter((c) => !reader.capabilities.includes(c))
    .filter((c, i, all) => all.indexOf(c) === i)
    .sort();

  const requeridas: unknown[] = Array.isArray(metadata?.capabilities_required)
    ? metadata.capabilities_required
    : [];
  const missingRequiredCapabilities = requeridas
    .filter((c): c is string => typeof c === "string" && c !== "")
    .filter((c) => !reader.capabilities.includes(c))
    .filter((c, i, all) => all.indexOf(c) === i)
    .sort();

  const versionTooOld = isNewer(required, reader.version);
  const cannotRender = versionTooOld || missingRequiredCapabilities.length > 0;
  const hasNotice = versionTooOld || missingCapabilities.length > 0 || missingRequiredCapabilities.length > 0;

  return {
    requiredVersion: required,
    versionTooOld,
    missingCapabilities,
    missingRequiredCapabilities,
    cannotRender,
    hasNotice,
    hayAlgoQueDecir: hasNotice,
  };
}

/** A readable line for the console of whoever embeds the player. */
export function describeMissing(missing: MissingSupport): string {
  const reasons: string[] = [];
  if (missing.versionTooOld) {
    reasons.push(`the file requires format version ${missing.requiredVersion}`);
  }
  if (missing.missingRequiredCapabilities && missing.missingRequiredCapabilities.length > 0) {
    reasons.push(`requires ${missing.missingRequiredCapabilities.join(", ")}`);
  }
  if (missing.missingCapabilities && missing.missingCapabilities.length > 0) {
    reasons.push(`uses ${missing.missingCapabilities.join(", ")}`);
  }

  if (reasons.length === 0) return "";
  const prefix = missing.missingRequiredCapabilities && missing.missingRequiredCapabilities.length > 0
    ? "It cannot be fully rendered"
    : "Rendered what was possible";
  return `${prefix}: ${reasons.join(" and ")}.`;
}

/**
 * The contract version from which each capability exists.
 *
 * **It is empty today on purpose, and that is correct:** the four capabilities
 * the schema declares -`vector_parallax`, `infinite_parallax`, `path_morph`,
 * `physics_2d`- date from 1.0.0. Anything not listed here is at the base version.
 *
 * It exists empty because the alternative is a trap: writing into `min_player`
 * the version the editor was compiled with. That works today and breaks the day
 * the contract reaches 1.1.0, because a document that uses nothing new would
 * start requiring 1.1.0 and lock out readers perfectly capable of painting it.
 * The failure would also be invisible from the editor: the file looks right to
 * whoever wrote it.
 *
 * `min_player` is not "what it was made with", it is "what is needed to read it".
 */
export const VERSION_BY_CAPABILITY: Readonly<Record<string, string>> = { image_fill: "1.17.0", media_filters: "1.18.0", frame_shapes: "1.19.0" };

/** The greater of two readable versions; if either is not readable, the first. */
function higherVersion(a: string, b: string): string {
  return isNewer(b, a) ? b : a;
}

/**
 * The minimum contract version needed to read this document.
 *
 * The map comes in as a parameter so the mechanism can be tested without
 * inventing a future capability in production code.
 */
export function minVersionFor(
  metadata: any,
  versionMap: Readonly<Record<string, string>> = VERSION_BY_CAPABILITY,
): string {
  const declared: unknown[] = Array.isArray(metadata?.capabilities) ? metadata.capabilities : [];
  let minimum = BASE_CONTRACT_VERSION;
  for (const c of declared) {
    if (typeof c !== "string") continue;
    const from = versionMap[c];
    if (typeof from === "string") minimum = higherVersion(minimum, from);
  }
  return minimum;
}
