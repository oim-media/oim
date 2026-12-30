/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useMemo, useState } from 'react';
import { glyphNameForCodepoint } from '@oim-media/font-studio';
import type { StudioDocument, WeightKey } from '../document';
import type { Locale, StudioStrings } from '../i18n';
import type { DocumentSummary } from '../storage';
import type { UiTheme } from '../theme';
import type { AgentFontsState } from '../useAgentFonts';
import { AboutDialog } from './AboutDialog';
import { AgentBar } from './AgentBar';
import { AgentPanel, stepLines } from './AgentPanel';
import { GlyphGrid } from './GlyphGrid';
import { ProofPanel } from './ProofPanel';
import { TopBar } from './TopBar';

export interface AgentFontViewProps {
  agents: AgentFontsState;
  theme: UiTheme;
  locale: Locale;
  strings: StudioStrings;
  proofSize: number;
  savedList: DocumentSummary[];
  aboutOpen: boolean;
  onAboutOpenChange: (open: boolean) => void;
  onProofSizeChange: (size: number) => void;
  onToggleTheme: () => void;
  onOpenCopy: (doc: StudioDocument) => Promise<void>;
  onSelectDocument: (id: string) => void;
  onCreateDocument: () => void;
  onOpenProjectFile: (file: File) => void;
}

const NO_ISSUES: never[] = [];

/** A font an agent is building, as it goes. Only to look at and undo: editing starts with a copy. */
export function AgentFontView({
  agents,
  theme,
  locale,
  strings,
  proofSize,
  savedList,
  aboutOpen,
  onAboutOpenChange,
  onProofSizeChange,
  onToggleTheme,
  onOpenCopy,
  onSelectDocument,
  onCreateDocument,
  onOpenProjectFile,
}: AgentFontViewProps) {
  const t = strings.agent;
  const { font, view, gone, notice, busy, undo, redo } = agents;
  const history = view?.history ?? null;
  const step = history?.present ?? null;
  const [weight, setWeight] = useState<WeightKey>(400);
  const [typed, setTyped] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    setWeight(400);
    setTyped(null);
    setCopyFailed(false);
  }, [view?.id]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (!(ev.metaKey || ev.ctrlKey) || document.querySelector('[aria-modal="true"]')) return;
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const key = ev.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      ev.preventDefault();
      if (key === 'y' || ev.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  const shownWeight = step?.document.weights[weight] ? weight : 400;
  const project = step?.document.weights[shownWeight] ?? null;
  const origins = step?.origins[shownWeight];
  const pending = useMemo(() => new Set(origins?.pending), [origins]);
  const undone = notice === 'undone';
  const changed = useMemo(() => {
    const c = undone ? null : step?.changes;
    return new Set(
      [...(c?.drawn ?? []), ...(c?.restyled ?? []), ...(c?.spaced ?? [])].map((ch) =>
        glyphNameForCodepoint(ch.codePointAt(0)!)
      )
    );
  }, [step, undone]);

  const canUndo = Boolean(history?.past.length) && !busy && !gone;
  const canRedo = Boolean(history?.future.length) && !busy && !gone;
  const signedOut = notice === 'signed-out';
  // Without a session nobody knows what the agent is doing.
  const working = Boolean(font?.working) && !gone && !signedOut;
  const lastLine = step?.changes ? stepLines(step, false, locale, strings)[0] : undefined;

  const openCopy = async () => {
    if (!step) return;
    try {
      await onOpenCopy(step.document);
      agents.close();
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--ui-bg)] text-[var(--ui-fg)]">
      <TopBar
        family={font?.family ?? step?.document.family ?? ''}
        activeWeight={shownWeight}
        hasBold={Boolean(step?.document.weights[700])}
        canUndo={canUndo}
        canRedo={canRedo}
        saveStatus="saved"
        saveError={null}
        savedLabel={gone ? '' : t.savedInAccount}
        savedList={savedList}
        activeDocId=""
        theme={theme}
        strings={strings}
        agentFonts={agents.fonts}
        activeAgentFontId={view?.id ?? null}
        onSelectAgentFont={agents.open}
        onSelectWeight={setWeight}
        onUndo={undo}
        onRedo={redo}
        onSelectDocument={onSelectDocument}
        onCreateDocument={onCreateDocument}
        onRenameFamily={() => {}}
        onDeleteDocument={() => {}}
        onSaveCopy={() => {}}
        onOpenProjectFile={onOpenProjectFile}
        onToggleTheme={onToggleTheme}
        onOpenAbout={() => onAboutOpenChange(true)}
        onJumpToWarnings={() => {}}
      />

      <AgentBar
        working={working}
        title={gone ? t.gone : signedOut ? t.notices['signed-out'] : working ? t.working : t.idle}
        detail={
          copyFailed
            ? t.copyFailed
            : signedOut
              ? undefined
              : notice
                ? t.notices[notice]
                : gone
                  ? undefined
                  : working
                    ? lastLine
                    : t.idleDetail
        }
        time={font && !gone && !notice && !copyFailed ? t.ago((Date.now() - font.changedAt) / 1000) : undefined}
        actions={[
          ...(signedOut ? [{ label: t.signIn, onClick: () => window.location.reload() }] : []),
          ...(step ? [{ label: t.openCopy, onClick: () => void openCopy() }] : []),
          ...(gone ? [{ label: t.backToMine, onClick: agents.close }] : []),
        ]}
      />

      {project && step && history ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <ProofPanel
              project={project}
              proofText={typed ?? step.document.proofText}
              proofSize={proofSize}
              strings={strings}
              pending={pending}
              onProofTextChange={setTyped}
              onProofSizeChange={onProofSizeChange}
            />
            <GlyphGrid
              project={project}
              issues={NO_ISSUES}
              highlightedGlyph={null}
              strings={strings}
              pending={pending}
              changed={changed}
            />
          </main>
          <AgentPanel
            project={project}
            origins={origins}
            steps={[...history.past, step]}
            canUndo={canUndo}
            locale={locale}
            strings={strings}
            onUndo={undo}
          />
        </div>
      ) : (
        <p className="flex flex-1 items-center justify-center text-[13.5px] text-[var(--ui-fg-muted)]">
          {notice === 'unreadable' || gone ? '' : t.loading}
        </p>
      )}

      {aboutOpen && <AboutDialog strings={strings} onClose={() => onAboutOpenChange(false)} />}
    </div>
  );
}
