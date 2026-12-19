/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// The link with the OIM editor: it opens this app with window.open (or embeds it),
// sends a layer's SVG and gets the clean result back. Only that one window is trusted.

/** Exact origins of the editor; localhost:3000 only in a dev build. */
export function editorOrigins(dev: boolean): string[] {
  return dev ? ['https://studio.oim.media', 'http://localhost:3000'] : ['https://studio.oim.media'];
}

/** The editor window: whoever opened this tab, else the frame parent, else none. */
export function hostWindow(win: Window): Window | null {
  if (win.opener) return win.opener as Window;
  if (win.parent && win.parent !== win) return win.parent;
  return null;
}

/** A message counts only if it comes from the host window and from an editor origin. */
export function isFromHost(event: Pick<MessageEvent, 'origin' | 'source'>, win: Window, origins: string[]): boolean {
  const host = hostWindow(win);
  return host !== null && event.source === host && origins.includes(event.origin);
}

/** Sends to the editor at its exact origin; 'closed' when it is gone, so the caller can offer Download. */
export function postToHost(win: Window, message: unknown, origin: string): 'sent' | 'closed' {
  const host = hostWindow(win);
  if (!host || host.closed) return 'closed';
  host.postMessage(message, origin);
  return 'sent';
}
