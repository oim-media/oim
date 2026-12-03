# Security

Report vulnerabilities privately to **devs@oim.media**, not in public issues.
Include the affected package and version, and a `.oim` file that reproduces it when you can.
We aim to acknowledge within 3 working days.

## Security model & defenses

Untrusted rich media files on the web are an execution and exfiltration surface: even a seemingly plain `<svg>` can execute JavaScript (`<script>`, inline `on*` handlers, `<foreignObject>`, `javascript:` URIs) or trigger silent third-party tracking requests (`fill="url(https://...)"`, `@import`, `image-set()`, or CSS escapes such as `\75rl(...)`).

OIM enforces defense-in-depth across packaging, serialization, verification, and rendering:

- **Fail-closed double sanitization:** Signed uploads are sanitized by the backend before signing, and every web reader sanitizes again before inserting anything into the DOM (`packages/player-oim/src/render/sanitizeHtml.test.ts`, `svg-url-no-network.test.ts`), stripping active tags, event handlers, `<foreignObject>`, non-safe URI schemes, and external `url(...)` presentation attributes while preserving safe internal `#id` references.
- **Strict zero-network sandbox across all players:** Every OIM player (Web, Rust/Desktop, Android, and Flutter) runs sandboxed offline using embedded public keys (`keys.json`) and embedded WOFF2 fonts. Custom/raw CSS fields are retired (`no-raw-css.test.ts`), CSS values attempting external loads or escapes are dropped whole (`css-no-network.test.ts`), and players never phone home, load Google Fonts, or fetch remote keys during playback (`no-phone-home.test.ts`). The **only** network request any player ever makes is fetching the user's own `.oim` file when given as a URL.
- **Cryptographic verification before rendering:** Compliant readers verify the ECDSA P-256 signature (`keys.json`) and the `sha256-idat` pixel seal offline before painting any interactive layer (`packages/spec/CANONICAL_SPEC_2.md`). Tampered files (`invalid_signature`, `image_mismatch`) are refused outright and never cached; unsigned files render only the plain base PNG.
- **Structural anti-DoS bounds & metadata stripping:** Schema and runtime limits enforce strict caps on slots, layers, nesting depth, and paths, while packaging strips original PNG text chunks and JPEG EXIF/GPS metadata.
- **Shared tampered & boundary conformance fixtures:** Static conformance fixtures in `packages/spec/vectors-tampered/` (`manifest.json`, 5 tampered refusal cases including post-`IEND` `IDAT` smuggling, and an unknown-ancillary-chunk boundary case) are verified across TypeScript (Web Player & CLI), Rust, Android, and Flutter to guarantee identical verdicts across every reader.

See `packages/spec/CANONICAL_SPEC_2.md` and [oim.media/docs/guide/security](https://oim.media/docs/guide/security) for the full threat and guarantee specification.
