/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { FontProject } from '@oim-media/font-studio';
import type { GlyphOrigins } from '../agent-draft';
import { PARAM_SPECS, glyphDisplayChar } from '../document';
import { formatParamValue, type Locale, type StudioStrings } from '../i18n';
import type { AgentStep } from '../useAgentFonts';

export interface AgentPanelProps {
  project: FontProject;
  origins: GlyphOrigins | undefined;
  /** Oldest first; the last one is on screen. */
  steps: readonly AgentStep[];
  canUndo: boolean;
  locale: Locale;
  strings: StudioStrings;
  onUndo: () => void;
}

/** The base alphabet and the figures, without accents: what a person would count. */
const isCounted = (ch: string) => /^[A-Za-z0-9]$/.test(ch);

export function stepLines(step: AgentStep, isFirst: boolean, locale: Locale, strings: StudioStrings): string[] {
  const t = strings.agent;
  if (!step.changes) return [t.asOpened];
  const lines = t.describe(
    step.changes,
    (key) => strings.params[key],
    (key, value) => {
      const spec = PARAM_SPECS.find((s) => s.key === key)!;
      return formatParamValue(value, spec.decimals, locale, spec.unit);
    }
  );
  return isFirst ? [t.started, ...lines] : lines;
}

/** Beside an agent's font, in place of the settings: what is made, each step, and the settings to look at. */
export function AgentPanel({ project, origins, steps, canUndo, locale, strings, onUndo }: AgentPanelProps) {
  const t = strings.agent;
  const chars = (names: readonly string[] = []) => names.map((name) => glyphDisplayChar(project, name));
  const made = chars(origins?.made).filter(isCounted).length;
  const total =
    made + [...chars(origins?.followers), ...chars(origins?.pending)].filter(isCounted).length;
  const followers = chars(origins?.followers);
  const clock = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });

  return (
    <aside
      aria-label={t.logTitle}
      className="fixed inset-x-0 bottom-0 z-30 flex max-h-[44vh] flex-col gap-4 overflow-y-auto rounded-t-2xl border-t border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-4 text-[13px] text-[var(--ui-fg)] shadow-[0_-6px_24px_rgba(0,0,0,0.08)] md:static md:z-auto md:max-h-none md:w-[304px] md:shrink-0 md:rounded-none md:border-t-0 md:border-l md:px-5 md:shadow-none"
    >
      <section>
        <h2 className="mb-2 text-[14px] font-semibold">{t.logTitle}</h2>
        <p>{t.madeCount(made, total)}</p>
        <div aria-hidden="true" className="my-2 h-1 rounded-full bg-[var(--ui-border)]">
          <div
            className="h-1 rounded-full bg-[var(--ui-fg)] transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${total ? (made / total) * 100 : 0}%` }}
          />
        </div>
        <p className="text-[12.5px] leading-snug text-[var(--ui-fg-muted)]">
          {followers.length > 0 && `${t.followers(followers)} `}
          {made < total && t.pendingNote}
        </p>
        <ol reversed className="mt-3 border-b border-[var(--ui-border)]">
          {[...steps].reverse().map((step, i) => {
            const isLast = i === 0;
            return (
              <li
                key={`${step.revision}-${step.at}-${steps.length - i}`}
                className="flex items-start justify-between gap-3 border-t border-[var(--ui-border)] py-2.5 leading-snug"
              >
                <div className="min-w-0">
                  {stepLines(step, i === steps.length - 1, locale, strings).map((line) => (
                    <p key={line} className="break-words">
                      {line}
                    </p>
                  ))}
                  <time dateTime={new Date(step.at).toISOString()} className="text-[12px] text-[var(--ui-fg-muted)]">
                    {clock.format(step.at)}
                  </time>
                </div>
                {isLast && steps.length > 1 && (
                  <button
                    type="button"
                    onClick={onUndo}
                    disabled={!canUndo}
                    className="-my-2 min-h-11 shrink-0 font-medium underline underline-offset-2 hover:opacity-80 disabled:opacity-40 md:my-0 md:min-h-0"
                  >
                    {t.undoStep}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section>
        <h2 className="mb-1 text-[14px] font-semibold">{strings.settingsTitle}</h2>
        <p className="mb-3 text-[12.5px] leading-snug text-[var(--ui-fg-muted)]">{t.settingsNote}</p>
        <dl className="space-y-3">
          {PARAM_SPECS.map((spec) => {
            const value = project.params[spec.key];
            // An agent can go past the limits of this editor's own controls.
            const pct = Math.min(100, Math.max(0, ((value - spec.min) / (spec.max - spec.min)) * 100));
            return (
              <div key={spec.key}>
                <div className="flex items-center justify-between gap-2">
                  <dt>{strings.params[spec.key]}</dt>
                  <dd className="text-[12.5px] tabular-nums">
                    {formatParamValue(value, spec.decimals, locale, spec.unit)}
                  </dd>
                </div>
                <div aria-hidden="true" className="mt-1.5 h-1 rounded-full bg-[var(--ui-border)]">
                  <div className="h-1 rounded-full bg-[var(--ui-fg-muted)]" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </dl>
      </section>
    </aside>
  );
}
