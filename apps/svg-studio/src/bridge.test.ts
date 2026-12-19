/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it, vi } from 'vitest';
import { editorOrigins, hostWindow, isFromHost, postToHost } from './bridge';

type FakeWin = { opener: unknown; parent: unknown; closed?: boolean; postMessage: ReturnType<typeof vi.fn> };
const fake = (over: Partial<FakeWin> = {}): FakeWin => {
  const w: FakeWin = { opener: null, parent: null, postMessage: vi.fn(), ...over };
  if (w.parent === null) w.parent = w;
  return w;
};

describe('editor bridge', () => {
  it('only trusts the editor origins, plus localhost:3000 in dev', () => {
    expect(editorOrigins(false)).toEqual(['https://studio.oim.media']);
    expect(editorOrigins(true)).toContain('http://localhost:3000');
  });

  it('the host is the opener, else the iframe parent, else none', () => {
    const opener = fake();
    expect(hostWindow(fake({ opener }) as never)).toBe(opener);
    const parent = fake();
    expect(hostWindow(fake({ parent }) as never)).toBe(parent);
    expect(hostWindow(fake() as never)).toBeNull();
  });

  it('ignores a message from another window, even from an allowed origin', () => {
    const host = fake();
    const self = fake({ opener: host });
    const ok = { origin: 'https://studio.oim.media', source: host };
    expect(isFromHost(ok as never, self as never, editorOrigins(false))).toBe(true);
    expect(isFromHost({ ...ok, source: fake() } as never, self as never, editorOrigins(false))).toBe(false);
    expect(isFromHost({ ...ok, origin: 'https://evil.example' } as never, self as never, editorOrigins(false))).toBe(false);
    expect(isFromHost({ ...ok, origin: 'https://studio.oim.media.evil.example' } as never, self as never, editorOrigins(false))).toBe(false);
  });

  it('reports a closed editor instead of losing the save', () => {
    const host = fake({ closed: true });
    expect(postToHost(fake({ opener: host }) as never, { type: 'x' }, 'https://studio.oim.media')).toBe('closed');
    expect(host.postMessage).not.toHaveBeenCalled();
    expect(postToHost(fake() as never, { type: 'x' }, 'https://studio.oim.media')).toBe('closed');
  });

  it('posts to the open editor at its exact origin', () => {
    const host = fake();
    expect(postToHost(fake({ opener: host }) as never, { type: 'x' }, 'https://studio.oim.media')).toBe('sent');
    expect(host.postMessage).toHaveBeenCalledWith({ type: 'x' }, 'https://studio.oim.media');
  });
});
