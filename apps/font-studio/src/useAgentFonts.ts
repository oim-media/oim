/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  diffDrafts,
  isEmptyChange,
  startOf,
  type AgentChanges,
  type AgentDraft,
  type CompiledAgentDraft,
} from './agent-draft';
import {
  agentFontsClient,
  type AgentFontSummary,
  type AgentFontsClient,
} from './agent-fonts-client';
import type { EngineOutcome, EngineWorkerPayload } from './engine-client';
import {
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
  type HistoryState,
} from './history';

/** An agent draws a group of letters per step, so minutes can pass between two of them. */
export const AGENT_QUIET_MS = 3 * 60_000;
export const POLL_ACTIVE_MS = 2_500;
export const POLL_IDLE_MS = 10_000;

const DRAFT_PARAM = 'draft';

export interface AgentStep extends CompiledAgentDraft {
  revision: number;
  draft: AgentDraft;
  /** Null when the font was already under way: what it did before is not known. */
  changes: AgentChanges | null;
  /** When it happened, by this computer's clock. */
  at: number;
}

export interface AgentFont extends AgentFontSummary {
  working: boolean;
  /** When the agent last changed it, by this computer's clock. */
  changedAt: number;
}

export type AgentNotice = 'signed-out' | 'not-found' | 'changed' | 'undone' | 'unreadable' | 'unavailable' | 'undo-failed';

interface View {
  id: string;
  /** Null while the first version loads. */
  history: HistoryState<AgentStep> | null;
}

export interface UseAgentFontsOptions {
  client?: AgentFontsClient;
  run: (payload: EngineWorkerPayload) => Promise<EngineOutcome>;
}

const draftInAddress = () => new URLSearchParams(window.location.search).get(DRAFT_PARAM);

/** The address follows the open font, so that reloading or signing in again comes back to it. */
function putDraftInAddress(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set(DRAFT_PARAM, id);
  else url.searchParams.delete(DRAFT_PARAM);
  window.history.replaceState(window.history.state, '', url);
}

/**
 * Follows the fonts that agents build in the account: which there are, whether one is being
 * worked on, and every step of the one on screen. The steps are the versions seen since the font
 * was opened; undo puts the previous one back in the account, where the agent continues from it.
 */
export function useAgentFonts({ client = agentFontsClient, run }: UseAgentFontsOptions) {
  const [fonts, setFonts] = useState<AgentFont[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [gone, setGone] = useState(false);
  const [notice, setNotice] = useState<AgentNotice | null>(null);
  const [busy, setBusy] = useState(false);

  const viewRef = useRef<View | null>(null);
  const busyRef = useRef(false);
  /** A revision that cannot be drawn is not asked for again. */
  const unreadableRef = useRef<number | null>(null);
  /** The step that made an undo fail must not take away the message that says so. */
  const keepNoticeRef = useRef(false);
  /** The agent's last change per font. What the person puts back is not the agent at work. */
  const agentWroteRef = useRef(new Map<string, { revision: number; at: number }>());
  const pollNowRef = useRef<() => void>(() => {});

  const show = useCallback((next: View | null) => {
    viewRef.current = next;
    setView(next);
  }, []);

  /** Brings the version in the account to the screen as one more step. */
  const load = useCallback(
    async (id: string) => {
      const res = await client.open(id);
      if (viewRef.current?.id !== id || busyRef.current) return;
      if (!res.ok) {
        if (res.reason === 'not-found') setGone(true);
        return;
      }
      const { revision, draft } = res.value;
      const outcome = await run({ type: 'compile-draft', draft });
      const current = viewRef.current;
      if (current?.id !== id || busyRef.current) return;
      if (!outcome.ok || !outcome.agentDraft) {
        // An engine that did not start can be tried again; a design it cannot read, not.
        if (outcome.ok || !outcome.failure.workerFailed) unreadableRef.current = revision;
        setNotice('unreadable');
        return;
      }
      const { history } = current;
      if (history && revision <= history.present.revision) return;
      const changes = history ? diffDrafts(history.present.draft, draft) : revision === 0 ? startOf(draft) : null;
      const step: AgentStep = {
        ...outcome.agentDraft,
        revision,
        draft,
        changes,
        at: agentWroteRef.current.get(id)?.at ?? Date.now(),
      };
      if (!keepNoticeRef.current) setNotice(null);
      keepNoticeRef.current = false;
      if (!history) show({ id, history: createHistory(step) });
      else if (changes && isEmptyChange(changes)) {
        show({ id, history: replacePresent(history, { ...history.present, revision }) });
      } else show({ id, history: pushHistory(history, step) });
    },
    [client, run, show]
  );

  const open = useCallback(
    (id: string) => {
      if (viewRef.current?.id === id) return;
      unreadableRef.current = null;
      keepNoticeRef.current = false;
      setGone(false);
      setNotice(null);
      show({ id, history: null });
      putDraftInAddress(id);
      pollNowRef.current();
    },
    [show]
  );

  const close = useCallback(() => {
    if (!viewRef.current) return;
    setGone(false);
    setNotice(null);
    show(null);
    putDraftInAddress(null);
  }, [show]);

  useEffect(() => {
    let stopped = false;
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let asked = draftInAddress();

    /** One at a time; a call that arrives meanwhile runs right after. */
    const poll = async () => {
      if (running) again = true;
      if (stopped || running || document.hidden) return;
      clearTimeout(timer);
      running = true;
      const wait = await look();
      running = false;
      if (stopped || wait === null) return;
      timer = setTimeout(() => void poll(), again ? 0 : wait);
      again = false;
    };
    /** Returns how long to wait for the next look, or null to stop looking. */
    const look = async (): Promise<number | null> => {
      const res = await client.list();
      if (stopped) return null;
      let wait = POLL_IDLE_MS;
      if (res.ok) {
        const now = Date.now();
        const wrote = agentWroteRef.current;
        const next = res.value.map((font): AgentFont => {
          const known = wrote.get(font.id);
          // An answer that left before the person's own undo is older than what is known; one that
          // arrives while it is being written may already carry it.
          const own = busyRef.current && viewRef.current?.id === font.id;
          if (!known || (font.revision > known.revision && !own)) {
            wrote.set(font.id, { revision: font.revision, at: now - font.secondsAgo * 1000 });
          }
          const { at } = wrote.get(font.id)!;
          return { ...font, changedAt: at, working: now - at < AGENT_QUIET_MS };
        });
        setFonts(next);
        setNotice((n) => (n === 'unavailable' ? null : n));
        if (asked) {
          const wanted = asked;
          asked = null;
          if (next.some((f) => f.id === wanted)) open(wanted);
          else {
            putDraftInAddress(null);
            setNotice('not-found');
          }
        }
        const current = viewRef.current;
        if (current && !busyRef.current) {
          const font = next.find((f) => f.id === current.id);
          setGone(!font);
          const shown = current.history?.present.revision ?? -1;
          if (font && font.revision > shown && font.revision !== unreadableRef.current) {
            await load(current.id);
          }
        }
        if (viewRef.current || next.some((f) => f.working)) wait = POLL_ACTIVE_MS;
      } else if (res.reason === 'missing' || res.reason === 'signed-out') {
        // Signing in happens on another page, and coming back loads this one again.
        if (res.reason === 'signed-out') setNotice('signed-out');
        return null;
      } else if (viewRef.current) setNotice('unavailable');
      return wait;
    };
    pollNowRef.current = () => void poll();
    const onVisible = () => void poll();
    document.addEventListener('visibilitychange', onVisible);
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [client, load, open]);

  const restore = useCallback(
    async (move: 'undo' | 'redo') => {
      const current = viewRef.current;
      if (!current?.history || busyRef.current) return;
      const moved = (move === 'undo' ? undoHistory : redoHistory)(current.history);
      if (moved === current.history) return;
      busyRef.current = true;
      setBusy(true);
      const res = await client.replace(current.id, current.history.present.revision, moved.present.draft);
      busyRef.current = false;
      setBusy(false);
      if (viewRef.current?.id !== current.id) return;
      if (res.ok) {
        const { revision } = res.value;
        const wrote = agentWroteRef.current.get(current.id);
        if (wrote) agentWroteRef.current.set(current.id, { ...wrote, revision });
        show({ id: current.id, history: replacePresent(moved, { ...moved.present, revision }) });
        setNotice(move === 'undo' ? 'undone' : null);
        return;
      }
      setNotice(res.reason === 'changed' || res.reason === 'signed-out' ? res.reason : 'undo-failed');
      // The agent got in first: its step arrives now, and undo then applies to that one.
      keepNoticeRef.current = res.reason === 'changed';
      pollNowRef.current();
    },
    [client, show]
  );
  const dismissNotice = useCallback(() => setNotice(null), []);
  const undo = useCallback(() => void restore('undo'), [restore]);
  const redo = useCallback(() => void restore('redo'), [restore]);

  const font = view ? (fonts.find((f) => f.id === view.id) ?? null) : null;
  /** Another font being worked on, to offer it from wherever the person is. */
  const elsewhere = useMemo(() => fonts.find((f) => f.working && f.id !== view?.id) ?? null, [fonts, view?.id]);

  return { fonts, view, font, elsewhere, gone, notice, busy, open, close, undo, redo, dismissNotice };
}

export type AgentFontsState = ReturnType<typeof useAgentFonts>;
