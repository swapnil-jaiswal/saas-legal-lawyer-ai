// Unfinished typing survives a change of screen (decision 6.6). Editors report an unsaved edit; the workspace guards
// a change of stage or Close with one inline choice: Save changes, Keep editing or Discard changes. The store is a
// Map held in a ref, so reporting never re-renders anything and a new entry object on every render cannot loop.
//
// Every pending edit is answered before the guarded action runs: the choice asks about each in turn, a save the
// editor refuses (blank words, a refused write) stops there with nothing left behind, and Keep editing puts the
// keyboard back where it was. The app asks the same guard, through a ref the workspace fills, before anything that
// abandons the workspace, and the browser asks before the page is closed or reloaded while an edit is pending.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { UnsavedChoice } from '../ui/UnsavedChoice';

/**
 * save() answers whether the words were stored; false (refused) keeps the edit open and the guarded action unrun.
 * `label` names the edit in the choice (the paragraph, question or section label); without one the kind of edit is
 * named from its id. `reveal` brings the stage or step holding the edit in front before the choice asks about it.
 */
export interface UnsavedEntry { save(): boolean | void; discard(): void; label?: string; reveal?(): void }

/** The word the choice names an edit by when its registration gave no label: from the kind its id starts with. */
export type UnsavedKind = 'paragraph' | 'question' | 'instruction' | 'edit';
export const kindOfUnsaved = (id: string): UnsavedKind => {
  const head = id.split(':')[0];
  return head === 'paragraph' || head === 'question' || head === 'instruction' ? head : 'edit';
};

export interface UnsavedEdits {
  report(id: string, entry: UnsavedEntry | null): void;
  pending(): readonly string[];
}

/** What the workspace hands the app: the same guard its own stage changes and Close go through. */
export interface UnsavedGuardHandle {
  /** Runs `action` once every pending edit is saved or discarded; `onKeep` runs when the advocate keeps editing. */
  guard(action: () => void, onKeep?: () => void): void;
  pending(): readonly string[];
}

export const UnsavedEditsContext = createContext<UnsavedEdits | null>(null);

/**
 * An editor says it holds unsaved text (entry) or no longer does (null). No provider: nothing happens.
 * The effect follows only the id and whether an entry is held, and reads the latest entry through a ref (through one
 * stable object handed to the store), so a caller may build a fresh entry on every render without a loop. Leaving
 * the screen reports null on the way out.
 */
//
// An editor that unmounts while it still holds words (the Draft stage's document tab switched from the petition to
// the stay application) does NOT take its entry with it: the entry and its save and discard stay in the workspace's
// store, at draft scope, until saved or discarded, so the guard and the browser's unload question still see them. An
// editor that remounts with the same id takes its entry over again.
export function useReportUnsaved(id: string, entry: UnsavedEntry | null, label?: string): void {
  const edits = useContext(UnsavedEditsContext);
  const latest = useRef<UnsavedEntry | null>(entry);
  if (entry !== null) latest.current = entry;
  const labelRef = useRef(label);
  labelRef.current = label ?? entry?.label;
  const held = useRef<UnsavedEntry>({
    save: () => latest.current?.save(),
    discard: () => latest.current?.discard(),
    get label() { return labelRef.current; },
    reveal: () => latest.current?.reveal?.(),
  });
  const present = entry !== null;
  const reported = useRef<{ edits: UnsavedEdits; id: string } | null>(null);
  useEffect(() => {
    const before = reported.current;
    if (before !== null && (before.edits !== edits || before.id !== id || !present)) {
      // The words were saved or emptied, or the edit moved to another id: the old entry goes.
      before.edits.report(before.id, null);
      reported.current = null;
    }
    if (edits === null || !present) return;
    edits.report(id, held.current);
    reported.current = { edits, id };
  }, [edits, id, present]);
}

/** A control the advocate can still see and reach: connected, and in no hidden or inert branch. */
export const shownControl = (element: HTMLElement): boolean =>
  element.isConnected && element.closest('[hidden], [inert], [aria-hidden="true"]') === null;

interface Asking {
  action: () => void;
  onKeep: (() => void) | undefined;
  /** The control that held the keyboard when the choice opened, for Keep editing to give it back. */
  from: HTMLElement | null;
  /** Bumped for each further edit asked about, so the choice is read out and focused again. */
  turn: number;
  /** Only the edits this names are asked about (a section's paragraphs before it is redrafted); absent: every one. */
  only: ((id: string) => boolean) | undefined;
}

const ALL = (): boolean => true;

/**
 * For the workspace: `guard(action)` runs the action, or first shows `choice` while any edit is unsaved. When
 * `handleRef` is given, the workspace exposes the guard through it while mounted.
 */
export function useUnsavedGuard(handleRef?: RefObject<UnsavedGuardHandle | null>):
  { edits: UnsavedEdits; guard(action: () => void, onKeep?: () => void, only?: (id: string) => boolean): void;
    choice: ReactNode } {
  const entries = useRef(new Map<string, UnsavedEntry>());
  const [asking, setAsking] = useState<Asking | null>(null);
  const askingRef = useRef<Asking | null>(asking);
  askingRef.current = asking;

  // Stable for the life of the workspace: effects and providers may hold on to it.
  const edits = useMemo<UnsavedEdits>(() => ({
    report: (id, entry) => {
      if (entry === null) entries.current.delete(id);
      else entries.current.set(id, entry);
    },
    pending: () => [...entries.current.keys()],
  }), []);

  // The pending edits a question is about, in the order they were reported.
  const asked = (only: ((id: string) => boolean) | undefined): [string, UnsavedEntry][] =>
    [...entries.current.entries()].filter(([id]) => (only ?? ALL)(id));

  // `only` narrows the question to some edits (a section's paragraphs before a redraft replaces them): the action
  // runs at once when none of those is pending, whatever else is.
  const guard = useCallback((action: () => void, onKeep?: () => void, only?: (id: string) => boolean): void => {
    const first = [...entries.current.entries()].find(([id]) => (only ?? ALL)(id));
    if (first === undefined) {
      action();
      return;
    }
    const active = typeof document === 'undefined' ? null : document.activeElement;
    const next: Asking = { action, onKeep, from: active instanceof HTMLElement ? active : null, turn: 0, only };
    // The stage or step that holds the edit asked about comes in front first, so the advocate sees what is meant.
    first[1].reveal?.();
    askingRef.current = next;
    setAsking(next);
  }, []);

  // The app's handle: one stable object for the life of the workspace, emptied when the workspace goes away.
  useEffect(() => {
    if (handleRef === undefined) return undefined;
    const handle: UnsavedGuardHandle = { guard, pending: edits.pending };
    handleRef.current = handle;
    return () => { if (handleRef.current === handle) handleRef.current = null; };
  }, [handleRef, guard, edits]);

  // Closing or reloading the tab while an edit is pending: the browser asks first.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (entries.current.size === 0) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Keep editing gives the keyboard back to the control that had it, when that control can still be seen; a control
  // that is gone or hidden (a row of the list the draft came in front of) leaves the caller to place it.
  const keepFocus = (ask: Asking): void => {
    const from = ask.from;
    if (from !== null && shownControl(from)) from.focus();
  };

  // Keep editing: the action is dropped, nothing is touched, and the keyboard goes back where it was.
  const keep = (): void => {
    const ask = askingRef.current;
    if (ask === null) return;
    askingRef.current = null;
    setAsking(null);
    keepFocus(ask);
    ask.onKeep?.();
  };

  // Save changes and Discard changes each answer the first pending edit. A refused save stops there (the editor shows
  // why, the action is not run); otherwise the next pending edit is asked about, and once none is left the kept
  // action runs exactly once.
  // Save all and Discard all answer every pending edit at once: a refused save stops there, as one by one does.
  const finishAll = (kind: 'save' | 'discard'): void => {
    const ask = askingRef.current;
    if (ask === null) return;
    for (const [id, entry] of asked(ask.only)) {
      if (kind === 'save') {
        if (entry.save() === false) {
          entry.reveal?.();
          askingRef.current = null;
          setAsking(null);
          keepFocus(ask);
          ask.onKeep?.();
          return;
        }
      } else {
        entry.discard();
      }
      entries.current.delete(id);
    }
    askingRef.current = null;
    setAsking(null);
    ask.action();
  };

  const finish = (kind: 'save' | 'discard'): void => {
    const ask = askingRef.current;
    if (ask === null) return;
    const first = asked(ask.only)[0];
    if (first !== undefined) {
      const [id, entry] = first;
      if (kind === 'save') {
        if (entry.save() === false) {
          entry.reveal?.();
          askingRef.current = null;
          setAsking(null);
          keepFocus(ask);
          ask.onKeep?.();
          return;
        }
      } else {
        entry.discard();
      }
      entries.current.delete(id);
    }
    const left = asked(ask.only);
    if (left.length > 0) {
      left[0]?.[1].reveal?.();
      const again: Asking = { ...ask, turn: ask.turn + 1 };
      askingRef.current = again;
      setAsking(again);
      return;
    }
    askingRef.current = null;
    setAsking(null);
    ask.action();
  };

  const askedNow = asking === null ? [] : asked(asking.only);
  const firstPending = askedNow[0];
  const choice = asking === null ? null : (
    <UnsavedChoice
      key={asking.turn}
      kind={firstPending === undefined ? 'edit' : kindOfUnsaved(firstPending[0])}
      label={firstPending?.[1].label}
      count={askedNow.length}
      onSaveAll={() => finishAll('save')}
      onDiscardAll={() => finishAll('discard')}
      onSave={() => finish('save')}
      onKeep={keep}
      onDiscard={() => finish('discard')}
    />
  );

  return { edits, guard, choice };
}
