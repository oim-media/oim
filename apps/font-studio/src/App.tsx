/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ControlsPanel } from './components/ControlsPanel';
import { AgentFontView } from './components/AgentFontView';
import { AgentBar } from './components/AgentBar';
import { AboutDialog } from './components/AboutDialog';
import { ExportDialog } from './components/ExportDialog';
import { GlyphEditorView } from './components/GlyphEditorView';
import { GlyphGrid } from './components/GlyphGrid';
import { ProofPanel } from './components/ProofPanel';
import { TopBar } from './components/TopBar';
import { slugifyFontName } from './document';
import { detectLocale, getStrings, type Locale } from './i18n';
import {
  MAX_PROJECT_FILE_BYTES,
  ProjectFileError,
  serializeStudioDocument,
} from './project-file';
import {
  applyThemeToDocument,
  crossfade,
  persistTheme,
  prefersReducedMotion,
  readInitialTheme,
  toggleUiTheme,
  type UiTheme,
} from './theme';
import type { AgentFontsClient } from './agent-fonts-client';
import { useAgentFonts } from './useAgentFonts';
import { useStudioState, type StudioStateOptions } from './useStudioState';

export interface AppProps extends Omit<StudioStateOptions, 'undoKeysPausedRef'> {
  agentFontsClient?: AgentFontsClient;
  locale?: Locale;
  initialTheme?: UiTheme;
  /** Optional download interceptor for tests; defaults to browser Blob download. */
  onDownloadFile?: (data: Uint8Array | string, fileName: string, mimeType: string) => void;
}

function triggerBrowserDownload(data: Uint8Array | string, fileName: string, mimeType: string) {
  const parts: BlobPart[] =
    typeof data === 'string'
      ? [data]
      : [data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer];
  const blob = new Blob(parts, { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App({
  locale: localeProp,
  initialTheme,
  onDownloadFile,
  agentFontsClient,
  ...stateOptions
}: AppProps) {
  const locale = localeProp ?? detectLocale();
  const strings = useMemo(() => getStrings(locale), [locale]);
  const [theme, setTheme] = useState<UiTheme>(() => initialTheme ?? readInitialTheme());
  const [proofSize, setProofSize] = useState(132);
  const [highlightedGlyph, setHighlightedGlyph] = useState<string | null>(null);
  const [editingGlyph, setEditingGlyph] = useState<string | null>(null);
  const [mobileNotice, setMobileNotice] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const warningsRef = useRef<HTMLDivElement | null>(null);

  const undoKeysPausedRef = useRef(false);
  const studio = useStudioState({ ...stateOptions, undoKeysPausedRef });
  const agents = useAgentFonts({ client: agentFontsClient, run: studio.runApart });
  undoKeysPausedRef.current = agents.view !== null;
  const deferredGridProject = useDeferredValue(studio.activeProject);
  const downloadFile = onDownloadFile ?? triggerBrowserDownload;

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const handleToggleTheme = () => {
    setTheme((cur) => {
      const next = toggleUiTheme(cur);
      persistTheme(next);
      return next;
    });
  };

  useEffect(() => {
    if (editingGlyph && studio.activeProject && !studio.activeProject.glyphs[editingGlyph]) {
      setEditingGlyph(null);
    }
  }, [editingGlyph, studio.activeProject]);

  const handleOpenGlyph = (glyphName: string) => {
    setHighlightedGlyph(glyphName);
    if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 768) {
      setMobileNotice(strings.editor.desktopOnlyNotice);
      return;
    }
    setMobileNotice(null);
    crossfade(() => setEditingGlyph(glyphName));
  };

  const handleSaveCopy = () => {
    if (!studio.doc) return;
    setFileError(null);
    const json = serializeStudioDocument({ ...studio.doc, proofText: studio.proofText });
    const fileName = `${slugifyFontName(studio.doc.family)}.fontstudio.json`;
    downloadFile(json, fileName, 'application/json');
  };

  const handleOpenProjectFile = async (file: File) => {
    setFileError(null);
    if (file.size > MAX_PROJECT_FILE_BYTES) {
      setFileError(strings.projectFileErrors['too-large']);
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      await studio.onImportProjectBytes(new Uint8Array(buf));
      setEditingGlyph(null);
    } catch (err) {
      if (err instanceof ProjectFileError) {
        setFileError(strings.projectFileErrors[err.code]);
      } else {
        setFileError(strings.projectFileErrors.malformed);
      }
    }
  };

  if (!studio.doc || !studio.activeProject) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-[var(--ui-bg)] px-6 text-[var(--ui-fg)]">
        {studio.engineError ? (
          <div
            role="alert"
            className="max-w-sm rounded-xl border border-[var(--ui-error-border)] bg-[var(--ui-error-bg)] p-4 text-center text-[13px] text-[var(--ui-error-fg)]"
          >
            <p className="font-semibold">{strings.workerFailedTitle}</p>
            <button
              type="button"
              onClick={studio.onRetryBoot}
              className="mt-3 rounded-lg border border-[var(--ui-error-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ui-error-fg)]"
            >
              {strings.retryButton}
            </button>
          </div>
        ) : (
          <p className="text-[13.5px] text-[var(--ui-fg-muted)]">{strings.loadingFont}</p>
        )}
      </div>
    );
  }

  const closeDialogsAndShowAgentFont = (id: string) => {
    setEditingGlyph(null);
    setFileError(null);
    setExportOpen(false);
    agents.open(id);
  };

  if (agents.view) {
    return (
      <AgentFontView
        agents={agents}
        theme={theme}
        locale={locale}
        strings={strings}
        proofSize={proofSize}
        savedList={studio.savedList}
        aboutOpen={aboutOpen}
        onAboutOpenChange={setAboutOpen}
        onProofSizeChange={setProofSize}
        onToggleTheme={handleToggleTheme}
        onOpenCopy={studio.onOpenCopy}
        onSelectDocument={(id) => {
          void studio.onSelectDocument(id);
          agents.close();
        }}
        onCreateDocument={() => {
          studio.onCreateDocument();
          agents.close();
        }}
        onOpenProjectFile={(file) => {
          agents.close();
          void handleOpenProjectFile(file);
        }}
      />
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--ui-bg)] text-[var(--ui-fg)]">
      <TopBar
        family={studio.doc.family}
        activeWeight={studio.activeWeight}
        hasBold={Boolean(studio.doc.weights[700])}
        canUndo={studio.canUndo}
        canRedo={studio.canRedo}
        saveStatus={studio.saveStatus}
        saveError={studio.saveError}
        warningCount={studio.allIssues.length}
        savedList={studio.savedList}
        activeDocId={studio.doc.id}
        theme={theme}
        strings={strings}
        onSelectWeight={studio.onSelectWeight}
        onUndo={studio.onUndo}
        onRedo={studio.onRedo}
        onSelectDocument={(id) => {
          setEditingGlyph(null);
          setFileError(null);
          void studio.onSelectDocument(id);
        }}
        onCreateDocument={() => {
          setEditingGlyph(null);
          setFileError(null);
          studio.onCreateDocument();
        }}
        onRenameFamily={studio.onRenameFamily}
        onDeleteDocument={(id) => {
          setEditingGlyph(null);
          void studio.onDeleteDocument(id);
        }}
        onSaveCopy={handleSaveCopy}
        onOpenProjectFile={(file) => void handleOpenProjectFile(file)}
        onToggleTheme={handleToggleTheme}
        onOpenAbout={() => setAboutOpen(true)}
        onJumpToWarnings={() => {
          setEditingGlyph(null);
          warningsRef.current?.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          });
        }}
        onOpenExport={() => setExportOpen(true)}
        agentFonts={agents.fonts}
        onSelectAgentFont={closeDialogsAndShowAgentFont}
      />

      {agents.notice === 'signed-out' || agents.notice === 'not-found' ? (
        <AgentBar
          working={false}
          title={strings.agent.notices[agents.notice]}
          actions={
            agents.notice === 'signed-out'
              ? [{ label: strings.agent.signIn, onClick: () => window.location.reload() }]
              : [{ label: strings.close, onClick: agents.dismissNotice }]
          }
        />
      ) : (
        agents.elsewhere && (
          <AgentBar
            working
            title={strings.agent.elsewhere(agents.elsewhere.family)}
            time={strings.agent.ago((Date.now() - agents.elsewhere.changedAt) / 1000)}
            actions={[
              {
                label: strings.agent.view,
                onClick: () => closeDialogsAndShowAgentFont(agents.elsewhere!.id),
              },
            ]}
          />
        )
      )}

      {fileError && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-[var(--ui-error-border)] bg-[var(--ui-error-bg)] px-4 py-1.5 text-[12.5px] text-[var(--ui-error-fg)]"
        >
          <span>{fileError}</span>
          <button
            type="button"
            aria-label={strings.close}
            onClick={() => setFileError(null)}
            className="ml-3 flex h-11 w-11 items-center justify-center font-semibold hover:opacity-75 md:h-7 md:w-7"
          >
            ×
          </button>
        </div>
      )}

      {editingGlyph ? (
        <GlyphEditorView
          project={studio.activeProject}
          glyphName={editingGlyph}
          engineError={studio.engineError}
          strings={strings}
          onClose={() => crossfade(() => setEditingGlyph(null))}
          onSelectGlyph={(name) => setEditingGlyph(name)}
          onSaveGlyphContours={studio.onSaveGlyphContours}
          onSetSidebearings={studio.onSetSidebearings}
          onAutoSpaceGlyph={studio.onAutoSpaceGlyph}
          onResetGlyph={studio.onResetGlyph}
          onDetachGlyph={studio.onDetachGlyph}
        />
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <ProofPanel
              project={studio.activeProject}
              proofText={studio.proofText}
              proofSize={proofSize}
              strings={strings}
              onProofTextChange={studio.onProofTextChange}
              onProofSizeChange={setProofSize}
              onSetKerningPair={studio.onSetKerningPair}
              onAdjustKerningPair={studio.onAdjustKerningPair}
            />
            {mobileNotice && (
              <div
                role="status"
                className="flex items-center justify-between border-b border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] px-4 py-1 text-[12px] text-[var(--ui-fg-secondary)] md:hidden"
              >
                <span>{mobileNotice}</span>
                <button
                  type="button"
                  aria-label={strings.close}
                  onClick={() => setMobileNotice(null)}
                  className="ml-2 flex h-11 w-11 shrink-0 items-center justify-center font-medium text-[var(--ui-fg)]"
                >
                  ×
                </button>
              </div>
            )}
            <GlyphGrid
              project={deferredGridProject ?? studio.activeProject}
              issues={studio.allIssues}
              highlightedGlyph={highlightedGlyph}
              strings={strings}
              onSelectGlyph={handleOpenGlyph}
            />
          </main>

          <ControlsPanel
            project={studio.activeProject}
            displayParams={studio.displayParams}
            activeWeight={studio.activeWeight}
            issues={studio.allIssues}
            engineError={studio.engineError}
            handEditedCount={studio.handEditedCount}
            locale={locale}
            strings={strings}
            warningsRef={warningsRef}
            onSelectWeight={studio.onSelectWeight}
            onParamDragStart={studio.onParamDragStart}
            onParamInput={studio.onParamInput}
            onParamDragEnd={studio.onParamDragEnd}
            onParamCommitSingle={studio.onParamCommitSingle}
            onResetParams={studio.onResetParams}
            onViewGlyph={(name) => handleOpenGlyph(name)}
            onRetryWorker={studio.onRetryWorker}
          />
        </div>
      )}

      {aboutOpen && <AboutDialog strings={strings} onClose={() => setAboutOpen(false)} />}

      {exportOpen && (
        <ExportDialog
          doc={studio.doc}
          strings={strings}
          onClose={() => setExportOpen(false)}
          onUpdateMeta={studio.onUpdateExportMeta}
          onRunExport={studio.onExportFamily}
          onDownloadZip={(bytes, fileName) => downloadFile(bytes, fileName, 'application/zip')}
        />
      )}
    </div>
  );
}
