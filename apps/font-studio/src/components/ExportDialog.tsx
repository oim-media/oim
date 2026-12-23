/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { LicenseChoice } from '@oim-media/font-studio';
import {
  MAX_AUTHOR_LENGTH,
  MAX_FAMILY_NAME_LENGTH,
  type StudioDocument,
} from '../document';
import type { ExportFamilyInput, ExportFamilyResult, ExportReviewNotice } from '../export-pipeline';
import { translateExportFailure, type StudioStrings } from '../i18n';

export interface ExportDialogProps {
  doc: StudioDocument;
  strings: StudioStrings;
  onClose: () => void;
  onUpdateMeta: (patch: { family?: string; author?: string; license?: LicenseChoice | null }) => void;
  onRunExport: (input: ExportFamilyInput) => Promise<ExportFamilyResult>;
  onDownloadZip: (bytes: Uint8Array, fileName: string) => void;
}

const LICENSE_OPTIONS: Array<{
  id: LicenseChoice;
  titleKey: 'licensePrivateTitle' | 'licenseOflTitle' | 'licenseCc0Title';
  descKey: 'licensePrivateDesc' | 'licenseOflDesc' | 'licenseCc0Desc';
}> = [
  { id: 'private', titleKey: 'licensePrivateTitle', descKey: 'licensePrivateDesc' },
  { id: 'OFL-1.1', titleKey: 'licenseOflTitle', descKey: 'licenseOflDesc' },
  { id: 'CC0-1.0', titleKey: 'licenseCc0Title', descKey: 'licenseCc0Desc' },
];

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Screen 4: single compact export modal with focus trap, focus restoration on close,
 * low-viewport scrolling (390x600 / 320x568), explicit license choice, and ZIP download.
 */
export function ExportDialog({
  doc,
  strings,
  onClose,
  onUpdateMeta,
  onRunExport,
  onDownloadZip,
}: ExportDialogProps) {
  const s = strings.exportDialog;
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [family, setFamily] = useState(doc.family);
  const [author, setAuthor] = useState(doc.author);
  const [license, setLicense] = useState<LicenseChoice | null>(doc.license);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successFile, setSuccessFile] = useState<string | null>(null);
  const [reviewMatches, setReviewMatches] = useState<ExportReviewNotice[]>([]);

  // Move focus into the dialog on open and restore it to the trigger when closed
  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    nameInputRef.current?.focus();
    return () => {
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, []);

  // Trap Tab inside the modal and close on Escape
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy) {
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key === 'Tab' && dialogRef.current) {
        const focusables = [
          ...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ].filter((el) => el.offsetParent !== null || el.tagName === 'INPUT' || el.tagName === 'BUTTON');
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (ev.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            ev.preventDefault();
            last.focus();
          }
        } else if (!active || active === last || !dialogRef.current.contains(active)) {
          ev.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuccessFile(null);
    setReviewMatches([]);

    if (!license) {
      setErrorMsg(s.errors.missingLicense);
      return;
    }
    if (license === 'OFL-1.1' && author.trim().length === 0) {
      setErrorMsg(s.errors.missingAuthor);
      return;
    }

    onUpdateMeta({ author, license });
    setBusy(true);
    try {
      const result = await onRunExport({
        family,
        author,
        license,
        regular: doc.weights[400],
        ...(doc.weights[700] ? { bold: doc.weights[700] } : {}),
      });
      if (!result.ok) {
        setErrorMsg(translateExportFailure(result, strings));
        return;
      }
      if (family.trim() && family.trim() !== doc.family) {
        onUpdateMeta({ family: family.trim(), author, license });
      }
      setReviewMatches(result.reviewMatches);
      setSuccessFile(result.fileName);
      onDownloadZip(result.zipBytes, result.fileName);
    } catch {
      setErrorMsg(s.errors.exportFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-3 sm:items-center sm:p-4"
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-dialog-title"
        className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-[460px] overflow-y-auto rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 shadow-xl sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="export-dialog-title" className="text-[16px] font-semibold text-[var(--ui-fg)]">
            {s.title}
          </h2>
          <button
            type="button"
            disabled={busy}
            aria-label={strings.close}
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--ui-fg-muted)] hover:bg-[var(--ui-hover)] hover:text-[var(--ui-fg)] disabled:opacity-40 sm:h-8 sm:w-8"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(ev) => void handleSubmit(ev)} className="space-y-4">
          {/* Font family name */}
          <label className="block space-y-1">
            <span className="block text-[12.5px] font-medium text-[var(--ui-fg-secondary)]">
              {s.nameLabel}
            </span>
            <input
              ref={nameInputRef}
              type="text"
              maxLength={MAX_FAMILY_NAME_LENGTH}
              aria-label={s.nameLabel}
              value={family}
              disabled={busy}
              onChange={(e) => {
                setFamily(e.target.value);
                setErrorMsg(null);
              }}
              className="h-11 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 text-[13.5px] text-[var(--ui-fg)] outline-none focus:border-[var(--ui-fg)] disabled:opacity-60 sm:h-9"
            />
          </label>

          {/* Author */}
          <label className="block space-y-1">
            <span className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-[var(--ui-fg-secondary)]">
              <span>{s.authorLabel}</span>
              {license === 'OFL-1.1' && (
                <span className="text-[11.5px] font-normal text-[var(--ui-fg-muted)]">
                  {s.authorRequiredForOfl}
                </span>
              )}
            </span>
            <input
              type="text"
              maxLength={MAX_AUTHOR_LENGTH}
              aria-label={s.authorLabel}
              placeholder={s.authorPlaceholder}
              value={author}
              disabled={busy}
              onChange={(e) => {
                setAuthor(e.target.value);
                setErrorMsg(null);
              }}
              className="h-11 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 text-[13.5px] text-[var(--ui-fg)] outline-none placeholder:text-[var(--ui-fg-muted)] focus:border-[var(--ui-fg)] disabled:opacity-60 sm:h-9"
            />
          </label>

          {/* Explicit license choice (no pre-selected default) */}
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="mb-1 text-[12.5px] font-medium text-[var(--ui-fg-secondary)]">
              {s.licenseLabel}
            </legend>
            {LICENSE_OPTIONS.map((opt) => {
              const checked = license === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 transition-colors ${
                    checked
                      ? 'border-[var(--ui-fg)] bg-[var(--ui-surface-subtle)]'
                      : 'border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-hover)]'
                  }`}
                >
                  <input
                    type="radio"
                    name="export-license"
                    value={opt.id}
                    checked={checked}
                    onChange={() => {
                      setLicense(opt.id);
                      setErrorMsg(null);
                    }}
                    className="mt-0.5 accent-[var(--ui-fg)]"
                  />
                  <span className="block">
                    <span className="block text-[13px] font-medium text-[var(--ui-fg)]">
                      {s[opt.titleKey]}
                    </span>
                    <span className="block text-[12px] text-[var(--ui-fg-muted)]">
                      {s[opt.descKey]}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          {/* Included weights + legal/similarity disclaimer */}
          <div className="space-y-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 text-[12px] leading-relaxed text-[var(--ui-fg-muted)]">
            <p className="text-[var(--ui-fg-secondary)]">
              {s.weightsIncluded(Boolean(doc.weights[700]))}
            </p>
            <p>{s.similarityDisclaimer}</p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--ui-error-border)] bg-[var(--ui-error-bg)] p-3 text-[12.5px] text-[var(--ui-error-fg)]"
            >
              {errorMsg}
            </div>
          )}

          {reviewMatches.length > 0 && (
            <div
              role="status"
              className="rounded-lg border border-[var(--ui-warn-border)] bg-[var(--ui-warn-bg)] p-3 text-[12.5px] text-[var(--ui-warn-fg)]"
            >
              {reviewMatches.map((m) => (
                <p key={`${m.weight}-${m.matchedFont}`}>{s.reviewWarning(m.matchedFont)}</p>
              ))}
            </div>
          )}

          {successFile && (
            <div
              role="status"
              className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface-subtle)] p-3 text-[12.5px] font-medium text-[var(--ui-fg)]"
            >
              {s.successTitle(successFile)}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="h-11 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3.5 text-[13px] font-medium text-[var(--ui-fg)] hover:bg-[var(--ui-hover)] disabled:opacity-40 sm:h-9"
            >
              {strings.close}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-11 items-center rounded-lg bg-[var(--ui-accent)] px-4 text-[13px] font-semibold text-[var(--ui-accent-fg)] hover:opacity-90 disabled:opacity-50 sm:h-9"
            >
              {busy ? s.submittingButton : s.submitButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
