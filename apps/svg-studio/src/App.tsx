/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React from "react";

/** Shell: top bar, layers, canvas, inspector. Panels arrive in their own tasks. */
export function App() {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-11 items-center gap-3 border-b border-[var(--border)] bg-[var(--bg-card)] px-3">
        <span className="font-semibold">SVG Studio</span>
        <span className="text-[var(--text-secondary)]">by OIM</span>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside aria-label="Layers" className="w-60 shrink-0 border-r border-[var(--border)] bg-[var(--bg-card)]" />
        <main aria-label="Canvas" className="min-w-0 flex-1" />
        <aside aria-label="Inspector" className="w-72 shrink-0 border-l border-[var(--border)] bg-[var(--bg-card)]" />
      </div>
    </div>
  );
}
