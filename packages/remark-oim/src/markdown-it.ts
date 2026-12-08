/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { isOimUrl, renderOimHtml, type OimMarkdownOptions } from "./render.js";

export interface MarkdownItToken {
  attrGet(name: string): string | null;
  content?: string;
  children?: MarkdownItToken[] | null;
}

export type MarkdownItRenderRule = (
  tokens: MarkdownItToken[],
  idx: number,
  options: unknown,
  env: unknown,
  self: { renderToken: (tokens: MarkdownItToken[], idx: number, options: unknown) => string },
) => string;

export interface MarkdownItLike {
  renderer: {
    rules: Record<string, MarkdownItRenderRule | undefined>;
  };
}

function extractAltText(token: MarkdownItToken): string {
  if (Array.isArray(token.children) && token.children.length > 0) {
    return token.children.map((c) => c.content ?? "").join("");
  }
  return token.content ?? "";
}

/**
 * markdown-it plugin for VitePress, VuePress, Eleventy, and VS Code Markdown Preview.
 *
 * Converts `![alt](./diagram.oim.png)` into `<oim-player>` with automatic `<img>` fallback,
 * leaving standard images untouched.
 */
export function markdownItOim(md: MarkdownItLike, options: OimMarkdownOptions = {}): void {
  const defaultImageRule = md.renderer.rules.image;

  md.renderer.rules.image = (tokens, idx, mdOptions, env, self) => {
    const token = tokens[idx];
    const src = token?.attrGet("src") ?? "";

    if (isOimUrl(src, options.matchExtensions)) {
      return renderOimHtml({
        src,
        alt: extractAltText(token),
        title: token.attrGet("title"),
        options,
      });
    }

    if (defaultImageRule) {
      return defaultImageRule(tokens, idx, mdOptions, env, self);
    }
    return self.renderToken(tokens, idx, mdOptions);
  };
}

export default markdownItOim;
