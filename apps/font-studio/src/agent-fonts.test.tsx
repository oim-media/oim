/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignLetter } from '@oim-media/font-studio';
import App from './App';
import { compileAgentDraft, diffDrafts, startOf, type AgentDraft } from './agent-draft';
import { agentFontsClient, type AgentFontsClient, type AgentFontsFailure } from './agent-fonts-client';
import { createStudioDocument, unusedGlyphs } from './document';
import { executeEngineRequest } from './engine.worker';
import { getStrings } from './i18n';
import { parseStudioDocumentFile, serializeStudioDocument } from './project-file';
import { createMemoryStorage } from './storage';
import { AGENT_QUIET_MS, POLL_ACTIVE_MS, POLL_IDLE_MS } from './useAgentFonts';

const ID = '11111111-1111-4111-8111-111111111111';
const block = (w: number) => `M 60 0 L 60 700 L ${w} 700 L ${w} 0 Z`;
const drawn = (char: string, w = 460): DesignLetter => ({ char, source: { kind: 'drawn', d: block(w) } });
const draftOf = (letters: DesignLetter[], more: Partial<AgentDraft['design']> = {}): AgentDraft => ({
  design: { designVersion: 1, family: 'Malecon Redonda', charset: 'spanish', params: {}, capitalsOnly: true, letters, ...more },
  license: 'private',
  weights: [400],
});

/** The account's side: the agent writes with `write`, the page reads and undoes through `client`. */
function account(first?: AgentDraft) {
  const state = {
    draft: first ?? null,
    revision: 0,
    at: Date.now(),
    failure: null as AgentFontsFailure | null,
    lists: 0,
    /** Runs once, between the page asking to undo and the account answering. */
    beforeReplace: null as (() => void) | null,
  };
  const write = (draft: AgentDraft) => {
    state.draft = draft;
    state.revision += 1;
    state.at = Date.now();
  };
  const fail = () => (state.failure ? { ok: false as const, reason: state.failure } : null);
  const client: AgentFontsClient = {
    list: async () => {
      state.lists += 1;
      const font = state.draft && {
        id: ID,
        family: state.draft.design.family,
        revision: state.revision,
        secondsAgo: Math.round((Date.now() - state.at) / 1000),
      };
      return fail() ?? { ok: true, value: font ? [font] : [] };
    },
    open: async (id) =>
      fail() ??
      (state.draft && id === ID
        ? { ok: true, value: { revision: state.revision, draft: structuredClone(state.draft) } }
        : { ok: false, reason: 'not-found' }),
    replace: async (_id, revision, draft) => {
      state.beforeReplace?.();
      state.beforeReplace = null;
      if (revision !== state.revision) return { ok: false, reason: 'changed' };
      write(draft);
      return { ok: true, value: { revision: state.revision } };
    },
  };
  return { state, write, client };
}

const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const bar = () => within(screen.getByTestId('agent-bar'));
const glyphs = (attribute: string) =>
  [...document.querySelectorAll(`[data-${attribute}]`)].map((el) => el.getAttribute('data-glyph'));
const letters = (draft: AgentDraft | null) => draft!.design.letters.map((l) => l.char).join('');

async function start(client: AgentFontsClient, locale: 'es' | 'en' = 'es') {
  const doc = createStudioDocument({ family: 'Orilla 2' });
  const storage = createMemoryStorage([doc]);
  render(
    <App
      storage={storage}
      initialDocument={doc}
      locale={locale}
      autosaveDebounceMs={10}
      engineExecutor={async (req) => executeEngineRequest(req)}
      agentFontsClient={client}
    />
  );
  await tick(0);
  return storage;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('what a draft holds', () => {
  it('leaves the small letters of a font of capitals out of the warnings, and keeps its accents', () => {
    const project = compileAgentDraft(draftOf([drawn('A')])).document.weights[400];
    const unused = unusedGlyphs(project);
    expect(unused).toContain('b');
    for (const name of ['A', 'Aacute', '.notdef', ...(project.glyphs.Aacute!.components ?? []).map((c) => c.glyph)]) {
      expect(unused).not.toContain(name);
    }
  });

  it('tells the letters made, the ones built from them and the ones still to make', () => {
    const { document: doc, origins } = compileAgentDraft(draftOf([drawn('N'), drawn('A')]));
    const { made, followers, pending } = origins[400]!;
    expect(made.sort()).toEqual(['A', 'N']);
    expect(followers.sort()).toEqual(['Aacute', 'Ntilde']);
    expect(pending).toEqual(expect.arrayContaining(['B', 'zero', 'exclam']));
    expect(pending).not.toContain('a');
    expect(doc).toMatchObject({ family: 'Malecon Redonda', license: 'private', proofText: 'Malecon Redonda' });
  });

  it('gives a copy that can be saved and opened again, also of a joined script in two weights', () => {
    const draft = { ...draftOf([drawn('a'), drawn('n')], { capitalsOnly: false, joined: true }), weights: [400, 700] as (400 | 700)[] };
    const doc = compileAgentDraft(draft).document;
    expect(doc.weights[400].joined).toContain('a');
    expect(parseStudioDocumentFile(serializeStudioDocument(doc)).weights[700]?.weight).toBe(700);
  });

  it('says what changed, whatever the order the account gives the fields in', () => {
    const before = draftOf([drawn('H'), { char: 'o', source: { kind: 'generated', params: { serif: 1, slant: 2 } } }, drawn('Z')], { params: { contrast: 0.28 } });
    const after = draftOf(
      [{ ...drawn('H'), left: 5 }, { char: 'o', source: { params: { slant: 2, serif: 1 }, kind: 'generated' } }, drawn('N'), drawn('B')],
      { params: { contrast: 0.5 } }
    );
    const changes = diffDrafts(before, after);
    expect(changes).toEqual({
      drawn: ['B', 'N'], restyled: [], spaced: ['H'], removed: ['Z'], details: false,
      params: [{ key: 'contrast', from: 0.28, to: 0.5 }],
    });
    const say = (locale: 'es' | 'en') => getStrings(locale).agent.describe(changes, (k) => getStrings(locale).params[k], (_k, v) => String(v));
    expect(say('es')).toEqual(['Dibujó B y N', 'Cambió el espacio de H', 'Quitó Z', 'Contraste: 0.28 a 0.5']);
    expect(say('en')).toEqual(['Drew B and N', 'Changed the spacing of H', 'Removed Z', 'Contrast: 0.28 to 0.5']);
    expect(getStrings('es').agent.describe(startOf(draftOf([...'ABCDEFGH'].map((c) => drawn(c)))), String, String)).toEqual(['Dibujó 8 letras']);
  });
});

describe('without agents', () => {
  it.each([
    ['a static host', () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } })],
    ['a missing page', () => new Response('no', { status: 404, headers: { 'Content-Type': 'text/plain' } })],
  ])('asks once and shows nothing on %s', async (_name, answer) => {
    const asked = vi.fn(async () => answer());
    vi.stubGlobal('fetch', asked);
    await start(agentFontsClient);
    await tick(POLL_IDLE_MS * 5);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked.mock.calls[0]).toEqual(['/api/agent-fonts', { cache: 'no-store' }]);
    expect(screen.queryByTestId('agent-bar')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Orilla 2/ }));
    expect(screen.queryByText('De tus agentes')).toBeNull();
  });
});

describe('what the account answers', () => {
  const answer = (body: unknown, status = 200) => {
    const asked = vi.fn(async (_path: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } })
    );
    vi.stubGlobal('fetch', asked);
    return asked;
  };

  it('reads the list and a draft, and writes over a revision', async () => {
    const entry = { id: ID, family: 'Malecon', revision: 3, seconds_ago: 12 };
    answer({ fonts: [entry] });
    expect(await agentFontsClient.list()).toEqual({ ok: true, value: [{ id: ID, family: 'Malecon', revision: 3, secondsAgo: 12 }] });
    const draft = draftOf([drawn('H')]);
    answer({ ...entry, draft });
    expect(await agentFontsClient.open(ID)).toEqual({ ok: true, value: { revision: 3, draft } });
    const asked = answer({ ...entry, revision: 4 });
    expect(await agentFontsClient.replace(ID, 3, draft)).toEqual({ ok: true, value: { revision: 4 } });
    const [path, init] = asked.mock.calls[0];
    expect([path, init!.method, JSON.parse(init!.body as string)]).toEqual([`/api/agent-fonts/${ID}`, 'PUT', { revision: 3, draft }]);
  });

  it.each([[401, 'signed-out'], [404, 'not-found'], [409, 'changed'], [503, 'unavailable']])('%i means %s', async (status, reason) => {
    answer({ error: 'x' }, status);
    expect(await agentFontsClient.list()).toEqual({ ok: false, reason });
  });
});

describe('following an agent', () => {
  it('tells it from another font, opens it and shows each step as it lands', async () => {
    const { client, write } = account(draftOf([drawn('H'), drawn('A')]));
    await start(client);
    expect(bar().getByText('Un agente está creando «Malecon Redonda»')).toBeTruthy();
    fireEvent.click(bar().getByRole('button', { name: 'Ver' }));
    await waitFor(() => expect(screen.getByText('2 de 36 letras y números hechos')).toBeTruthy());
    expect(screen.getByText('Á sale de una de ellas.', { exact: false })).toBeTruthy();
    expect(glyphs('changed').sort()).toEqual(['A', 'H']);
    expect(window.location.search).toBe(`?draft=${ID}`);

    write(draftOf([drawn('H'), drawn('A'), drawn('B'), drawn('N')]));
    await tick(POLL_ACTIVE_MS);
    await waitFor(() => expect(bar().getByText('Dibujó B y N')).toBeTruthy());
    expect(bar().getByText('Un agente está trabajando')).toBeTruthy();
    expect(glyphs('changed').sort()).toEqual(['B', 'N']);
    // The proof line says the same as the grid: of «Malecon Redonda», only A and N are made.
    const proof = screen.getByRole('img', { name: 'Malecon Redonda' });
    expect(proof.querySelectorAll('path[opacity]')).toHaveLength(10);
    expect(glyphs('pending')).toContain('C');
    expect(glyphs('pending')).not.toContain('Ntilde');
    expect(screen.getByText('Á y Ñ salen de ellas.', { exact: false })).toBeTruthy();
  });

  it('stops saying it works when it goes quiet', async () => {
    const { client } = account(draftOf([drawn('H')]));
    await start(client, 'en');
    fireEvent.click(bar().getByRole('button', { name: 'View' }));
    await waitFor(() => expect(bar().getByText('An agent is working')).toBeTruthy());
    await tick(AGENT_QUIET_MS + POLL_ACTIVE_MS);
    expect(bar().getByText('The agent is not working now')).toBeTruthy();
    expect(bar().getByText(/3 min/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Malecon Redonda/ }));
    expect(screen.getByText('From your agents')).toBeTruthy();
    expect(screen.queryByText('Working now')).toBeNull();
  });

  it('undoes and redoes in the account, and does not take that for the agent at work', async () => {
    const { client, write, state } = account(draftOf([drawn('H')]));
    await start(client);
    fireEvent.click(bar().getByRole('button', { name: 'Ver' }));
    await waitFor(() => expect(screen.getByText(/1 de 36/)).toBeTruthy());
    write(draftOf([drawn('H'), drawn('B')]));
    await tick(POLL_ACTIVE_MS);
    await waitFor(() => expect(screen.getByText(/2 de 36/)).toBeTruthy());

    await tick(AGENT_QUIET_MS);
    fireEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: 'Deshacer' }));
    await tick(0);
    expect(letters(state.draft)).toBe('H');
    expect(screen.getByText(/1 de 36/)).toBeTruthy();
    await tick(POLL_ACTIVE_MS * 2);
    expect(bar().getByText('El agente no está trabajando ahora')).toBeTruthy();
    expect(bar().getByText(/Deshiciste el último cambio/)).toBeTruthy();

    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    await tick(0);
    expect(letters(state.draft)).toBe('HB');

    // The agent goes on from what is there.
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await tick(0);
    write(draftOf([drawn('H'), drawn('C')]));
    await tick(POLL_ACTIVE_MS);
    await waitFor(() => expect(bar().getByText('Dibujó C')).toBeTruthy());
    expect(bar().getByText('Un agente está trabajando')).toBeTruthy();
  });

  it('undoes nothing if the agent wrote just before, and shows what it wrote', async () => {
    const { client, write, state } = account(draftOf([drawn('H')]));
    await start(client);
    fireEvent.click(bar().getByRole('button', { name: 'Ver' }));
    await waitFor(() => expect(screen.getByText(/1 de 36/)).toBeTruthy());
    write(draftOf([drawn('H'), drawn('B')]));
    await tick(POLL_ACTIVE_MS);
    await waitFor(() => expect(screen.getByText(/2 de 36/)).toBeTruthy());

    state.beforeReplace = () => write(draftOf([drawn('H'), drawn('B'), drawn('C')]));
    fireEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: 'Deshacer' }));
    await tick(0);
    await waitFor(() => expect(screen.getByText(/3 de 36/)).toBeTruthy());
    expect(letters(state.draft)).toBe('HBC');
    expect(bar().getByText(/no se deshizo nada/)).toBeTruthy();
  });

  it('opens a copy to edit and leaves the draft alone', async () => {
    const { client, state } = account(draftOf([drawn('H')]));
    const storage = await start(client);
    fireEvent.click(bar().getByRole('button', { name: 'Ver' }));
    await waitFor(() => expect(screen.getByText(/1 de 36/)).toBeTruthy());
    fireEvent.click(bar().getByRole('button', { name: 'Abrir una copia para editar' }));
    await waitFor(() => expect(screen.getByLabelText('Grosor vertical')).toBeTruthy());
    expect((await storage.list()).map((d) => d.family).sort()).toEqual(['Malecon Redonda', 'Orilla 2']);
    expect(screen.getByText(/1 letra dibujada a mano/)).toBeTruthy();
    expect(state.revision).toBe(0);
    expect(window.location.search).toBe('');
  });

  it('opens the font of a link, and says so when it is not in the account', async () => {
    window.history.replaceState(null, '', `/?draft=${ID}`);
    await start(account(draftOf([drawn('H')])).client);
    await waitFor(() => expect(screen.getByText(/1 de 36/)).toBeTruthy());
    cleanup();
    window.history.replaceState(null, '', `/?draft=${ID}`);
    await start(account().client);
    expect(bar().getByText(/Esa fuente no está en tu cuenta/)).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('keeps the last version on screen when the draft goes or the session ends', async () => {
    const { client, state } = account(draftOf([drawn('H')]));
    window.history.replaceState(null, '', `/?draft=${ID}`);
    await start(client);
    await waitFor(() => expect(screen.getByText(/1 de 36/)).toBeTruthy());
    state.draft = null;
    await tick(POLL_ACTIVE_MS);
    expect(bar().getByText('Esta fuente ya no está en tu cuenta')).toBeTruthy();
    expect(screen.getByText(/1 de 36/)).toBeTruthy();
    state.failure = 'signed-out';
    await tick(POLL_ACTIVE_MS);
    expect(bar().getByRole('button', { name: 'Iniciar sesión' })).toBeTruthy();
    const { lists } = state;
    await tick(POLL_IDLE_MS * 3);
    expect(state.lists).toBe(lists);
  });

  it('does not say that the agent is working once the session ends', async () => {
    const { client, state } = account(draftOf([drawn('H')]));
    window.history.replaceState(null, '', `/?draft=${ID}`);
    await start(client);
    await waitFor(() => expect(bar().getByText('Un agente está trabajando')).toBeTruthy());
    state.failure = 'signed-out';
    await tick(POLL_ACTIVE_MS);
    expect(bar().getByText(/Tu sesión terminó/)).toBeTruthy();
    expect(bar().queryByText('Un agente está trabajando')).toBeNull();
    expect(bar().queryByText(/hace/)).toBeNull();
  });

  it('keeps what it shows if it cannot read a later step', async () => {
    const { client, write } = account(draftOf([drawn('H')]));
    await start(client);
    fireEvent.click(bar().getByRole('button', { name: 'Ver' }));
    await waitFor(() => expect(screen.getByText(/1 de 36/)).toBeTruthy());
    write(draftOf([{ char: 'H', source: { kind: 'stroke' } } as unknown as DesignLetter]));
    await tick(POLL_ACTIVE_MS);
    expect(bar().getByText(/no puede mostrar el último cambio/)).toBeTruthy();
    expect(screen.getByText(/1 de 36/)).toBeTruthy();
  });
});
