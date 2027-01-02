/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// The player around the picture: its state, its motion policy and what a screen reader
// hears. The layers are painted by the scene (`@oim-media/scene`); nothing here paints.

import { prefersReducedMotion, type DeviceProfile } from '../../../scene/src/runtime/device-tier.js';
import { a11yNodes, artworkLabel } from '../../../scene/src/runtime/a11y.js';
import type { Layer, OimDocument } from '../../../core/src/v2/schema.js';

export interface ImageEngineOptions {
  allowZoom?: boolean;
  showLanguageSelector?: boolean;
  showSlots?: boolean;
  allowLottie?: boolean;
  allowDynamicColors?: boolean;
  disableAnimations?: boolean;
  disableActions?: boolean;
  dropdownBlur?: boolean;
  fit?: 'contain' | 'cover';
  align?: 'center' | 'top' | 'bottom';
  poster?: 'auto' | 'only';
}

export function getTouchDistance(touches: TouchList): number {
  if (touches.length < 2) return 0;
  const dx = touches[0].clientX - touches[1].clientX;
  const dy = touches[0].clientY - touches[1].clientY;
  return Math.sqrt(dx * dx + dy * dy);
}

type Words = Record<string, string> | undefined;
const firstWords = (l: Layer, wordsOf: (l: Layer) => Words): Words => (l.text ? wordsOf(l) : l.children?.map((c) => firstWords(c, wordsOf)).find(Boolean));

/**
 * A 2.0 layer as the screen-reader reading takes it: its box's corner, its words, its alt. What hides a group
 * hides its layers, as on screen: an action all of them, a state's `visible` those that do not show themselves.
 * A layer a state fades out is silent too, unless it is pressed: it still takes the click.
 */
function a11ySlots(layers: Layer[], mark: (id: string, name: string) => string | null | undefined, wordsOf: (l: Layer) => Words, out: object[] = [], upGone = false, upUnseen = false, upFaded = false): object[] {
  for (const l of layers) {
    const marked = (name: string) => mark(l.id, name) != null;
    const seen = mark(l.id, 'seen');
    const isInteractive = !!l.interactions?.length || marked('press');
    const gone = upGone || marked('hidden');
    const unseen = seen ? seen === 'false' : upUnseen;
    const faded = upFaded || marked('faded');
    out.push({
      id: l.id,
      // A group is only a box, unless it is pressed: then it is a button named by its first words.
      type: isInteractive && l.children ? 'text' : l.type,
      position: [l.box?.x ?? 0, l.box?.y ?? 0],
      content: isInteractive ? firstWords(l, wordsOf) : wordsOf(l),
      isInteractive,
      style: { isVisible: !(gone || unseen || (faded && !isInteractive)), alt: l.a11y?.alt, decorative: l.a11y?.decorative, marks: (l.text as { marks?: unknown } | undefined)?.marks },
    });
    if (l.children) a11ySlots(l.children, mark, wordsOf, out, gone, unseen, faded);
  }
  return out;
}

export class EngineShell {
  updateScale(): void {}
  updateViewportSize(): void {}
  /** The scene is up and the viewport revealed. A player may act on it (a poster fades out). */
  protected sceneReady(): void {}

  host!: HTMLElement;
  /** `only`: the base picture alone; no scene is mounted. */
  poster: 'auto' | 'only' = 'auto';
  /** The file as verified (1.x or 2.0). */
  metadata: any = null;
  /** The 2.0 document the scene paints, once it is up. */
  _doc: OimDocument | null = null;
  /** File trust state: no_metadata | unsigned | verified | invalid_signature | corrupt */
  securityStatus: string = 'unsigned';
  imageUrl: string | null = null;
  lang!: string;
  showControls!: boolean;
  zoom = 1;
  panX = 0;
  panY = 0;
  _stage: HTMLElement | null = null;
  _viewport: HTMLElement | null = null;
  _baseImg: HTMLImageElement | null = null;
  _overlay: HTMLElement | null = null;
  /** The drag listeners on `window`, so they can be removed on destroy. */
  _onDragMove: ((e: MouseEvent) => void) | null = null;
  _onDragEnd: (() => void) | null = null;
  _paused = false;
  _resizeObserver: ResizeObserver | null = null;
  _onFullscreenChange: (() => void) | null = null;
  _retryViewportSize = false;

  allowZoom!: boolean;
  showLanguageSelector!: boolean;
  showSlots!: boolean;
  allowLottie!: boolean;
  allowDynamicColors: boolean = true;
  disableAnimations!: boolean;
  disableActions!: boolean;
  dropdownBlur!: boolean;
  fit!: 'contain' | 'cover';
  align!: 'center' | 'top' | 'bottom';
  _deviceProfile!: DeviceProfile;


  _isLowTierOrMobile(): boolean {
    const host = this.host as any;
    if (host && typeof host.getAttribute === 'function') {
      const attrTier = host.getAttribute('tier') || host.getAttribute('quality');
      if (attrTier === 'low') return true;
      if (attrTier === 'high') return false;
    }
    return this._deviceProfile.isMobile || this._deviceProfile.tier === 'low';
  }

  /** The words a layer shows now, when something changed them. */
  _wordsOf(_id: string): Words {
    return undefined;
  }

  _prefersLessMotion(): boolean {
    return prefersReducedMotion();
  }

  /**
   * The reading a screen reader gets: a figure named after the work, and a hidden box with
   * its words, described images and buttons in visual order. Built from the document; a
   * layer the scene marks hidden (`data-oim-hidden`, or by a state) is not read, and one its states
   * wait a press on (`data-oim-press`) as a button.
   */
  _buildA11y(): void {
    const viewport = this._viewport;
    const doc = this._doc;
    if (!viewport || !doc) return;
    const principal = doc.languages?.[0] || this.lang;
    const overlay = this._overlay;
    const nodeOf = (id: string) => overlay?.querySelector('[data-oim-id="' + CSS.escape(id) + '"]') as HTMLElement | null;
    const mark = (id: string, name: string) => nodeOf(id)?.getAttribute('data-oim-' + name);
    const nodes = a11yNodes(a11ySlots(doc.layers, mark, (l) => this._wordsOf(l.id) ?? l.text?.content) as never, this.lang, principal, !this.disableActions);
    if (overlay) overlay.setAttribute('aria-hidden', 'true');
    viewport.setAttribute('role', 'figure');
    viewport.setAttribute('aria-label', artworkLabel(doc as { description?: Record<string, string> }, nodes, this.lang, principal));
    let box = viewport.querySelector('.oim-a11y') as HTMLElement | null;
    if (!box) {
      box = document.createElement('div');
      box.className = 'oim-a11y';
      box.tabIndex = -1;
      box.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
      viewport.appendChild(box);
    }
    // An action rebuilds the reading: the button that ran it keeps the focus, or the one now in its place if it went.
    // With nothing left to press, the reading itself keeps the place: Tab goes on from here, not from the top of the page.
    const active = this.host.shadowRoot?.activeElement;
    const at = [...box.querySelectorAll('button')].indexOf(active as HTMLButtonElement);
    const buttons: HTMLElement[] = [];
    box.textContent = '';
    for (const n of nodes) {
      const el = document.createElement(n.type === 'text' ? 'p' : n.type === 'image' ? 'span' : 'button');
      if (n.type === 'text') {
        el.lang = n.lang;
        el.textContent = n.text;
      } else if (n.type === 'image') {
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', n.label);
      } else {
        el.setAttribute('type', 'button');
        el.id = n.slotId;
        buttons.push(el);
        el.textContent = n.label;
        // Same action as clicking the painted layer: forward the click to it.
        const fire = () => nodeOf(n.slotId)?.click();
        el.onclick = fire;
        // preventDefault stops the browser's own synthetic click, so Enter fires once.
        el.onkeydown = (e) => {
          // A key held down does not go on pressing the button that took the focus.
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) fire(); }
        };
        // This box is clipped: the focus is shown on the painted layer.
        el.onfocus = el.onblur = (e) => { const p = nodeOf(n.slotId); if (p) p.style.outline = e.type === 'focus' ? '3px solid' : ''; };
      }
      box.appendChild(el);
    }
    if (at >= 0 || active === box) (buttons.find((b) => b.id === active!.id) ?? buttons[at] ?? buttons.pop() ?? box).focus();
  }
}
