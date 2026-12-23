/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { version } from '../../package.json';
import type { StudioStrings } from '../i18n';

/** Filled in by vite.config.ts. */
declare const __REFERENCE_FONTS__: string[];

export function AboutDialog({ strings, onClose }: { strings: StudioStrings; onClose: () => void }) {
  const t = strings.about;
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const links = [
    ['https://github.com/oim-media/oim/tree/main/apps/font-studio', t.source],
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
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) ev.currentTarget.close();
      }}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-[460px] overflow-y-auto rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[13.5px] leading-relaxed text-[var(--ui-fg-secondary)] shadow-xl backdrop:bg-black/40"
    >
      <div className="space-y-3 p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <h2 id="about-dialog-title" className="text-[16px] font-semibold text-[var(--ui-fg)]">
            {t.title}
          </h2>
          <button
            type="button"
            aria-label={strings.close}
            onClick={() => ref.current?.close()}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--ui-fg-muted)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-fg)] sm:h-8 sm:w-8"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p>
          <strong className="font-semibold text-[var(--ui-fg)]">
            {strings.appName} {version}
          </strong>
          {'. '}
          {t.intro}
        </p>
        <p>{t.yourFonts}</p>
        <ul className="flex flex-wrap gap-x-5">
          {links.map(([href, label]) => (
            <li key={href}>
              <a
                href={href}
                target="_blank"
                rel="noopener"
                className="inline-flex min-h-11 items-center font-medium text-[var(--ui-fg)] underline underline-offset-2 sm:min-h-8"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 font-medium text-[var(--ui-fg)] sm:min-h-8 sm:py-1">
            {t.comparedWith(__REFERENCE_FONTS__.length)}
          </summary>
          <p className="pt-1">{__REFERENCE_FONTS__.join(', ')}</p>
        </details>
      </div>
    </dialog>
  );
}
