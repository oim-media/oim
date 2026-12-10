/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

export { remarkOim, remarkOim as default, type MdastNode } from "./remark.js";
export {
  markdownItOim,
  type MarkdownItLike,
  type MarkdownItToken,
  type MarkdownItRenderRule,
} from "./markdown-it.js";
export {
  isOimUrl,
  parseOimTitleOptions,
  renderOimHtml,
  buildOimPlayer,
  escapeHtmlAttr,
  type OimMarkdownOptions,
  type ParsedOimTitle,
  type RenderOimHtmlInput,
  type OimPlayerElement,
} from "./render.js";
