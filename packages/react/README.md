# `@oim-media/react`

SSR-safe React component (`<OimPlayer />`) for rendering signed `.oim.png` and `.oim` interactive images in **Next.js (App Router & Pages Router)**, **React 18/19**, and **Remix**.

## Install

```bash
pnpm add @oim-media/react @oim-media/player-oim
```

> If you already load `<oim-player>` via `<script type="module" src="https://cdn.oim.media/player/v1/oim-player.js"></script>`, you can install only `@oim-media/react` and pass `autoRegister={false}`.

## Usage

```tsx
import { OimPlayer } from "@oim-media/react";

export function SolarDiagram({ lang, dark }: { lang: string; dark: boolean }) {
  return (
    <OimPlayer
      src="/diagrams/solar-system.oim.png"
      alt="Orbital architecture of the Solar System"
      lang={lang}
      palette={dark ? "dark" : "light"}
      mode="full"
      onLoaded={(detail) => console.log("Verified:", detail.securityStatus)}
      onLangChange={(nextLang) => console.log("Language:", nextLang)}
    />
  );
}
```

### Passing a `File` or `Blob` (no network fetch)

```tsx
<OimPlayer src={uploadedFile} mode="full" />
```

### Imperative control via `ref`

```tsx
import { useRef } from "react";
import { OimPlayer, type OimPlayerInstance } from "@oim-media/react";

const ref = useRef<OimPlayerInstance | null>(null);
// ref.current?.play();
// ref.current?.pause();
// ref.current?.setLang("en");
// ref.current?.getSecurityStatus();
```

## SSR behavior

During server rendering (`renderToString` / Next.js SSR), `<OimPlayer />` never touches `window` or `customElements` and emits an inner `<img src="..." alt="..." />` fallback inside `<oim-player>` for instant paint, SEO, and zero layout shift. On the client, `@oim-media/player-oim` is lazily registered once and upgrades the element in place.

## License

Apache-2.0 — Copyright (c) 2026 Xue Studios LLC.
