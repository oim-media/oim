# `@oim-media/remark-oim`

Zero-dependency Markdown plugins (**remark / MDX** and **markdown-it / VitePress**) that automatically render `.oim.png` and `.oim` images as interactive `<oim-player>` elements — with a progressive `<img>` fallback for environments without JavaScript.

Write normal Markdown:

```markdown
![Architecture diagram](./architecture.oim.png)

![Localized banner](./banner.oim.png "lang=es palette=dark width=720")
```

And get `<oim-player>` automatically while regular `.png`, `.jpg`, and `.svg` images remain untouched.

## Load the player once

Include `@oim-media/player-oim` in your site head (or bundle it):

```html
<script type="module" src="https://cdn.oim.media/player/v1/oim-player.js"></script>
```

## VitePress (`markdown-it`)

```ts
// .vitepress/config.ts
import { defineConfig } from "vitepress";
import { markdownItOim } from "@oim-media/remark-oim";

export default defineConfig({
  head: [
    ["script", { type: "module", src: "https://cdn.oim.media/player/v1/oim-player.js" }],
  ],
  markdown: {
    config(md) {
      md.use(markdownItOim, { allowDynamicColors: true });
    },
  },
});
```

## Docusaurus / Astro / Starlight / MDX (`remark`)

```js
// astro.config.mjs (or docusaurus.config.js)
import remarkOim from "@oim-media/remark-oim";

export default {
  markdown: {
    remarkPlugins: [[remarkOim, { allowDynamicColors: true }]],
  },
};
```

### MDX (`.mdx`, Next.js, Docusaurus)

MDX needs **1.0.1 or later**. Version 1.0.0 emitted raw HTML, which MDX rejects, so the whole build failed with `Cannot handle unknown node "raw"`. Since 1.0.1 the plugin emits an element node that `remark-rehype` turns into `<oim-player>`, so MDX and plain Markdown work alike and you do not need `rehype-raw`.

```js
// next.config.mjs
import createMDX from "@next/mdx";

// The plugin goes by name: Turbopack cannot receive an imported function.
const withMDX = createMDX({ options: { remarkPlugins: ["@oim-media/remark-oim"] } });
export default withMDX({ pageExtensions: ["js", "jsx", "md", "mdx", "ts", "tsx"] });
```

With the App Router, Next.js also needs an `mdx-components.tsx` at the project root (see the [Next.js MDX guide](https://nextjs.org/docs/app/guides/mdx)). `@next/mdx` compiles only `.mdx` files unless you pass `extension: /\.(md|mdx)$/`.

The player script must be on the page (`@oim-media/player-oim` or `cdn.oim.media`); without it readers see the `<img>` fallback.

## Inline directives (Markdown image title)

| Directive | Example | Effect |
| --- | --- | --- |
| `lang=<code>` | `lang=es` | Sets `lang="es"` on `<oim-player>` |
| `palette=<name>` | `palette=dark` | Sets `palette="dark"` |
| `width=<dim>` | `width=720` or `width=80%` | Sets inline width style |
| `height=<dim>` | `height=420` | Sets inline height style |
| `class=<name>` | `class=hero-card` | Adds CSS class |
| `disable-animations` | `disable-animations` | Sets `disable-animations="true"` |
| `allow-dynamic-colors` | `allow-dynamic-colors` | Sets `allow-dynamic-colors="true"` |

## License

Apache-2.0 — Copyright (c) 2026 Xue Studios LLC.
