/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { AgentDraft } from './agent-draft';

/**
 * The fonts agents build in the visitor's account. This app has no sign-in: it asks its own
 * address, and the server in front of our copy answers for whoever is signed in. Anywhere else
 * (a copy run from GitHub) nothing answers and the feature stays hidden.
 */
const PATH = '/api/agent-fonts';

export interface AgentFontSummary {
  id: string;
  family: string;
  /** Moves on every change. */
  revision: number;
  /** Since the last change, by the server's clock. */
  secondsAgo: number;
}

export type AgentFontsFailure =
  /** Nothing answers at this address: there is no such feature here. */
  | 'missing'
  | 'signed-out'
  | 'not-found'
  /** Someone else changed the font first; nothing was written. */
  | 'changed'
  | 'unavailable';

export type AgentFontsResult<T> = { ok: true; value: T } | { ok: false; reason: AgentFontsFailure };

export interface AgentFontsClient {
  list: () => Promise<AgentFontsResult<AgentFontSummary[]>>;
  open: (id: string) => Promise<AgentFontsResult<{ revision: number; draft: AgentDraft }>>;
  /** Writes `draft` only if the font is still at `revision`; answers with the new one. */
  replace: (id: string, revision: number, draft: AgentDraft) => Promise<AgentFontsResult<{ revision: number }>>;
}

const FAILURES: Record<number, AgentFontsFailure> = { 401: 'signed-out', 404: 'not-found', 409: 'changed' };

async function ask<T>(path: string, read: (body: any) => T, init?: RequestInit): Promise<AgentFontsResult<T>> {
  try {
    const res = await fetch(PATH + path, { cache: 'no-store', ...init });
    // A static host answers with its page, or with its own error page.
    if (!res.headers.get('Content-Type')?.includes('application/json')) {
      return { ok: false, reason: res.status >= 500 ? 'unavailable' : 'missing' };
    }
    if (!res.ok) return { ok: false, reason: FAILURES[res.status] ?? 'unavailable' };
    return { ok: true, value: read(await res.json()) };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export const agentFontsClient: AgentFontsClient = {
  list: () =>
    ask('', (body) =>
      body.fonts.map((f: any) => ({ id: f.id, family: f.family, revision: f.revision, secondsAgo: f.seconds_ago }))
    ),
  open: (id) => ask(`/${id}`, ({ revision, draft }) => ({ revision, draft })),
  replace: (id, revision, draft) =>
    ask(`/${id}`, (body) => ({ revision: body.revision }), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision, draft }),
    }),
};
