/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import React from "react";
import { Circle, Hand, Hexagon, MousePointer2, MousePointerClick, PenTool, Slash, Square } from "lucide-react";
import type { Tool } from "./Canvas";

const TOOLS: { tool: Tool; label: string; key: string; Icon: typeof Square }[] = [
  { tool: "select", label: "Select", key: "V", Icon: MousePointer2 },
  { tool: "direct", label: "Edit nodes", key: "A", Icon: MousePointerClick },
  { tool: "pen", label: "Pen", key: "P", Icon: PenTool },
  { tool: "rect", label: "Rectangle", key: "R", Icon: Square },
  { tool: "ellipse", label: "Ellipse", key: "E", Icon: Circle },
  { tool: "line", label: "Line", key: "L", Icon: Slash },
  { tool: "polygon", label: "Polygon", key: "Y", Icon: Hexagon },
  { tool: "hand", label: "Hand", key: "H", Icon: Hand },
];

export function Toolbar({ tool, setTool }: { tool: Tool; setTool: (t: Tool) => void }) {
  return (
    <div role="toolbar" aria-label="Tools" aria-orientation="vertical" className="flex flex-col gap-0.5 border-r border-[var(--border)] bg-[var(--bg-card)] p-1">
      {TOOLS.map(({ tool: t, label, key, Icon }) => (
        <button key={t} type="button" aria-label={label} aria-pressed={tool === t} title={`${label} (${key})`}
          className="grid h-8 w-8 place-items-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text)] aria-pressed:bg-[var(--text)] aria-pressed:text-[var(--bg-card)]"
          onClick={() => setTool(t)}>
          <Icon size={16} strokeWidth={1.75} />
        </button>
      ))}
    </div>
  );
}
