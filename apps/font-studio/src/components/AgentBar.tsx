/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { Bot } from 'lucide-react';

/** The agent's icon on its colours; grey and still when it is not at work. */
export function AgentMark({ size, working }: { size: number; working: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.32) }}
    >
      <span
        className={`absolute -inset-1/4 ${working ? 'agent-mark agent-mark-working' : 'bg-[var(--ui-border-strong)]'}`}
      />
      <Bot size={Math.round(size * 0.56)} strokeWidth={2} color="#ffffff" className="relative" />
    </span>
  );
}

export interface AgentBarProps {
  working: boolean;
  title: string;
  /** What changed, in a few words. */
  detail?: string;
  /** Moves every few seconds, so it is not read aloud. */
  time?: string;
  actions?: ReadonlyArray<{ label: string; onClick: () => void }>;
}

/** One line under the top bar: who is at work, on what, and what the person can do about it. */
export function AgentBar({ working, title, detail, time, actions = [] }: AgentBarProps) {
  return (
    <div
      data-testid="agent-bar"
      className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] px-3 py-1.5 text-[13px] md:flex-nowrap md:px-5"
    >
      <AgentMark size={24} working={working} />
      {/* On a phone the buttons go below: next to them the text would have no room. */}
      <p className="flex min-w-0 flex-1 basis-[calc(100%-44px)] flex-col md:basis-0 md:flex-row md:items-baseline md:gap-2">
        <span role="status" className="min-w-0 md:truncate">
          <span className="font-semibold text-[var(--ui-fg)]">{title}</span>
          {detail && <span className="ml-2 text-[var(--ui-fg-secondary)]">{detail}</span>}
        </span>
        {time && <span className="shrink-0 text-[12.5px] text-[var(--ui-fg-muted)]">{time}</span>}
      </p>
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          onClick={action.onClick}
          className="min-h-11 shrink-0 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1 text-[12.5px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] md:min-h-8"
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}
