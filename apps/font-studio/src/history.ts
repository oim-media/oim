/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

export const MAX_HISTORY_STEPS = 50;

export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return { past: [], present: initial, future: [] };
}

/**
 * Push a new committed snapshot onto the undo stack (capped at 50 steps)
 * and clear the redo stack.
 */
export function pushHistory<T>(
  state: HistoryState<T>,
  nextPresent: T,
  maxSteps = MAX_HISTORY_STEPS
): HistoryState<T> {
  const nextPast = [...state.past, state.present];
  const trimmed =
    nextPast.length > maxSteps ? nextPast.slice(nextPast.length - maxSteps) : nextPast;
  return {
    past: trimmed,
    present: nextPresent,
    future: [],
  };
}

/**
 * Replace the live preview snapshot without recording an undo step (used while dragging sliders).
 */
export function replacePresent<T>(state: HistoryState<T>, nextPresent: T): HistoryState<T> {
  return {
    ...state,
    present: nextPresent,
  };
}

/**
 * Commit a finished drag/session: records `baselineBeforeDrag` as ONE undo step
 * and sets `finalPresent` as the new present state.
 */
export function commitFromBaseline<T>(
  state: HistoryState<T>,
  baselineBeforeDrag: T,
  finalPresent: T,
  maxSteps = MAX_HISTORY_STEPS
): HistoryState<T> {
  const nextPast = [...state.past, baselineBeforeDrag];
  const trimmed =
    nextPast.length > maxSteps ? nextPast.slice(nextPast.length - maxSteps) : nextPast;
  return {
    past: trimmed,
    present: finalPresent,
    future: [],
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}

export function canUndo<T>(state: HistoryState<T>): boolean {
  return state.past.length > 0;
}

export function canRedo<T>(state: HistoryState<T>): boolean {
  return state.future.length > 0;
}
