/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ControlsPanel } from './components/ControlsPanel';
import { GlyphEditorView } from './components/GlyphEditorView';
import { GlyphGrid } from './components/GlyphGrid';
import { ProofPanel } from './components/ProofPanel';
import { TopBar } from './components/TopBar';
import { detectLocale, getStrings, type Locale } from './i18n';
import { useStudioState, type StudioStateOptions } from './useStudioState';

export interface AppProps extends StudioStateOptions {
  locale?: Locale;
}

export default function App({ locale: localeProp, ...stateOptions }: AppProps) {
  const locale = localeProp ?? detectLocale();
  const strings = useMemo(() => getStrings(locale), [locale]);
  const [proofSize, setProofSize] = useState(132);
  const [highlightedGlyph, setHighlightedGlyph] = useState<string | null>(null);
  const [editingGlyph, setEditingGlyph] = useState<string | null>(null);
  const [mobileNotice, setMobileNotice] = useState<string | null>(null);
  const warningsRef = useRef<HTMLDivElement | null>(null);

  const studio = useStudioState(stateOptions);

  // Close glyph editor if user switches to a document that doesn't contain that glyph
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
    setEditingGlyph(glyphName);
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
        strings={strings}
        onSelectWeight={studio.onSelectWeight}
        onUndo={studio.onUndo}
        onRedo={studio.onRedo}
        onSelectDocument={(id) => {
          setEditingGlyph(null);
          void studio.onSelectDocument(id);
        }}
        onCreateDocument={() => {
          setEditingGlyph(null);
          studio.onCreateDocument();
        }}
        onRenameFamily={studio.onRenameFamily}
        onDeleteDocument={(id) => {
          setEditingGlyph(null);
          void studio.onDeleteDocument(id);
        }}
        onJumpToWarnings={() => {
          setEditingGlyph(null);
          warningsRef.current?.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      {editingGlyph ? (
        <GlyphEditorView
          project={studio.activeProject}
          glyphName={editingGlyph}
          engineError={studio.engineError}
          strings={strings}
          onClose={() => setEditingGlyph(null)}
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
                className="flex items-center justify-between border-b border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] px-4 py-2 text-[12px] text-[var(--ui-fg-secondary)] md:hidden"
              >
                <span>{mobileNotice}</span>
                <button
                  type="button"
                  onClick={() => setMobileNotice(null)}
                  className="ml-2 font-medium text-[var(--ui-fg)]"
                >
                  ×
                </button>
              </div>
            )}
            <GlyphGrid
              project={studio.activeProject}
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
    </div>
  );
}
