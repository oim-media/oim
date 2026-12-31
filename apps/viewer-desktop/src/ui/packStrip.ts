/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ShowcasePage } from "../library/libraryClient.js";
import type { UiLang } from "./dropzone.js";
import { esc } from "./escape.js";
import { iconChevronLeft, iconChevronRight } from "./icons.js";

/** The pages of an open pack, under the work: a preview of each and an arrow at each end. */
export class PackStrip {
  public readonly el = document.createElement("div");
  private pages: ShowcasePage[] = [];
  private page = 0;
  private visible = true;

  constructor(private uiLang: UiLang, private onOpen: (page: number) => void) {
    this.el.style.cssText = "display: none; flex-shrink: 0; align-items: center; justify-content: center; gap: 10px; padding: 0 20px 16px;";
    this.el.addEventListener("click", (e) => {
      const target = (e.target as Element).closest<HTMLElement>("button");
      if (target?.dataset.page) this.open(Number(target.dataset.page));
      else if (target?.dataset.step) this.turn(Number(target.dataset.step));
    });
  }

  /** Shows the pages of a pack with `page` as the open one; nothing for a work on its own. */
  public show(pages: ShowcasePage[] = [], page = 0): void {
    this.pages = pages.length > 1 ? pages : [];
    this.page = page;
    this.render();
  }

  /** Hidden in full screen, where the work is alone. */
  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.el.style.display = visible && this.pages.length ? "flex" : "none";
  }

  /** The next page or the one before, going round at the ends. */
  public turn(step: number): void {
    if (this.pages.length) this.open((this.page + step + this.pages.length) % this.pages.length);
  }

  private open(page: number): void {
    if (page === this.page) return;
    this.page = page;
    this.render();
    this.onOpen(page);
  }

  private render(): void {
    const t = (es: string, en: string) => (this.uiLang === "es" ? es : en);
    const total = this.pages.length;
    const arrow = (step: number) => `
      <button type="button" data-step="${step}" aria-label="${step < 0 ? t("Página anterior", "Previous page") : t("Página siguiente", "Next page")}" style="
        width: 36px; height: 36px; display: flex; align-items: center; justify-content: center;
        border: 0; border-radius: 9999px; background: transparent; color: #a1a1aa; cursor: pointer;
      ">${step < 0 ? iconChevronLeft : iconChevronRight}</button>`;
    this.el.setAttribute("role", "group");
    this.el.setAttribute("aria-label", t("Páginas del pack", "Pages of the pack"));
    this.el.innerHTML = `
      ${arrow(-1)}
      ${this.pages
        .map((page, i) => {
          const ratio = /^[\d.]+\s*\/\s*[\d.]+$/.test(page.aspect_ratio) ? page.aspect_ratio : "1/1";
          const open = i === this.page;
          return `
            <button type="button" data-page="${i}" aria-pressed="${open}" aria-label="${t(`Página ${i + 1} de ${total}`, `Page ${i + 1} of ${total}`)}" style="
              height: 76px; min-width: 0; aspect-ratio: ${ratio}; padding: 0; overflow: hidden; cursor: pointer;
              background: #141519; border: 2px solid ${open ? "#ffffff" : "rgba(255, 255, 255, 0.12)"}; border-radius: 8px;
            "><img src="${esc(page.thumbnail_url || page.media_url)}" alt="" draggable="false" style="width: 100%; height: 100%; object-fit: cover; display: block;" /></button>`;
        })
        .join("")}
      ${arrow(1)}`;
    this.setVisible(this.visible);
  }
}
