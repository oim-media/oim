/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crossfade } from './theme';

const doc = document as { startViewTransition?: unknown };

afterEach(() => {
  delete doc.startViewTransition;
  vi.unstubAllGlobals();
});

describe('crossfade', () => {
  const start = vi.fn((update: () => void) => {
    update();
    return { ready: Promise.reject(new Error('skipped')) };
  });

  it('updates plainly without browser support', () => {
    const update = vi.fn();
    crossfade(update);
    expect(update).toHaveBeenCalledOnce();
  });

  it('updates once inside a transition, even a skipped one', () => {
    doc.startViewTransition = start;
    const update = vi.fn();
    crossfade(update);
    expect(start).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();
  });

  it('does not animate with reduced motion', () => {
    start.mockClear();
    doc.startViewTransition = start;
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const update = vi.fn();
    crossfade(update);
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledOnce();
  });
});
