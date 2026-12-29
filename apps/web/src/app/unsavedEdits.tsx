// Unfinished typing survives a change of screen (decision 6.6). Editors report an unsaved edit; the workspace guards
// a change of stage or Close with one inline choice: Save changes, Keep editing or Discard changes. The store is a
// Map held in a ref, so reporting never re-renders anything and a new entry object on every render cannot loop.
//
// Every pending edit is answered before the guarded action runs: the choice asks about each in turn, a save the
// editor refuses (blank words, a refused write) stops there with nothing left behind, and Keep editing puts the
// keyboard back where it was. The app asks the same guard, through a ref the workspace fills, before anything that
// abandons the workspace, and the browser asks before the page is closed or reloaded while an edit is pending.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { useT } from '../i18n/language';
import { announce } from '../ui/announce';
import { UnsavedChoice } from '../ui/UnsavedChoice';
import { LeaveDraftingChoice } from '../ui/LeaveDraftingChoice';

/**
 * save() answers whether the words were stored; false (refused) keeps the edit open and the guarded action unrun.
 * `blocked` says why a save cannot be offered now (the reference-papers switch is off): the question shows the reason,
 * offers no Save and still asks before the words are discarded or the page is closed. Save changes pressed after the
 * switch went off is refused the same way: `blockedNote` is the alert that says the words were not saved.
 * `label` names the edit in the choice (the paragraph, question or section label); without one the kind of edit is
 * named from its id. `reveal` brings the stage or step holding the edit in front before the choice asks about it.
 * `reloadOnly` keeps the words out of every ordinary way of leaving (and out of the browser's close question) and
 * names them only for the Reload of the new-version line.
 */
export interface UnsavedEntry {
  save(): boolean | void;
  discard(): void;
  label?: string;
  reveal?(): void;
  blocked?: string;
  blockedNote?: string;
  reloadOnly?: boolean;
}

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

/**
 * The advocate stays. `withdrawn` is true when nobody answered: the question about an answer on its way was taken back
 * by another move or by the answer itself, so what is in front and where the keyboard is stay as they are.
 */
export type OnKeep = (withdrawn?: boolean) => void;

/** What the workspace hands the app: the same guard its own stage changes and Close go through. */
export interface UnsavedGuardHandle {
  /**
   * Runs `action` once every pending edit is saved or discarded; `onKeep` runs when the advocate keeps editing.
   * Answers false, running neither, when the unsaved-words question is already open: the first question stays, this
   * action is refused and the advocate is told to answer the open question first.
   * `leaves` says that the action closes the draft, which drops the answer of a section being drafted: that is asked
   * about too, after the unfinished edits. A move inside the draft, and Sign out, leave it false. 'reload' (the Reload
   * of the new-version line) also asks about a document reading whose answer is due; no other way of leaving does.
   */
  guard(action: () => void, onKeep?: OnKeep, leaves?: boolean | 'reload'): boolean;
  /** Whether the unsaved-words question is open now. A caller asks this before any side effect of its own. */
  isAsking(): boolean;
  /**
   * Takes back the question about an answer still on its way. That question holds nothing: every new
   * move takes it back first and is then asked about for itself, so it can't keep Sign out waiting.
   */
  dropLeaving(): void;
  /** What the guard would ask about; with `leaves`, the answer still on its way as well; with 'reload', a document
   *  reading on its way as well. */
  pending(leaves?: boolean | 'reload'): readonly string[];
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
    get blocked() { return latest.current?.blocked; },
    get blockedNote() { return latest.current?.blockedNote; },
    get reloadOnly() { return latest.current?.reloadOnly; },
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
  onKeep: OnKeep | undefined;
  /** The control that held the keyboard when the choice opened, for Keep editing to give it back. */
  from: HTMLElement | null;
  /** Bumped for each further edit asked about, so the choice is read out and focused again. */
  turn: number;
  /** Only the edits this names are asked about (a section's paragraphs before it is redrafted); absent: every one. */
  only: ((id: string) => boolean) | undefined;
  /** A second guarded action came while this question was open and was refused: a line beside the question says so. */
  refused?: boolean;
  /** The question includes the reload-only entries (only the Reload of the new-version line asks about them). */
  withReload?: boolean;
}

const ALL = (): boolean => true;

const refusedLineStyle: CSSProperties = { margin: '4px 0 8px' };

/** What handle.pending() names while a section is being drafted, so the app asks the guard before it leaves. */
const ANSWER_DUE = 'drafting';

/**
 * For the workspace: `guard(action)` runs the action, or first shows `choice` while any edit is unsaved. When
 * `handleRef` is given, the workspace exposes the guard through it while mounted.
 *
 * `answerDue` is true while a section is being drafted or the facts are being read (`factsDue` says which). Leaving the draft drops that paid answer, so `leave(action)`
 * (Close) and the app's handle, told that its action leaves the draft, ask first, after the unfinished edits, and
 * closing the tab asks too. `guard` itself, for a change of stage inside the draft, does not ask. Neither does Sign
 * out: on a shared computer it must not wait.
 */
export function useUnsavedGuard(handleRef?: RefObject<UnsavedGuardHandle | null>, answerDue = false,
  factsDue = false, reloadDue = false):
  { edits: UnsavedEdits; guard(action: () => void, onKeep?: OnKeep, only?: (id: string) => boolean): boolean;
    leave(action: () => void): void; isAsking(): boolean; choice: ReactNode } {
  const t = useT();
  const entries = useRef(new Map<string, UnsavedEntry>());
  // Entries only the Reload of the new-version line asks about (an unsent typed question in a document reading):
  // kept apart, so the Drafts list, sign out, place moves and the browser's close question never see them.
  const reloadEntries = useRef(new Map<string, UnsavedEntry>());
  const [asking, setAsking] = useState<Asking | null>(null);
  // Set when Save changes was pressed on an edit that cannot be saved now: the question is gone and this says why.
  // It goes once that edit is saved, discarded or can be saved again.
  const [saveNote, setSaveNote] = useState<{ id: string; text: string } | null>(null);
  const askingRef = useRef<Asking | null>(asking);
  askingRef.current = asking;
  const dueRef = useRef(answerDue);
  dueRef.current = answerDue;
  // Something on its way that only the Reload of the new-version line waits for (a document reading: a question, a
  // summary or a review). Kept apart from `dueRef`, so the other ways of leaving ask exactly what they asked before.
  const reloadRef = useRef(answerDue || reloadDue);
  reloadRef.current = answerDue || reloadDue;
  // How many answers have been waited for so far, so the one asked about is told from a later one of the same kind.
  const waits = useRef({ answer: false, reading: false, count: 0 });
  if (answerDue && !waits.current.answer) waits.current.count += 1;
  if (reloadDue && !waits.current.reading) waits.current.count += 1;
  waits.current.answer = answerDue;
  waits.current.reading = reloadDue;
  // The leave-while-drafting question, when it is open.
  const [leaving, setLeaving] = useState<(Pick<Asking, 'action' | 'onKeep' | 'from'> & { document?: boolean }) | null>(null);
  const leavingRef = useRef(leaving);
  leavingRef.current = leaving;

  const dropLeaving = useCallback((): void => {
    const due = leavingRef.current;
    if (due === null) return;
    leavingRef.current = null;
    setLeaving(null);
    due.onKeep?.(true);
  }, []);

  // Stable for the life of the workspace: effects and providers may hold on to it.
  const edits = useMemo<UnsavedEdits>(() => ({
    report: (id, entry) => {
      if (entry === null) {
        entries.current.delete(id);
        reloadEntries.current.delete(id);
      } else if (entry.reloadOnly === true) {
        entries.current.delete(id);
        reloadEntries.current.set(id, entry);
      } else {
        reloadEntries.current.delete(id);
        entries.current.set(id, entry);
      }
      if (entry?.blocked === undefined) setSaveNote((note) => (note?.id === id ? null : note));
    },
    pending: () => [...entries.current.keys()],
  }), []);

  // The pending edits a question is about, in the order they were reported.
  const asked = (only: ((id: string) => boolean) | undefined,
    withReload = false): [string, UnsavedEntry][] => [
    ...entries.current.entries(),
    ...(withReload ? reloadEntries.current.entries() : []),
  ].filter(([id]) => (only ?? ALL)(id));

  // `only` narrows the question to some edits (a section's paragraphs before a redraft replaces them): the action
  // runs at once when none of those is pending, whatever else is, unless a question is open.
  // Answers false only when it refused the action because a question was already open; true when the action ran or
  // the question about it opened. `withReload` adds the reload-only entries (the new-version line's Reload).
  const guard = useCallback((action: () => void, onKeep?: OnKeep, only?: (id: string) => boolean,
    withReload = false): boolean => {
    // A question is already open: the first is kept and this second action is refused, neither run nor kept, whatever
    // it is scoped to and whether or not any edit is still pending (review 23). A line beside the open question says
    // so, and the announcer reads it, so the advocate knows why nothing happened.
    const open = askingRef.current;
    if (open !== null) {
      announce(t('design_n.answer_open_question_first'));
      if (open.refused !== true) {
        const marked: Asking = { ...open, refused: true };
        askingRef.current = marked;
        setAsking(marked);
      }
      return false;
    }
    dropLeaving();
    setSaveNote(null);
    const first = asked(only, withReload)[0];
    if (first === undefined) {
      action();
      return true;
    }
    const active = typeof document === 'undefined' ? null : document.activeElement;
    const next: Asking = {
      action, onKeep, from: active instanceof HTMLElement ? active : null, turn: 0, only,
      ...(withReload ? { withReload } : {}),
    };
    // The stage or step that holds the edit asked about comes in front first, so the advocate sees what is meant.
    first[1].reveal?.();
    askingRef.current = next;
    setAsking(next);
    return true;
  }, [t, dropLeaving]);
  const isAsking = useCallback((): boolean => askingRef.current !== null, []);

  // The unfinished edits are answered first; then, if the answer is still on its way, whether to lose it. `reload`
  // also waits for a document reading on its way and names it in the question when that is the only one on its way.
  const guardLeaving = useCallback((action: () => void, onKeep?: OnKeep, reload = false): boolean => {
    const active = typeof document === 'undefined' ? null : document.activeElement;
    const from = active instanceof HTMLElement ? active : null;
    return guard(() => {
      if (!(reload ? reloadRef.current : dueRef.current)) {
        action();
        return;
      }
      leavingRef.current = { action, onKeep, from, ...(reload && !dueRef.current ? { document: true } : {}) };
      setLeaving(leavingRef.current);
    }, onKeep, undefined, reload);
  }, [guard]);
  const leave = useCallback((action: () => void): void => { guardLeaving(action); }, [guardLeaving]);
  const answerLeave = (go: boolean): void => {
    const ask = leavingRef.current;
    if (ask === null) return;
    leavingRef.current = null;
    setLeaving(null);
    if (go) {
      // Words typed while the question was open are asked about before the draft closes.
      guard(ask.action, ask.onKeep);
      return;
    }
    if (ask.from !== null && shownControl(ask.from)) ask.from.focus();
    ask.onKeep?.();
  };
  // The answer arrived while the question was open: there is nothing left to lose, so it goes and the draft stays. The
  // keyboard moves only when it was on the question itself.
  const answerLeaveRef = useRef(answerLeave);
  answerLeaveRef.current = answerLeave;
  useEffect(() => {
    if (answerDue || reloadDue) return;
    if (document.activeElement?.closest('.unsaved-choice')) answerLeaveRef.current(false);
    else dropLeaving();
  }, [answerDue, reloadDue, dropLeaving]);

  // The app's handle: one stable object for the life of the workspace, emptied when the workspace goes away.
  useEffect(() => {
    if (handleRef === undefined) return undefined;
    const handle: UnsavedGuardHandle = {
      guard: (action, onKeep, leaves = false) => (leaves === 'reload' ? guardLeaving(action, onKeep, true)
        : leaves ? guardLeaving(action, onKeep) : guard(action, onKeep)),
      isAsking,
      dropLeaving,
      pending: (leaves = false) => {
        if (leaves === 'reload') {
          const reload = reloadRef.current ? [`${ANSWER_DUE}:${waits.current.count}`] : [];
          return [...edits.pending(), ...reloadEntries.current.keys(), ...reload];
        }
        const due = leaves === true ? dueRef.current : false;
        return due ? [...edits.pending(), ANSWER_DUE] : edits.pending();
      },
    };
    handleRef.current = handle;
    return () => { if (handleRef.current === handle) handleRef.current = null; };
  }, [handleRef, guard, guardLeaving, dropLeaving, isAsking, edits]);

  // Closing or reloading the tab while an edit is pending: the browser asks first.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (entries.current.size === 0 && !dueRef.current) return;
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
  // Save changes on an edit whose switch went off after the question opened: nothing is saved and the action does not
  // run. The question closes with an alert that says the words were not saved and the words stay pending.
  const refuseBlockedSave = (id: string, entry: UnsavedEntry, ask: Asking): void => {
    entry.reveal?.();
    askingRef.current = null;
    setAsking(null);
    const text = entry.blockedNote ?? entry.blocked;
    setSaveNote(text === undefined ? null : { id, text });
    keepFocus(ask);
    ask.onKeep?.();
  };

  const finishAll = (kind: 'save' | 'discard'): void => {
    const ask = askingRef.current;
    if (ask === null) return;
    for (const [id, entry] of asked(ask.only, ask.withReload)) {
      if (kind === 'save') {
        if (entry.blocked !== undefined) {
          refuseBlockedSave(id, entry, ask);
          return;
        }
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
      reloadEntries.current.delete(id);
    }
    askingRef.current = null;
    setAsking(null);
    // The answered choice leaves the screen with its buttons: the keyboard goes back first, and the action may move it.
    keepFocus(ask);
    ask.action();
  };

  const finish = (kind: 'save' | 'discard'): void => {
    const ask = askingRef.current;
    if (ask === null) return;
    const first = asked(ask.only, ask.withReload)[0];
    if (first !== undefined) {
      const [id, entry] = first;
      if (kind === 'save') {
        if (entry.blocked !== undefined) {
          refuseBlockedSave(id, entry, ask);
          return;
        }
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
      reloadEntries.current.delete(id);
    }
    const left = asked(ask.only, ask.withReload);
    if (left.length > 0) {
      left[0]?.[1].reveal?.();
      const again: Asking = { ...ask, turn: ask.turn + 1, refused: false };
      askingRef.current = again;
      setAsking(again);
      return;
    }
    askingRef.current = null;
    setAsking(null);
    // The answered choice leaves the screen with its buttons: the keyboard goes back first, and the action may move it.
    keepFocus(ask);
    ask.action();
  };

  const askedNow = asking === null ? [] : asked(asking.only, asking.withReload);
  const firstPending = askedNow[0];
  const blocked = firstPending?.[1].blocked;
  // The alert is drawn as it appears, so the announcer reads it out when Save changes was refused.
  const notice = saveNote === null ? null : (
    <p role="alert" className="muted" style={refusedLineStyle} data-save-blocked-note="">{saveNote.text}</p>
  );
  const leaveChoice = leaving === null ? null : (
    <LeaveDraftingChoice facts={factsDue} document={leaving.document === true} onStay={() => answerLeave(false)}
      onLeave={() => answerLeave(true)} />
  );
  const choice = leaveChoice !== null ? leaveChoice : asking === null ? notice : (
    <>
      <UnsavedChoice
        key={asking.turn}
        kind={firstPending === undefined ? 'edit' : kindOfUnsaved(firstPending[0])}
        label={firstPending?.[1].label}
        {...(blocked === undefined ? {} : { blocked })}
        count={askedNow.length}
        onSaveAll={() => finishAll('save')}
        onDiscardAll={() => finishAll('discard')}
        onSave={() => finish('save')}
        onKeep={keep}
        onDiscard={() => finish('discard')}
      />
      {/* Seen as well as heard: the announcer reads the same words, so this line is not a live region itself. */}
      {asking.refused === true ? (
        <p className="muted" style={refusedLineStyle} data-open-question-first="">
          {t('design_n.answer_open_question_first')}
        </p>
      ) : null}
      {notice}
    </>
  );

  return { edits, guard, leave, isAsking, choice };
}
