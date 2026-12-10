/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from "vitest";
import {
  remarkOim,
  markdownItOim,
  isOimUrl,
  parseOimTitleOptions,
  renderOimHtml,
  type MdastNode,
  type MarkdownItLike,
  type MarkdownItToken,
} from "./index.js";

describe("isOimUrl", () => {
  it("matches .oim.png and .oim ignoring query strings, hash fragments, and case", () => {
    expect(isOimUrl("./diagram.oim.png")).toBe(true);
    expect(isOimUrl("https://embed.oim.media/abc123.oim.png?v=2#hero")).toBe(true);
    expect(isOimUrl("/assets/Card.OIM.PNG")).toBe(true);
    expect(isOimUrl("/assets/card.oim")).toBe(true);
  });

  it("ignores regular raster and vector image extensions", () => {
    expect(isOimUrl("./photo.png")).toBe(false);
    expect(isOimUrl("./photo.jpg")).toBe(false);
    expect(isOimUrl("./logo.svg")).toBe(false);
    expect(isOimUrl("")).toBe(false);
  });
});

describe("parseOimTitleOptions", () => {
  it("parses inline directives while keeping leftover plain title", () => {
    expect(
      parseOimTitleOptions("lang=es palette=dark width=720 disable-animations allow-dynamic-colors"),
    ).toEqual({
      lang: "es",
      palette: "dark",
      width: "720",
      disableAnimations: true,
      allowDynamicColors: true,
    });
  });

  it("preserves plain titles without directives and rejects unsafe directive values", () => {
    expect(parseOimTitleOptions("System architecture overview")).toEqual({
      plainTitle: "System architecture overview",
    });
    expect(parseOimTitleOptions('lang="><script>')).toEqual({
      plainTitle: 'lang="><script>',
    });
  });
});

describe("renderOimHtml", () => {
  it("renders <oim-player> with progressive <img> fallback and escapes attributes safely", () => {
    const html = renderOimHtml({
      src: 'https://embed.oim.media/demo.oim.png?a=1&b="x"',
      alt: 'Architecture <v2> "live"',
      title: "lang=es palette=dark width=640",
      options: { allowDynamicColors: true, className: "doc-diagram" },
    });

    expect(html).toContain("<oim-player ");
    expect(html).toContain('src="https://embed.oim.media/demo.oim.png?a=1&amp;b=&quot;x&quot;"');
    expect(html).toContain('alt="Architecture &lt;v2&gt; &quot;live&quot;"');
    expect(html).toContain('lang="es"');
    expect(html).toContain('palette="dark"');
    expect(html).toContain("allow-dynamic-colors");
    expect(html).toContain('class="doc-diagram"');
    expect(html).toContain("width:640px");
    expect(html).toContain("<img ");
    expect(html).toContain("</oim-player>");
  });

  it("omits fallback <img> when fallbackImg is false and applies baseUrl to relative paths", () => {
    const html = renderOimHtml({
      src: "./charts/sales.oim.png",
      alt: "Sales",
      options: { fallbackImg: false, baseUrl: "https://cdn.example.com/media/" },
    });

    expect(html).toContain('src="https://cdn.example.com/media/charts/sales.oim.png"');
    expect(html).not.toContain("<img ");
  });
});

describe("remarkOim", () => {
  it("unwraps standalone OIM images out of paragraphs and leaves regular images intact", () => {
    const tree: MdastNode = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [
            {
              type: "image",
              url: "./arch.oim.png",
              alt: "Architecture",
              title: "lang=en palette=dark",
            },
          ],
        },
        {
          type: "paragraph",
          children: [
            { type: "image", url: "./plain.png", alt: "Plain" },
          ],
        },
        {
          type: "blockquote",
          children: [
            {
              type: "paragraph",
              children: [
                { type: "text", value: "See " },
                { type: "image", url: "/badge.oim", alt: "Badge" },
              ],
            },
          ],
        },
      ],
    };

    remarkOim({ allowDynamicColors: true })(tree);

    // An element node (not raw HTML), so MDX can compile it.
    const block = tree.children![0];
    expect(block.type).toBe("oimPlayer");
    expect(block.data!.hName).toBe("oim-player");
    expect(block.data!.hProperties).toMatchObject({
      src: "./arch.oim.png",
      lang: "en",
      palette: "dark",
      "allow-dynamic-colors": "true",
    });
    expect((block.data!.hChildren as { tagName: string }[])[0].tagName).toBe("img");

    // Plain PNG untouched
    expect(tree.children![1].type).toBe("paragraph");
    expect(tree.children![1].children![0].type).toBe("image");

    // Inline .oim replaced inside nested paragraph
    const inlineNode = tree.children![2].children![0].children![1];
    expect(inlineNode.type).toBe("oimPlayer");
    expect(inlineNode.data!.hProperties).toMatchObject({ src: "/badge.oim" });
  });
});

describe("markdownItOim", () => {
  function createToken(src: string, alt: string, title?: string): MarkdownItToken {
    return {
      attrGet(name: string) {
        if (name === "src") return src;
        if (name === "title") return title ?? null;
        return null;
      },
      children: [{ attrGet: () => null, content: alt }],
    };
  }

  it("renders OIM images as <oim-player> and delegates normal images to the default rule", () => {
    const md: MarkdownItLike = {
      renderer: {
        rules: {
          image: (tokens, idx) => `<img data-default="1" src="${tokens[idx].attrGet("src")}" />`,
        },
      },
    };

    markdownItOim(md, { lang: "es" });

    const oimTokens = [createToken("./hero.oim.png", "Hero", "palette=light")];
    const oimHtml = md.renderer.rules.image!(oimTokens, 0, {}, {}, { renderToken: () => "" });
    expect(oimHtml).toContain('<oim-player src="./hero.oim.png"');
    expect(oimHtml).toContain('lang="es"');
    expect(oimHtml).toContain('palette="light"');
    expect(oimHtml).toContain("<img ");

    const pngTokens = [createToken("./photo.png", "Photo")];
    const pngHtml = md.renderer.rules.image!(pngTokens, 0, {}, {}, { renderToken: () => "" });
    expect(pngHtml).toBe('<img data-default="1" src="./photo.png" />');
  });
});

describe("boolean attributes", () => {
  // The player only honours the value "true"; a bare attribute reads as "".
  it("writes disable-animations and allow-dynamic-colors as \"true\"", () => {
    const html = renderOimHtml({
      src: "/a.oim.png",
      title: "disable-animations allow-dynamic-colors",
    });
    expect(html).toContain('disable-animations="true"');
    expect(html).toContain('allow-dynamic-colors="true"');
  });
});
