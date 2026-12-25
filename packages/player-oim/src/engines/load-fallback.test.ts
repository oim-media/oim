/**
 * @vitest-environment happy-dom
 */
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ImageEngine from './ImageEngine';

const vector = (path: string) => new Blob([readFileSync(resolve(process.cwd(), '../spec', path))], { type: 'image/png' });
const GOOD = () => vector('vectors-2/basic-text.oim.png');

async function load(file: Blob, inside: string) {
  const host = document.createElement('div');
  host.innerHTML = inside;
  document.body.appendChild(host);
  const failed = vi.fn();
  host.addEventListener('error', failed);
  const ok = await (new ImageEngine(host as any) as any).load(file).catch(() => false);
  return { ok, failed, shadow: host.shadowRoot!, host };
}

describe('a work that cannot load', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals(); });

  it('shows what the page put inside the element', async () => {
    const r = await load(new Blob(['not a png']), '<img src="data:,">');
    expect(r.failed).toHaveBeenCalledOnce();
    expect(r.shadow.innerHTML).toBe('<slot></slot>');
  });

  it('a work that loads does not', async () => {
    const r = await load(GOOD(), '<img src="data:,">');
    expect(r.failed).not.toHaveBeenCalled();
    expect(r.shadow.querySelector('slot')).toBeNull();
  });

  it('an altered work shows its warning, never the content', async () => {
    const r = await load(vector('vectors-tampered/tampered-payload.oim.png'), '<img src="data:,">');
    expect(r.failed).toHaveBeenCalledOnce();
    expect(r.shadow.querySelector('slot')).toBeNull();
    expect(r.shadow.querySelector('.oim-player-refused')).not.toBeNull();
  });

  it('without https it paints no layer: the content, or the picture of the work', async () => {
    vi.stubGlobal('crypto', {});
    expect((await load(GOOD(), '<img src="data:,">')).shadow.innerHTML).toBe('<slot></slot>');
    const alone = await load(GOOD(), '');
    expect(alone.failed.mock.calls[0][0].detail.message).toContain('https');
    expect(alone.shadow.querySelector('.oim-viewport--poster')).not.toBeNull();
    expect(alone.shadow.querySelectorAll('[data-oim-id]')).toHaveLength(0);
  });

  it('any other failure with nothing inside does not show the unchecked picture', async () => {
    const r = await load(new Blob(['not a png']), '');
    expect(r.shadow.querySelector('.oim-viewport--poster')).toBeNull();
  });
});
