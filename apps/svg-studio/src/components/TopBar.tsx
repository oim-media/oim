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
  Terminal,
  Upload,
  Image as ImageIcon,
  Send,
  FilePlus2,
  Crop,
  Sun,
  Moon,
} from 'lucide-react';
import type { AuditReport } from '../types/oim';
import type { UiTheme } from '../engine/theme';
import { SUPPORTED_UI_LOCALES, UI_COPY, type UiLocale } from '../engine/uiLocale';

interface TopBarProps {
  isPluginMode: boolean;
  loadedLayerId?: string | null;
  uiTheme: UiTheme;
  onToggleTheme: () => void;
  uiLocale: UiLocale;
  onLocaleChange: (locale: UiLocale) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenNewDocument: () => void;
  onImportSvgFile: (file: File) => void;
  onNormalizeCanonical: () => void;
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
  uiLocale,
  onLocaleChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenNewDocument,
  onImportSvgFile,
  onNormalizeCanonical,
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
        <div
          aria-hidden="true"
          className="w-6 h-6 rounded-md bg-[var(--ui-accent)] text-[var(--ui-accent-fg)] flex items-center justify-center shrink-0"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <polygon
              points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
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

        <button
          type="button"
          data-testid="topbar-canonical-btn"
          onClick={onNormalizeCanonical}
          title={
            uiLocale === 'en'
              ? 'Normalize viewBox to integers 0 0 W H and bake transforms'
              : 'Normalizar viewBox a enteros 0 0 W H y hornear transformaciones'
          }
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-hover)] text-[var(--ui-fg-secondary)] hover:text-[var(--ui-fg)] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Crop className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t.canonical}</span>
        </button>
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
