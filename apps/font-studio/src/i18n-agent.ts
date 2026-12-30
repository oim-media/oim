/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { AgentChanges } from './agent-draft';
import type { AgentNotice } from './useAgentFonts';

/** Above this many letters, a step says how many and not which. */
const MAX_NAMED = 6;

type ParamName = (key: AgentChanges['params'][number]['key']) => string;
type ParamValue = (key: AgentChanges['params'][number]['key'], value: number) => string;

export interface AgentStrings {
  agent: {
    menuTitle: string;
    workingNow: string;
    working: string;
    idle: string;
    idleDetail: string;
    elsewhere: (family: string) => string;
    view: string;
    ago: (seconds: number) => string;
    savedInAccount: string;
    openCopy: string;
    copyFailed: string;
    logTitle: string;
    undoStep: string;
    madeCount: (made: number, total: number) => string;
    followers: (letters: string[]) => string;
    pendingNote: string;
    asOpened: string;
    started: string;
    settingsNote: string;
    loading: string;
    gone: string;
    backToMine: string;
    signIn: string;
    notices: Record<AgentNotice, string>;
    /** One sentence per kind of change. */
    describe: (changes: AgentChanges, name: ParamName, value: ParamValue) => string[];
  };
}

const listOf = (locale: 'es' | 'en') => {
  const format = new Intl.ListFormat(locale, { type: 'conjunction' });
  return (letters: string[]) =>
    letters.length > MAX_NAMED
      ? `${letters.length} ${locale === 'es' ? 'letras' : 'letters'}`
      : format.format(letters);
};
const es = listOf('es');
const en = listOf('en');

function agoIn(locale: 'es' | 'en', seconds: number): string {
  const format = new Intl.RelativeTimeFormat(locale, { style: 'short' });
  if (seconds < 60) return format.format(-Math.max(1, Math.round(seconds)), 'second');
  if (seconds < 3600) return format.format(-Math.floor(seconds / 60), 'minute');
  if (seconds < 86_400) return format.format(-Math.floor(seconds / 3600), 'hour');
  return format.format(-Math.floor(seconds / 86_400), 'day');
}

function describeWith(
  words: { drawn: string; restyled: string; spaced: string; removed: string; details: string; to: string },
  list: (letters: string[]) => string
): AgentStrings['agent']['describe'] {
  return (c, name, value) => [
    ...(['drawn', 'restyled', 'spaced', 'removed'] as const)
      .filter((kind) => c[kind].length > 0)
      .map((kind) => `${words[kind]} ${list(c[kind])}`),
    ...c.params.map((p) => `${name(p.key)}: ${value(p.key, p.from)} ${words.to} ${value(p.key, p.to)}`),
    ...(c.details ? [words.details] : []),
  ];
}

export const ES_AGENT_STRINGS: AgentStrings = {
  agent: {
    menuTitle: 'De tus agentes',
    workingNow: 'Trabajando ahora',
    working: 'Un agente está trabajando',
    idle: 'El agente no está trabajando ahora',
    idleDetail: 'Último cambio:',
    elsewhere: (family) => `Un agente está creando «${family}»`,
    view: 'Ver',
    ago: (seconds) => agoIn('es', seconds),
    savedInAccount: 'Guardada en tu cuenta',
    openCopy: 'Abrir una copia para editar',
    copyFailed: 'No se pudo abrir la copia.',
    logTitle: 'Lo que hizo el agente',
    undoStep: 'Deshacer',
    madeCount: (made, total) => `${made} de ${total} letras y números hechos`,
    followers: (letters) =>
      letters.length === 1 ? `${letters[0]} sale de una de ellas.` : `${es(letters)} salen de ellas.`,
    pendingNote: 'Los atenuados aún no están hechos: por ahora salen de los ajustes.',
    asOpened: 'Así estaba cuando la abriste',
    started: 'Empezó la fuente',
    settingsNote: 'Los mueve el agente. Para cambiarlos tú, abre una copia.',
    loading: 'Abriendo la fuente del agente…',
    gone: 'Esta fuente ya no está en tu cuenta',
    backToMine: 'Volver a mis fuentes',
    signIn: 'Iniciar sesión',
    notices: {
      'signed-out': 'Tu sesión terminó. Inicia sesión para ver las fuentes de tus agentes.',
      'not-found': 'Esa fuente no está en tu cuenta. Puede que se borrara, o que sea de otra cuenta.',
      changed: 'El agente cambió la fuente justo antes, así que no se deshizo nada.',
      undone: 'Deshiciste el último cambio. El agente sigue desde aquí.',
      unreadable: 'Esta versión de Font Studio no puede mostrar el último cambio. Recarga la página.',
      unavailable: 'No se pudo conectar. Se vuelve a intentar solo.',
      'undo-failed': 'No se pudo hacer. Vuelve a intentarlo.',
    },
    describe: describeWith(
      {
        drawn: 'Dibujó',
        restyled: 'Dio otro estilo a',
        spaced: 'Cambió el espacio de',
        removed: 'Quitó',
        details: 'Cambió los datos de la fuente',
        to: 'a',
      },
      es
    ),
  },
};

export const EN_AGENT_STRINGS: AgentStrings = {
  agent: {
    menuTitle: 'From your agents',
    workingNow: 'Working now',
    working: 'An agent is working',
    idle: 'The agent is not working now',
    idleDetail: 'Last change:',
    elsewhere: (family) => `An agent is making “${family}”`,
    view: 'View',
    ago: (seconds) => agoIn('en', seconds),
    savedInAccount: 'Saved in your account',
    openCopy: 'Open a copy to edit',
    copyFailed: 'The copy could not be opened.',
    logTitle: 'What the agent did',
    undoStep: 'Undo',
    madeCount: (made, total) => `${made} of ${total} letters and figures made`,
    followers: (letters) =>
      letters.length === 1 ? `${letters[0]} is built from one of them.` : `${en(letters)} are built from them.`,
    pendingNote: 'The dimmed ones are not made yet: for now they come from the settings.',
    asOpened: 'As it was when you opened it',
    started: 'Started the font',
    settingsNote: 'The agent moves these. To change them yourself, open a copy.',
    loading: "Opening the agent's font…",
    gone: 'This font is no longer in your account',
    backToMine: 'Back to my fonts',
    signIn: 'Sign in',
    notices: {
      'signed-out': "Your session ended. Sign in to see your agents' fonts.",
      'not-found': 'That font is not in your account. It may have been deleted, or belong to another account.',
      changed: 'The agent changed the font just before, so nothing was undone.',
      undone: 'You undid the last change. The agent continues from here.',
      unreadable: 'This version of Font Studio cannot show the last change. Reload the page.',
      unavailable: 'Could not connect. It will try again by itself.',
      'undo-failed': 'That did not work. Try again.',
    },
    describe: describeWith(
      {
        drawn: 'Drew',
        restyled: 'Restyled',
        spaced: 'Changed the spacing of',
        removed: 'Removed',
        details: "Changed the font's details",
        to: 'to',
      },
      en
    ),
  },
};
