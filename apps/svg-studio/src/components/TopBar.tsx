/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  Undo2,
  Redo2,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Download,
  Upload,
  Send,
  FilePlus2,
  Info,
  Sun,
  Moon,
} from 'lucide-react';
import { aboutTitle } from './AboutDialog';
import type { AuditReport } from '../types/oim';
import type { UiTheme } from '../engine/theme';
import { SUPPORTED_UI_LOCALES, UI_COPY, type UiLocale } from '../engine/uiLocale';

interface TopBarProps {
  isPluginMode: boolean;
  loadedLayerId?: string | null;
  uiTheme: UiTheme;
  onToggleTheme: () => void;
  onOpenAbout: () => void;
  uiLocale: UiLocale;
  onLocaleChange: (locale: UiLocale) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenNewDocument: () => void;
  onImportSvgFile: (file: File) => void;
  audit: AuditReport;
  onOpenExport: () => void;
  onPluginCommit: () => void;
  onSelectAuditTab: () => void;
}

export function TopBar({
  isPluginMode,
  loadedLayerId,
  uiTheme,
  onToggleTheme,
  onOpenAbout,
  uiLocale,
  onLocaleChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenNewDocument,
  onImportSvgFile,
  audit,
  onOpenExport,
  onPluginCommit,
  onSelectAuditTab,
}: TopBarProps) {
  const t = UI_COPY[uiLocale];

  const statusInfo =
    audit.status === 'green'
      ? {
          label: t.auditSafe,
          Icon: ShieldCheck,
        }
      : audit.status === 'amber'
        ? {
            label: t.auditWarn,
            Icon: AlertTriangle,
          }
        : {
            label: t.auditError,
            Icon: ShieldAlert,
          };

  const StatusIcon = statusInfo.Icon;

  return (
    <header className="h-12 shrink-0 bg-[var(--ui-surface)] border-b border-[var(--ui-border)] px-3.5 flex items-center justify-between gap-3 overflow-x-auto">
      {/* Zone 1: Brand wordmark */}
      <div className="flex items-center gap-2 shrink-0">
        <svg width="22" height="22" viewBox="0 0 256 256" aria-hidden="true" className="shrink-0 text-[var(--ui-fg)]">
          <g fill="currentColor">
            <path
              fillRule="evenodd"
              d="M84 15H172A69 69 0 0 1 241 84V172A69 69 0 0 1 172 241H84A69 69 0 0 1 15 172V84A69 69 0 0 1 84 15ZM84 33H172A51 51 0 0 1 223 84V172A51 51 0 0 1 172 223H84A51 51 0 0 1 33 172V84A51 51 0 0 1 84 33Z"
            />
            <path fill="none" stroke="currentColor" strokeWidth="18" d="M84 172C84 110 172 146 172 84" />
            <rect x="64" y="152" width="40" height="40" rx="8" />
            <rect x="152" y="64" width="40" height="40" rx="8" />
          </g>
        </svg>
        <span className="text-[14px] font-bold tracking-tight text-[var(--ui-fg)] whitespace-nowrap">
          OIM SVG Studio
        </span>
      </div>

      {/* Zone 2: Document History & Quick Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded-md p-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={`${t.undo} (Ctrl+Z)`}
            aria-label={t.undo}
            className="p-1.5 rounded text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] hover:bg-[var(--ui-surface)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title={`${t.redo} (Ctrl+Shift+Z)`}
            aria-label={t.redo}
            className="p-1.5 rounded text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] hover:bg-[var(--ui-surface)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          data-testid="topbar-new-doc-btn"
          onClick={onOpenNewDocument}
          title={`${t.newDoc} SVG (Ctrl+Alt+N)`}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-hover)] text-[var(--ui-fg)] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FilePlus2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t.newDoc}</span>
        </button>

        <label
          title={
            uiLocale === 'en'
              ? 'Import external .svg file and sanitize into editable layers'
              : 'Importar archivo .svg externo y sanitizarlo en capas editables'
          }
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-hover)] text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t.importSvg}</span>
          <input
            type="file"
            accept=".svg,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportSvgFile(f);
              e.target.value = '';
            }}
          />
        </label>

      </div>

      {/* Zone 3: Audit Status + EN/ES Locale + Theme Switch + Bridge + Primary Action */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onSelectAuditTab}
          title={t.auditTitle}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] hover:bg-[var(--ui-hover)] text-[var(--ui-fg)] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{statusInfo.label}</span>
          <span className="tabular-nums font-semibold text-[var(--ui-fg-secondary)]">
            {audit.score}/100
          </span>
        </button>

        {/* Simple EN / ES UI Language Selector */}
        <div
          role="group"
          aria-label={uiLocale === 'en' ? 'Interface language' : 'Idioma de la interfaz'}
          data-testid="ui-locale-selector"
          className="flex items-center bg-[var(--ui-surface-muted)] border border-[var(--ui-border)] rounded-md p-0.5 shrink-0"
        >
          {SUPPORTED_UI_LOCALES.map((loc) => {
            const active = uiLocale === loc;
            return (
              <button
                key={loc}
                type="button"
                data-testid={`ui-locale-${loc}`}
                aria-pressed={active}
                onClick={() => onLocaleChange(loc)}
                className={`px-1.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-fg)]'
                    : 'text-[var(--ui-fg-muted)] hover:text-[var(--ui-fg)]'
                }`}
              >
                {loc.toUpperCase()}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="theme-toggle-btn"
          onClick={onToggleTheme}
          aria-label={uiTheme === 'dark' ? t.themeToLightAria : t.themeToDarkAria}
          title={uiTheme === 'dark' ? t.themeToLightAria : t.themeToDarkAria}
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-hover)] text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {uiTheme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.themeToLight}</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.themeToDark}</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenAbout}
          aria-label={aboutTitle(uiLocale)}
          title={aboutTitle(uiLocale)}
          className="p-2 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-hover)] text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] transition-colors shrink-0 cursor-pointer"
        >
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {isPluginMode ? (
          <button
            type="button"
            data-testid="topbar-plugin-commit-btn"
            onClick={onPluginCommit}
            title={
              loadedLayerId
                ? `Devolver capa "${loadedLayerId}" compatible con el player a OIM Studio`
                : 'Devolver SVG compatible con el player a OIM Studio'
            }
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
          >
            <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t.pluginCommit}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenExport}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] text-[var(--ui-accent-fg)] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent)]"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t.exportSvg}</span>
          </button>
        )}
      </div>
    </header>
  );
}
