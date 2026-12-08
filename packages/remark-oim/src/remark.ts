/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { isOimUrl, renderOimHtml, type OimMarkdownOptions } from "./render.js";

export interface MdastNode {
  type: string;
  url?: string;
  alt?: string | null;
  title?: string | null;
  value?: string;
  children?: MdastNode[];
}

function transformNode(node: MdastNode, options: OimMarkdownOptions): void {
  if (!Array.isArray(node.children)) return;

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];

    // Unwrap standalone OIM images out of <p> so block <oim-player> is valid HTML.
    if (
      child.type === "paragraph" &&
      Array.isArray(child.children) &&
      child.children.length === 1 &&
      child.children[0].type === "image" &&
      typeof child.children[0].url === "string" &&
      isOimUrl(child.children[0].url, options.matchExtensions)
    ) {
      const img = child.children[0];
      node.children[i] = {
        type: "html",
        value: renderOimHtml({
          src: img.url!,
          alt: img.alt,
          title: img.title,
          options,
        }),
      };
      continue;
    }

    // Inline OIM image inside a paragraph, list item, link, or table cell.
    if (
      child.type === "image" &&
      typeof child.url === "string" &&
      isOimUrl(child.url, options.matchExtensions)
    ) {
      node.children[i] = {
        type: "html",
        value: renderOimHtml({
          src: child.url,
          alt: child.alt,
          title: child.title,
          options,
        }),
      };
      continue;
    }

    transformNode(child, options);
  }
}

/**
 * Unified / remark plugin that converts Markdown images pointing to `.oim.png` or `.oim`
 * into `<oim-player>` elements with progressive `<img>` fallback.
 *
 * Works with Docusaurus, Astro / Starlight, Next.js MDX, Gatsby, Eleventy, and remark pipelines.
 */
export function remarkOim(options: OimMarkdownOptions = {}): (tree: MdastNode) => void {
  return (tree: MdastNode) => {
    transformNode(tree, options);
  };
}

export default remarkOim;
