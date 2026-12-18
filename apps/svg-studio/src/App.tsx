/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useReducer, useState } from "react";
import { openVector, vectorReducer, type VectorState } from "@oim-media/svg-studio";
import { Canvas, type Tool } from "./canvas/Canvas";
import { Toolbar } from "./canvas/Toolbar";
import { LayersPanel } from "./panels/LayersPanel";

/** Shell: top bar, tools, layers, canvas, inspector. Panels arrive in their own tasks. */
export function App({ initial }: { initial?: VectorState }) {
  const [state, dispatch] = useReducer(vectorReducer, initial ?? openVector());
  const [tool, setTool] = useState<Tool>("select");
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-11 items-center gap-3 border-b border-[var(--border)] bg-[var(--bg-card)] px-3">
        <span className="font-semibold">SVG Studio</span>
        <span className="text-[var(--text-secondary)]">by OIM</span>
      </header>
      <div className="flex min-h-0 flex-1">
        <Toolbar tool={tool} setTool={setTool} />
        <aside aria-label="Layers" className="w-60 shrink-0 border-r border-[var(--border)] bg-[var(--bg-card)]">
          <LayersPanel state={state} dispatch={dispatch} />
        </aside>
        <main aria-label="Canvas" className="min-w-0 flex-1 bg-[var(--bg-elevated)]">
          <Canvas state={state} dispatch={dispatch} tool={tool} setTool={setTool} />
        </main>
        <aside aria-label="Inspector" className="w-72 shrink-0 border-l border-[var(--border)] bg-[var(--bg-card)]" />
      </div>
    </div>
  );
}
