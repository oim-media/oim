/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { buildOimPlayer, FALLBACK_IMG_STYLE, isOimUrl, type OimMarkdownOptions } from "./render.js";

export interface MdastNode {
  type: string;
  url?: string;
  alt?: string | null;
  title?: string | null;
  value?: string;
  children?: MdastNode[];
  data?: Record<string, unknown>;
}

// An element node, not raw HTML: MDX rejects `html` nodes ("Cannot handle unknown
// node `raw`"), while remark-rehype builds any node that carries `data.hName`.
function playerNode(img: MdastNode, options: OimMarkdownOptions): MdastNode {
  const { tag, attributes, fallback } = buildOimPlayer({ src: img.url!, alt: img.alt, title: img.title, options });
  const hChildren = fallback
    ? [{ type: "element", tagName: "img", properties: { src: fallback.src, alt: fallback.alt, loading: "lazy", style: FALLBACK_IMG_STYLE }, children: [] }]
    : [];
  return { type: "oimPlayer", data: { hName: tag, hProperties: attributes, hChildren } };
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
      node.children[i] = playerNode(img, options);
      continue;
    }

    // Inline OIM image inside a paragraph, list item, link, or table cell.
    if (
      child.type === "image" &&
      typeof child.url === "string" &&
      isOimUrl(child.url, options.matchExtensions)
    ) {
      node.children[i] = playerNode(child, options);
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
