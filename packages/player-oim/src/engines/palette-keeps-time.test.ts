/**
 * @vitest-environment happy-dom
 */
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi } from 'vitest';
import ImageEngine from './ImageEngine';

// A theme change remounts the scene (its colours are baked in). It used to start
// every animation over; the new scene now goes on from the old one's time.
describe('palette change', () => {
  it('re-renders the scene keeping its time', () => {
    const engine = new ImageEngine(document.createElement('div') as any);
    const render = vi.spyOn(engine, 'renderSlots').mockResolvedValue(undefined);
    engine._scene = { time: () => 800 } as any;
    engine.applyPalette();
    expect(render).toHaveBeenCalledWith({ keepTime: true });
  });

  it('does nothing before a scene exists', () => {
    const engine = new ImageEngine(document.createElement('div') as any);
    const render = vi.spyOn(engine, 'renderSlots').mockResolvedValue(undefined);
    engine.applyPalette();
    expect(render).not.toHaveBeenCalled();
  });
});
