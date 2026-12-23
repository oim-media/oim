/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { version } from '../../package.json';
import type { UiLocale } from '../engine/uiLocale';

const COPY = {
  es: {
    title: 'Acerca de y licencias',
    intro: 'Editor vectorial gratuito de Xue Studios LLC, de código abierto con licencia Apache-2.0.',
    fonts:
      'Al dibujar texto, las fuentes se descargan de Google Fonts y de jsDelivr, que reciben tu dirección IP.',
    source: 'Código en GitHub',
    licenses: 'Licencias de terceros',
    terms: 'Términos',
    privacy: 'Privacidad',
    close: 'Cerrar',
  },
  en: {
    title: 'About and licences',
    intro: 'Free vector editor by Xue Studios LLC, open source under the Apache-2.0 licence.',
    fonts: 'When you draw text, fonts are downloaded from Google Fonts and jsDelivr, which receive your IP address.',
    source: 'Source on GitHub',
    licenses: 'Third-party licences',
    terms: 'Terms',
    privacy: 'Privacy',
    close: 'Close',
  },
};

export const aboutTitle = (locale: UiLocale) => COPY[locale].title;

export function AboutDialog({ uiLocale, onClose }: { uiLocale: UiLocale; onClose: () => void }) {
  const t = COPY[uiLocale];
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const links = [
    ['https://github.com/oim-media/oim/tree/main/apps/svg-studio', t.source],
    ['/licenses.txt', t.licenses],
    ['https://oim.media/terms', t.terms],
    ['https://oim.media/privacy', t.privacy],
  ];

  return (
    <dialog
      ref={ref}
      aria-modal="true"
      aria-labelledby="about-dialog-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-[460px] overflow-y-auto rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-xs leading-relaxed text-[var(--ui-fg-secondary)] shadow-lg backdrop:bg-black/40"
    >
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 id="about-dialog-title" className="text-sm font-bold tracking-tight text-[var(--ui-fg)]">
            {t.title}
          </h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            aria-label={t.close}
            className="p-1 rounded text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)] hover:bg-[var(--ui-active-bg)] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <p>
          <strong className="font-semibold text-[var(--ui-fg)]">OIM SVG Studio {version}</strong>
          {'. '}
          {t.intro}
        </p>
        <p>{t.fonts}</p>
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {links.map(([href, label]) => (
            <li key={href}>
              <a
                href={href}
                target="_blank"
                rel="noopener"
                className="inline-flex min-h-8 items-center font-medium text-[var(--ui-fg)] underline underline-offset-2"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
