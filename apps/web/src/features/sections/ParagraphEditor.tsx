// One drafted paragraph, as the advocate reads it and as the advocate changes it by hand (piece N1).
//
// The box holds the draft's own stored text: real names, and the marks of an authority and of a paragraph exactly as
// the draft keeps them. What the card shows in its place (a citation's short form, a cross-reference turned into the
// number the file prints) is for reading only and is never written back, so an edit never turns a name into a mask or
// a mark into the words it stands for.
//
// Save writes the words, Cancel puts the old ones back on the screen, and one step of undo puts them back in the
// draft. The card owns none of that: every change is reported to the workspace, which stores it the usual way.
//
// Design stage 6, decision 6.6: while the box holds words that differ from what it opened with, the edit is reported
// to the unsaved-edits store so a change of stage or Close can offer to save it. Cancel with unfinished words shows
// the inline choice instead of dropping them at once; with no change, Cancel still closes at once.
//
// Piece PB1 (the single Dictate bar): the box names itself by the paragraph's label ("Paragraph 4") and gives the
// Draft stage as its tab, so the bar can bring it on screen. Escape asks first while the bar is dictating into this
// box as well, because closing the box would take away the target the dictated text is waiting for.
//
// Phone round (items 5 and 6): below 640 px the box grows to its text, from six rows to the space above the keyboard,
// and its notes read at 14 px (paperSheet.css). The marks the box holds are listed under it by their short names.
// Review 16: Save checks the citations of the box (citeGuard.ts): a stored mark no longer whole, citation code that is
// unclosed or brace-damaged, or a new whole mark naming no known passage of the draft stops the save, keeps the box
// open and lists each problem. The guard never changes the advocate's text by itself: "Keep editing" focuses the box
// (selecting the first broken code), "Undo my changes to this paragraph" asks once and then puts the stored text
// back exactly, and "Save without <name>", only when nothing in the box is broken or unknown, saves exactly what the
// box holds. Review 17: only suspect spans new or changed against the stored text count, and what is left of a stored
// mark after a cut ("{{cte:au1#p1}}", "s1}}") or a brace too many around one counts as broken.
//
// Final design check, item 2: the box shows each citation mark as a short numbered token, "{{cite:1}}", numbered as
// in the "Citations in this paragraph" list under it, and Save puts the exact stored marks back, byte for byte
// (citeGuard.ts: tokenTable, toTokens, fromTokens). A token the advocate breaks or adds goes through the same guard,
// read back first; a number not on the list is unknown. Dictation, Undo and Hindi typing work on the box's words as
// they are, tokens and all. The notes under the box are one 14 px block.
//
// Review 22 (B1, B2): the words being edited are held read back, with every token the box showed as its full stored
// mark, here and in the browser's copy (pendingEdits); they become tokens only for display. A copy or a cut from the
// box carries full marks.
//
// PR 77 round 3: the number of a token is its citation, draft-wide. The list is built from the draft's authorities
// the first time an editor of the draft renders, and is only ever added to at its end (citeTables), so the same mark
// has the same number in every paragraph and under every revision for the whole session. Any whole {{cite:N}} with N
// on the list is that mark, however it got into the box (pasted from another paragraph, left after a delete across
// two tokens, a lost brace typed back), and a number not on the list stops the save. The list under the box names
// each citation of the paragraph by its number, "[3] ...", so the advocate sees what each number means.
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ClipboardEvent, CSSProperties, DragEvent } from 'react';
import type { Paragraph } from '@arzi/core/matter';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import type { AuthorityEntry } from '@arzi/core/citations';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { UnsavedChoice } from '../../ui/UnsavedChoice';
import { UnsavedEditsContext, useReportUnsaved } from '../../app/unsavedEdits';
import { BoxDictation } from '../dictation/BoxDictation';
import { useDictationBar } from '../dictation/dictationBar';
import type { DictationBarPhase } from '../dictation/dictationBar';
import { useWide } from '../../ui/useWide';
import {
  authorityMarks, authorityOf, boxCiteProblems, boxOf, citeMarks, citeTokens, editBox, extendCiteTable, hasCiteProblems,
  knownPassages, mayDropGone, pasteIntoBox, readSlice, rebaseBox, tokenNumberOf, tokenTable,
} from './citeGuard';
import type { BoxText, CiteProblems } from './citeGuard';
import './paperSheet.css';

// Phases in which the bar holds a dictation session for its target: the microphone is on, pieces are being written,
// or the text waits for Insert. A session in 'error' with text stays in 'review', so it is covered too.
const IN_PROGRESS: ReadonlySet<DictationBarPhase> = new Set<DictationBarPhase>([
  'asking', 'listening', 'writing', 'review', 'paused',
]);

// The paragraph number sits in a narrow left margin beside its text, as on a filed petition.
const textRowStyle: CSSProperties = {
  display: 'grid', gridTemplateColumns: 'minmax(3ch, max-content) minmax(0, 1fr)', columnGap: 12, alignItems: 'baseline', minWidth: 0,
};

const textRowNoLabelStyle: CSSProperties = { ...textRowStyle, gridTemplateColumns: 'minmax(0, 1fr)' };

const labelStyle: CSSProperties = { fontWeight: 600, fontSize: 'var(--small-text, 13px)', color: 'var(--ink-soft)', textAlign: 'right' };

const bodyStyle: CSSProperties = { minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' };

const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 6 };

const boxStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0, padding: '6px 8px',
};

// The notes' size is in paperSheet.css (.paragraph-editor__note): 12 px on a laptop, 14 px on a phone.
const noteStyle: CSSProperties = { margin: '2px 0 0' };

// Final design check, item 2: the editor's notes are one block under the box, at 14 px on a laptop and a phone alike.
const notesBlockStyle: CSSProperties = { margin: '6px 0 0', fontSize: 14 };
const blockNoteStyle: CSSProperties = { margin: '2px 0 0', fontSize: 14 };

const citeListStyle: CSSProperties = { margin: '2px 0 0', paddingInlineStart: 24 };

// The numbered list says its numbers in its words, "[3] ...", as the box's tokens do, so the list's own numbers are hidden.
const tokenListStyle: CSSProperties = { ...citeListStyle, listStyleType: 'none' };

const problemListStyle: CSSProperties = { margin: '4px 0 0', paddingInlineStart: 24 };

/** Below 640 px: the phone rules of the box (it grows to its text) apply. */
export const PHONE_QUERY = '(max-width: 639.98px)';

/** Rows of a box on a phone before it grows: at least six lines are always in sight. */
export const PHONE_MIN_ROWS = 6;

/**
 * Fits a phone's box to its text: never shorter than its six rows, never taller than the space between the box's top
 * and the bottom of the visual viewport (the top of the keyboard), less a margin, and scrolling inside once its words
 * need more. A box opened low on the screen so never runs under the keyboard (review 15).
 */
const fitToText = (box: HTMLTextAreaElement): void => {
  box.style.height = 'auto';
  const floor = box.offsetHeight;
  const want = box.scrollHeight + (box.offsetHeight - box.clientHeight);
  const visual = typeof window === 'undefined' ? null : window.visualViewport ?? null;
  const view = typeof window === 'undefined' ? 0 : visual?.height ?? window.innerHeight;
  // The visual viewport's bottom and the box's top, both from the top of the layout viewport.
  const bottom = (visual?.offsetTop ?? 0) + view;
  const top = box.getBoundingClientRect().top;
  const room = view > 0 ? Math.min(view, bottom - top) - 24 : want;
  box.style.height = `${String(Math.max(floor, Math.min(want, room)))}px`;
};

const problemStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', color: 'var(--danger)' };

const choiceStyle: CSSProperties = { marginTop: 8 };

// Unfinished words stay in the browser, keyed by the open draft, the section and the paragraph, so a switch of tab
// (which unmounts this card) does not lose them. Paragraph ids repeat across sections (Facts and Grounds may both
// hold a p1), so the section is part of every key. They are never sent anywhere, and Save or Cancel clears them.
// Review 22: they are held read back (full stored marks), with the box as the advocate left it and the stored text it
// was shown under; under another stored text the box is shown again from the words read back (rebaseBox).
const pendingEdits = new Map<string, { held: BoxText; under: string }>();

/** The unfinished words held in the browser for a box, shown under the list of the stored text in force; null when none. */
const keptFor = (key: string, stored: string, table: readonly string[] | null): BoxText | null => {
  const kept = pendingEdits.get(key);
  if (kept === undefined) return null;
  return kept.under === stored ? kept.held : rebaseBox(kept.held, table);
};

// PR 77 round 3: the draft-wide list of citations by number, one per open draft (keyed as pendingEdits are), for the
// whole session. It starts from the draft's authorities, in their order, and only ever grows at its end (a passage
// marked later, a stored mark the authorities do not hold), so a number never comes to mean another citation.
const citeTables = new Map<string, readonly string[]>();

/** The list the box of `stored` numbers its tokens by (null for legacy text that already holds a token's shape). */
const citeTableFor = (authorities: readonly AuthorityEntry[] | undefined, stored: string): readonly string[] | null => {
  const scope = draftScope();
  const before = citeTables.get(scope) ?? [];
  const draft = authorities === undefined ? before : extendCiteTable(before, authorityMarks(authorities));
  const all = extendCiteTable(draft, citeMarks(stored).map(({ mark }) => mark));
  if (all !== before) citeTables.set(scope, all);
  return tokenTable(stored, all);
};

// The open draft's random id from the address, never a title or any word of the draft. Empty when there is none.
const draftScope = (): string => {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  const match = /^#\/draft\/([A-Za-z0-9_-]{1,64})\//.exec(hash);
  return match?.[1] ?? '';
};

const pendingKey = (sectionId: string | undefined, paragraphId: string): string =>
  `${draftScope()}\u0000${sectionId ?? ''}\u0000${paragraphId}`;

/** Clears unfinished words held in the browser. For tests and for a fresh session of the same page. */
export const resetPendingParagraphEdits = (): void => {
  pendingEdits.clear();
  citeTables.clear();
};

/** Whether unfinished words are held in the browser for this paragraph of this section in the open draft. */
export const hasPendingParagraphEdit = (sectionId: string, paragraphId: string): boolean =>
  pendingEdits.has(pendingKey(sectionId, paragraphId));

/**
 * The Dictate bar's key for a paragraph's box: 'paragraph:<sectionId>:<paragraphId>:text', so two sections' boxes
 * for paragraphs that share an id are two targets. Without a section (an editor used on its own) the older
 * 'paragraph:<paragraphId>:text'. The bar only matches it by the 'paragraph:' prefix; SectionCard's revealer reads it
 * back with paragraphOfBoxKey.
 */
export const paragraphBoxKey = (sectionId: string | undefined, paragraphId: string): string =>
  (sectionId === undefined ? `paragraph:${paragraphId}:text` : `paragraph:${sectionId}:${paragraphId}:text`);

/** The paragraph id a box key names inside the given section, or null when it names a box of no paragraph there. */
export const paragraphOfBoxKey = (boxKey: string, sectionId: string): string | null => {
  const head = `paragraph:${sectionId}:`;
  if (!boxKey.startsWith(head) || !boxKey.endsWith(':text')) return null;
  const paragraphId = boxKey.slice(head.length, boxKey.length - ':text'.length);
  return paragraphId === '' ? null : paragraphId;
};

export interface ParagraphEditorProps {
  paragraph: Paragraph;
  /** The label the advocate reads (A, 1, 2 ...), never a number this component works out. */
  label: string | undefined;
  /** The section the paragraph belongs to, so the unsaved edit is reported under paragraph:<sectionId>:<paragraphId>. */
  sectionId?: string;
  /** The section title as the card shows it, so the Dictate label is unique on one Draft screen (piece Q2). */
  sectionTitle?: string;
  /** The paragraph's position in its section, 1-based, for an unnumbered paragraph (piece Q2). */
  position?: number;
  /** True when this is the unnumbered closing paragraph of a numbered section (piece Q2). */
  closing?: boolean;
  /** A counter a container raises to open this paragraph's editor (the Dictate bar's revealer, piece Q2). */
  openSignal?: number;
  /** Turns stored text into text for the screen. Used for reading only, never for the box. */
  render(text: string): string;
  /** A run of the section is in flight: nothing is changed meanwhile, and an open box is read-only. */
  disabled: boolean;
  /** The workspace writes the words and returns the snapshot core recorded for Undo. Absent: read only. */
  onSave?(paragraphId: string, text: string): ParagraphSnapshot | null | void;
  /** The workspace puts back the snapshot the save replaced. */
  onUndo?(paragraphId: string, before: ParagraphSnapshot): void;
  /**
   * Whether the box is open, when the workspace decides it (one editor per paragraph, app-wide: on the paper or on
   * its card, never both). Absent: the box keeps its own open state, as before. Closed from outside (the editor moved
   * to the other view), the unfinished words stay held in the browser for the editor that opens next.
   */
  open?: boolean;
  /** Told when the advocate opens the box (Edit) or it closes (Save, Cancel, Discard). */
  onOpenChange?(open: boolean): void;
  /**
   * The box was opened by the advocate somewhere else (the paper's "Edit paragraph"): it takes the focus once it is
   * on screen, then onFocused is called. A box the workspace merely carries to the other view leaves the focus alone.
   */
  focusOnOpen?: boolean;
  onFocused?(): void;
  /**
   * The one step of Undo, when the workspace holds it (it outlives this editor: a save on the paper closes the box
   * and unmounts it). null: nothing to undo. Absent: the editor keeps the snapshot of its own last save, as before.
   */
  undoSnapshot?: ParagraphSnapshot | null;
  /**
   * The draft's authorities, so Save can tell a whole mark that names no known passage (review 16). Absent: the list
   * is not available here, and every whole, well-formed mark is taken as valid.
   */
  authorities?: readonly AuthorityEntry[];
}

export const ParagraphEditor = ({
  paragraph, label, sectionId, sectionTitle, position, closing, openSignal, render, disabled, onSave, onUndo,
  open, onOpenChange, focusOnOpen = false, onFocused, undoSnapshot, authorities,
}: ParagraphEditorProps) => {
  const t = useT();
  const fieldId = useId();
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  // The list the box numbers its tokens by: the draft's, read afresh each render (it only grows at its end).
  const table = citeTableFor(authorities, paragraph.text);
  // The words of the open box, held read back and shown as tokens (review 22); null while the box is closed.
  const [held, setTyping] = useState<BoxText | null>(() => {
    const kept = keptFor(pendingKey(sectionId, paragraph.id), paragraph.text, table);
    if (open === false) return null;
    return open === true ? kept ?? boxOf(paragraph.text, table) : kept;
  });
  // Another revision came into force under the same paragraph id (a redraft that kept the ids, an earlier revision
  // chosen): a box that still holds just the words it opened with takes the new stored words, so it never shows the
  // old ones and never reports them as the advocate's unsaved edit. Words the advocate typed stay as they are: held
  // read back, they are shown again under the list in force (review 22, B1), so a token never changes its citation.
  // Adjusted while rendering (React's way of following a prop), so no render ever shows the old words as pending.
  const [openedWith, setOpenedWith] = useState(paragraph.text);
  if (openedWith !== paragraph.text) {
    setOpenedWith(paragraph.text);
    if (held !== null) setTyping(held.raw.trim() === openedWith.trim() ? boxOf(paragraph.text, table) : rebaseBox(held, table));
  }
  // The same for the copy held in the browser: words that only repeat the old stored text are no edit of the new.
  const storedBefore = useRef(paragraph.text);
  useEffect(() => {
    const before = storedBefore.current;
    storedBefore.current = paragraph.text;
    if (before === paragraph.text) return;
    const key = pendingKey(sectionId, paragraph.id);
    if (pendingEdits.get(key)?.held.raw.trim() === before.trim()) pendingEdits.delete(key);
  }, [sectionId, paragraph.id, paragraph.text]);
  // Closed by the workspace: nothing is open here in the same render, so the two views never hold one box at once.
  const typing = open === false ? null : held;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  // Opened or closed by the workspace: an opened box takes the unfinished words held in the browser (typed in the
  // other view), else the stored ones; a closed one forgets its copy, but never the words held in the browser.
  useEffect(() => {
    if (open === undefined) return;
    if (open) {
      setTyping((current) => {
        if (current !== null) return current;
        const now = citeTableFor(authorities, paragraph.text);
        return keptFor(pendingKey(sectionId, paragraph.id), paragraph.text, now) ?? boxOf(paragraph.text, now);
      });
    } else setTyping(null);
    // The list is read afresh inside; it only grows, so a change of the authorities alone opens nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sectionId, paragraph.id, paragraph.text]);
  // A closed box that finds unfinished words held for it (a draft opened again) asks the workspace to open it, once.
  useEffect(() => {
    if (open === false && pendingEdits.has(pendingKey(sectionId, paragraph.id))) onOpenChangeRef.current?.(true);
    // Only when it first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [problem, setProblem] = useState(false);
  // The citation problems Save found in the box, and the exact words they were found in: the save waits for a choice.
  // `undoAsk`: "Undo my changes to this paragraph" was chosen and asks once before it replaces the words (review 17).
  // `stored`: the stored text the problems were found against; once another is in force the question is gone, so
  // "Save without" never drops marks the advocate was not shown (review 22, m4).
  const [citeAsk, setCiteAsk] = useState<
    { problems: CiteProblems; value: BoxText; stored: string; undoAsk?: boolean } | null
  >(null);
  const ask = citeAsk !== null && citeAsk.stored === paragraph.text ? citeAsk : null;
  const undoKeepRef = useRef<HTMLButtonElement | null>(null);
  // True once "Undo my changes to this paragraph" put the stored words back, for a status line until the words change.
  const [citeUndone, setCiteUndone] = useState(false);
  // The passages the draft knows, or null when the list is not available here.
  const known = useMemo(() => (authorities === undefined ? null : knownPassages(authorities)), [authorities]);
  // What the box selects once it is focused again by "Keep editing": the first broken code, if any.
  const selectAfter = useRef<{ start: number; end: number } | null>(null);
  // Phone rules below 640 px; a laptop keeps its rows as before.
  const phone = useWide(PHONE_QUERY);
  // One step of undo: the words this box last replaced, held only until the next save or a reload of the card. When
  // the workspace holds it (undoSnapshot given), that one is used and this one stays empty.
  const [ownUndo, setUndo] = useState<ParagraphSnapshot | null>(null);
  const undoHeld = undoSnapshot !== undefined;
  const undo = undoHeld ? undoSnapshot : ownUndo;
  // The box takes the focus only when the advocate opened it (Edit here, the revealer's Show, or the paper's Edit
  // paragraph through focusOnOpen), never when a switch of view carries an open box across. It is focused in an
  // effect, after the box has registered with the Dictate bar (a child's effect runs first), so the bar knows the
  // focused box at once and Ctrl+Shift+Y dictates into it without a blur and a second focus.
  const wantFocus = useRef(false);
  const onFocusedRef = useRef(onFocused);
  onFocusedRef.current = onFocused;
  const boxOpen = open !== false && held !== null;
  useEffect(() => {
    if (!boxOpen || (!wantFocus.current && !focusOnOpen)) return;
    wantFocus.current = false;
    textRef.current?.focus();
    if (focusOnOpen) onFocusedRef.current?.();
  }, [boxOpen, focusOnOpen]);
  // True while Cancel has raised the inline choice for words that differ from the stored ones (decision 6.6).
  const [asking, setAsking] = useState(false);
  // True once a save was refused because Arzi is drafting the section: a short line says why, until the drafting ends.
  const [refusedBusy, setRefusedBusy] = useState(false);
  useEffect(() => {
    if (!disabled) setRefusedBusy(false);
  }, [disabled]);
  // Piece Q2: a container (SectionCard's revealer) asks the box to open; a raised signal opens it once.
  const openedSignal = useRef(openSignal ?? 0);
  useEffect(() => {
    const signal = openSignal ?? 0;
    if (signal <= openedSignal.current) return;
    openedSignal.current = signal;
    wantFocus.current = true;
    setProblem(false);
    setAsking(false);
    setTyping((current) => current ?? boxOf(paragraph.text, citeTableFor(authorities, paragraph.text)));
    onOpenChangeRef.current?.(true);
    // The list is read afresh inside; only a raised signal opens the box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal, paragraph.text]);
  const key = pendingKey(sectionId, paragraph.id);
  const boxKey = paragraphBoxKey(sectionId, paragraph.id);
  // The words differ from what the box opened with (the draft's stored text) once the ends are trimmed and the tokens
  // are read back, as Save reads.
  const pending = typing !== null && typing.raw.trim() !== paragraph.text;
  // The bar is dictating into this box (listening, writing, or holding text for Insert): closing the box now would
  // leave that text without the box it was meant for.
  const bar = useDictationBar();
  const dictating = bar !== null && bar.target?.boxKey === boxKey && IN_PROGRESS.has(bar.phase);
  // Something unfinished would be dropped by closing the box: typed words that differ from the stored ones, or a
  // dictation session in progress for this box.
  const atRisk = pending || dictating;
  // Piece Q2: the bar's name for this box. The section title makes it unique on one Draft screen; an unnumbered
  // paragraph falls back to its position, or to the closing paragraph of a numbered section.
  const dictationLabel = (() => {
    if (label !== undefined) {
      return sectionTitle === undefined
        ? t('paragraph_edit.dictation_label', { label })
        : t('paragraph_edit.dictation_section_label', { section: sectionTitle, label });
    }
    if (sectionTitle === undefined) return t('paragraph_edit.text_label');
    if (closing === true) return t('paragraph_edit.dictation_closing_label', { section: sectionTitle });
    if (position !== undefined) return t('paragraph_edit.dictation_position_label', { section: sectionTitle, position });
    return t('paragraph_edit.text_label');
  })();

  // The confirmation has no point once nothing is at risk any more (the bar was discarded elsewhere, or the words
  // were put back): the question goes with it.
  useEffect(() => {
    if (!atRisk && asking) setAsking(false);
  }, [atRisk, asking]);

  // The unsaved-edit report goes as soon as the box closes by Save, Cancel or Discard: on the paper the closed box
  // leaves the screen in the same render, and an editor that leaves the screen keeps its report on purpose (a change
  // of document), so it is taken away here rather than by the report's own effect.
  const unsavedStore = useContext(UnsavedEditsContext);
  const unsavedId = `paragraph:${sectionId ?? ''}:${paragraph.id}`;
  // Cancel and Discard: the stored words come back on the screen and the unfinished words in the browser are dropped.
  const discard = (): void => {
    setProblem(false);
    setCiteAsk(null);
    setCiteUndone(false);
    unsavedStore?.report(unsavedId, null);
    pendingEdits.delete(key);
    setAsking(false);
    setTyping(null);
    onOpenChangeRef.current?.(false);
  };

  // Stores the words as typed, keeping the box open: only the ends are trimmed, and blank words are refused here, so
  // an edit never empties a paragraph the file has to print. It answers whether the words are stored (or needed no
  // storing): a refusal keeps the box and its words open, so a guarded change of stage or Close does not go ahead.
  // dropGone: the advocate chose "Save without": marks of the stored paragraph that went may stay out, and nothing
  // else is let through (broken code and unknown marks still stop it).
  const store = (value: BoxText | null = typing, dropGone = false): boolean => {
    if (value === null) return true;
    // While the section is busy (being drafted or redrafted) Save is disabled, and every way of saving (Ctrl+Enter,
    // the unsaved choice, a guarded change of stage) refuses the same way: an edit stored now would go into the
    // revision the reply is about to replace. The words stay in the box, and a status line says why.
    if (disabled) {
      setRefusedBusy(true);
      return false;
    }
    // The box read back: each token the box showed is its exact stored mark again.
    const back = value.raw;
    const text = back.trim();
    if (text === '') {
      setProblem(true);
      return false;
    }
    if (text === paragraph.text) {
      setProblem(false);
      setCiteAsk(null);
      pendingEdits.delete(key);
      return true;
    }
    // A stored mark no longer whole, broken citation code, or a new mark naming no known passage stops every way of
    // saving until the advocate chooses; the words stay exactly as they are.
    const problems = boxCiteProblems(paragraph.text, value.box, known, table);
    if (hasCiteProblems(problems) && !(dropGone && mayDropGone(problems))) {
      setCiteAsk({ problems, value, stored: paragraph.text });
      setCiteUndone(false);
      return false;
    }
    setCiteAsk(null);
    // The core edit decides the ids of new parts and returns the snapshot for Undo; the box never works them out.
    const returned = onSave?.(paragraph.id, back);
    // The workspace refused the write: the words stay in the box and nothing is reported as saved.
    if (returned === null) return false;
    const before = returned === undefined
      ? { text: paragraph.text, editedBy: paragraph.editedBy, editedAt: paragraph.editedAt }
      : returned;
    // Held by the workspace: it keeps the snapshot its own write returned, for this view and the other.
    if (!undoHeld) setUndo(before);
    setProblem(false);
    pendingEdits.delete(key);
    return true;
  };

  // Save stores the words and closes the box.
  const save = (value: BoxText | null = typing, dropGone = false): boolean => {
    if (!store(value, dropGone)) return false;
    setCiteUndone(false);
    unsavedStore?.report(unsavedId, null);
    setAsking(false);
    setTyping(null);
    onOpenChangeRef.current?.(false);
    return true;
  };

  // Report the unfinished words so the workspace can guard a change of stage or Close; nothing is reported once the
  // words match the stored ones again or the card leaves the screen.
  useReportUnsaved(unsavedId, pending ? { save: () => save(), discard } : null);

  // Keep editing: the box takes the focus, with the first broken code (else the first unknown mark) selected so the
  // advocate can mend it by hand. Nothing in the box changes.
  const keepEditing = (): void => {
    if (ask === null) return;
    const first = ask.problems.malformed[0] ?? ask.problems.unknown[0];
    setCiteAsk(null);
    const box = textRef.current;
    if (box === null) return;
    box.focus();
    if (first !== undefined) box.setSelectionRange(first.start, first.end);
  };

  // Undo my changes to this paragraph asks once first (review 17, Opus n3): every word typed in the box since it was
  // stored goes, and cannot be had back. Keep editing there is the guard's own Keep editing.
  const askUndo = (): void => {
    if (ask === null) return;
    setCiteAsk({ ...ask, undoAsk: true });
  };
  const undoAsking = ask?.undoAsk === true;
  useEffect(() => {
    if (undoAsking) undoKeepRef.current?.focus();
  }, [undoAsking]);

  // Undo, once asked: the stored words go back in the box exactly, the box stays open, and nothing is saved (they are
  // the stored words already).
  const undoChanges = (): void => {
    setCiteAsk(null);
    selectAfter.current = { start: 0, end: 0 };
    setTyping(boxOf(paragraph.text, table));
    pendingEdits.delete(key);
    setCiteUndone(true);
  };

  // Save without: offered only when marks went and nothing in the box is broken or unknown. It saves exactly the
  // words the problems were found in, under the stored text they were found against.
  const saveWithout = (): void => {
    if (ask === null || typing === null || typing.raw !== ask.value.raw) return;
    if (!save(typing, true)) textRef.current?.focus();
  };

  // A change of the box's words by the advocate: held read back, and in the browser's copy.
  const changeTo = (next: BoxText): void => {
    setTyping(next);
    pendingEdits.set(key, { held: next, under: paragraph.text });
    // Changed words answer the question about a citation afresh: the next Save reads them again.
    setCiteAsk(null);
    setCiteUndone(false);
  };
  // Copy and cut (review 22, B2): the selection goes to the clipboard read back, with full marks, so pasted anywhere
  // it carries its own citations, never a number of this box. Without a token in it the browser copies as usual.
  const copyOut = (event: ClipboardEvent<HTMLTextAreaElement>, cut: boolean): void => {
    if (typing === null) return;
    const { selectionStart: start, selectionEnd: end } = event.currentTarget;
    if (start === end) return;
    const text = readSlice(typing, start, end, table);
    if (text === typing.box.slice(start, end)) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', text);
    if (!cut || disabled) return;
    selectAfter.current = { start, end: start };
    changeTo(pasteIntoBox(typing, start, end, '', table).text);
  };
  // Paste: marks on the draft's list show as their tokens, other marks stay full marks the guard checks, and a bare
  // token is read by its number like any other. Words with no citation code paste as usual.
  const pasteIn = (event: ClipboardEvent<HTMLTextAreaElement>): void => {
    if (typing === null || disabled || table === null) return;
    const pasted = event.clipboardData.getData('text/plain');
    if (!pasted.includes('{{')) return;
    event.preventDefault();
    const { selectionStart: start, selectionEnd: end } = event.currentTarget;
    const { text, caret } = pasteIntoBox(typing, start, end, pasted, table);
    selectAfter.current = { start: caret, end: caret };
    changeTo(text);
  };
  // A drag of words carries them read back too, so a drop in another box (or another program) brings full marks; a
  // drop in this box that brings tokens reads them by their numbers, the same either way.
  const dragOut = (event: DragEvent<HTMLTextAreaElement>): void => {
    if (typing === null) return;
    const { selectionStart: start, selectionEnd: end } = event.currentTarget;
    if (start === end) return;
    const text = readSlice(typing, start, end, table);
    if (text !== typing.box.slice(start, end)) event.dataTransfer.setData('text/plain', text);
  };

  // Phone: the box grows to its text whenever the words change, and again when the keyboard opens or closes.
  useLayoutEffect(() => {
    const box = textRef.current;
    if (box === null) return;
    if (!phone) {
      box.style.height = '';
      return;
    }
    fitToText(box);
  }, [phone, typing]);
  useEffect(() => {
    const view = typeof window === 'undefined' ? undefined : window.visualViewport;
    if (!phone || view === undefined || view === null) return undefined;
    const refit = (): void => {
      if (textRef.current !== null) fitToText(textRef.current);
    };
    view.addEventListener('resize', refit);
    return () => view.removeEventListener('resize', refit);
  }, [phone]);
  // After Undo, the box takes the focus once it holds the stored words again, with the caret at its start.
  useEffect(() => {
    const at = selectAfter.current;
    const box = textRef.current;
    if (at === null || box === null) return;
    selectAfter.current = null;
    box.focus();
    box.setSelectionRange(at.start, at.end);
  }, [typing]);

  const edited = paragraph.editedBy === 'advocate';
  // The draft's own text as the card shows it, and the mark that says whose words these are.
  const shown = (
    <div style={label === undefined ? textRowNoLabelStyle : textRowStyle}>
      {label === undefined ? null : <span style={labelStyle}>{label}</span>}
      <span className="sheet-text" style={bodyStyle}>{render(paragraph.text)}</span>
      {edited ? (
        <span className="badge badge--info" style={label === undefined ? { justifySelf: 'start' } : { gridColumn: 2, justifySelf: 'start' }}>
          <Icon name="pencil" size={18} />
          {t('paragraph_edit.edited_by_you')}
        </span>
      ) : null}
    </div>
  );

  if (typing === null) {
    return (
      <div>
        {shown}
        {onSave === undefined ? null : (
          <div style={rowStyle}>
            <button type="button" disabled={disabled} onClick={() => {
              setProblem(false);
              setAsking(false);
              wantFocus.current = true;
              setTyping(boxOf(paragraph.text, table));
              onOpenChangeRef.current?.(true);
            }}>
              {t('paragraph_edit.edit')}
            </button>
            {undo !== null && onUndo !== undefined ? (
              <button type="button" disabled={disabled} onClick={() => {
                onUndo(paragraph.id, undo);
                if (!undoHeld) setUndo(null);
              }}>
                {t('paragraph_edit.undo')}
              </button>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  // The citations the box holds now, listed under it: each token on the draft's list once, by its draft-wide number
  // (one typed or pasted a moment ago too), then any whole mark written out in full in the box, by its short name.
  const tokensHeld = [...new Set(citeTokens(typing.box)
    .filter(({ token, n }) => table !== null && n >= 1 && n <= table.length && token === `{{cite:${String(n)}}}`)
    .map(({ n }) => n))]
    .sort((x, y) => x - y);
  const marksHeld = citeMarks(typing.box);
  const anyCites = tokensHeld.length > 0 || marksHeld.length > 0;
  // The short name of the citation that broken code names: a broken token names its number on the list; other code
  // names its authority, read from a whole mark of it in the stored paragraph, else from a known passage of it; null
  // when nothing says what it is (the code alone is shown then).
  const codeName = (code: string): string | null => {
    const n = tokenNumberOf(code);
    const listedMark = n === null ? undefined : table?.[n - 1];
    if (listedMark !== undefined) return render(listedMark);
    return authorityName(authorityOf(code));
  };
  const authorityName = (authorityId: string | null): string | null => {
    if (authorityId === null) return null;
    const stored = citeMarks(paragraph.text).find(({ mark }) => mark.startsWith(`{{cite:${authorityId}#`));
    if (stored !== undefined) return render(stored.mark);
    const passage = known?.get(authorityId)?.values().next().value;
    return passage === undefined ? null : render(`{{cite:${authorityId}#${passage}}}`);
  };

  return (
    <div>
      <div style={label === undefined ? textRowNoLabelStyle : textRowStyle}>
        {label === undefined ? null : <span style={labelStyle}>{label}</span>}
        <label
          style={label === undefined ? bodyStyle : { ...bodyStyle, gridColumn: 2 }}
          htmlFor={`${fieldId}-text`}
        >
          {t('paragraph_edit.text_label')}
        </label>
      </div>
      <textarea
        id={`${fieldId}-text`}
        ref={textRef}
        className="sheet-text"
        style={boxStyle}
        rows={phone ? PHONE_MIN_ROWS : Math.min(12, Math.max(3, Math.ceil(typing.box.length / 60)))}
        value={typing.box}
        // While the section is busy (its request in flight) an open box is read-only, not merely unsaveable: a reply
        // that brings new paragraph ids would otherwise strand words typed now. Words typed before Confirm and send
        // were asked about there. The Dictate bar holds its Insert for a disabled box in the same way.
        readOnly={disabled}
        onChange={(event) => {
          if (disabled) return;
          changeTo(editBox(event.target.value, table));
        }}
        onCopy={(event) => copyOut(event, false)}
        onCut={(event) => copyOut(event, true)}
        onPaste={pasteIn}
        onDragStart={dragOut}
        onKeyDown={(event) => {
          // Escape is Cancel: with unfinished words or dictation in progress it raises the choice, otherwise it
          // closes the box at once. Ctrl (or Cmd) with Enter saves, as many editors do.
          // While an input method is composing (Hindi typing), Escape and Enter belong to it: nothing here acts.
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            if (atRisk) setAsking(true);
            else discard();
          }
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            save();
          }
        }}
      />
      {!anyCites ? null : (
        // Each citation the box holds, by the short name the paper shows and the number its token carries, so a code
        // in the box has a meaning.
        <div className="paragraph-editor__note paragraph-editor__cites" data-cites="">
          <p id={`${fieldId}-cites`} style={noteStyle}>{t('design_m.cites_in_paragraph')}</p>
          {tokensHeld.length === 0 ? null : (
            <ol aria-labelledby={`${fieldId}-cites`} style={tokenListStyle} data-cite-tokens="">
              {tokensHeld.map((n) => (
                <li key={`token-${String(n)}`} value={n}>{`[${String(n)}] ${render(table?.[n - 1] ?? '')}`}</li>
              ))}
            </ol>
          )}
          {marksHeld.length === 0 ? null : (
            <ul aria-labelledby={`${fieldId}-cites`} style={citeListStyle} data-cite-marks="">
              {marksHeld.map(({ mark, start }) => <li key={`${mark}-${String(start)}`}>{render(mark)}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="muted paragraph-editor__notes" style={notesBlockStyle} data-editor-notes="">
        {tokensHeld.length === 0 ? null : (
          <p className="paragraph-editor__note" style={blockNoteStyle}>
            {t('design_p.cite_tokens_note', { token: `{{cite:${String(tokensHeld[0] ?? 1)}}}` })}
          </p>
        )}
        <p className="paragraph-editor__note" style={blockNoteStyle}>{t('paragraph_edit.new_paragraph_note')}</p>
        <p className="paragraph-editor__note" style={blockNoteStyle}>{t('paragraph_edit.marks_kept')}</p>
        <p className="paragraph-editor__note" style={blockNoteStyle}>{t('paragraph_edit.lapse_note')}</p>
      </div>
      <div style={rowStyle}>
        <BoxDictation
          boxRef={textRef}
          value={typing.box}
          onChange={(next) => {
            const text = editBox(next, table);
            setTyping(text);
            pendingEdits.set(key, { held: text, under: paragraph.text });
          }}
          boxKey={boxKey}
          disabled={disabled}
          label={dictationLabel}
          tab="draft"
        />
        <button type="button" className="btn-primary" onClick={() => save()} disabled={disabled}>
          {t('paragraph_edit.save')}
        </button>
        <button type="button" onClick={() => { if (atRisk) { setAsking(true); return; } discard(); }} disabled={disabled}>
          {t('paragraph_edit.cancel')}
        </button>
      </div>
      {asking && atRisk ? (
        <div style={choiceStyle}>
          <UnsavedChoice
            onSave={() => {
              setAsking(false);
              // While the bar is dictating into this box the box stays open after a save, so the dictated text
              // still has its target to go into. Otherwise Save stores the words and closes the box.
              if (dictating) {
                store();
                textRef.current?.focus();
              } else if (!save()) textRef.current?.focus();
            }}
            onKeep={() => { setAsking(false); textRef.current?.focus(); }}
            onDiscard={() => {
              // Discard drops the dictated words too, once the advocate has said so: the box that held them goes.
              if (dictating) bar?.discard();
              discard();
            }}
          />
        </div>
      ) : null}
      {ask === null ? null : (
        // Save stopped: each citation problem in plain words. Nothing is saved, and nothing in the box changes, until
        // the advocate chooses.
        <div role="group" aria-labelledby={`${fieldId}-cite-check`} className="callout callout--warn" style={choiceStyle}
          data-cite-guard="">
          <p id={`${fieldId}-cite-check`} role="alert" style={{ margin: 0 }}>{t('design_m.cite_check')}</p>
          <ul style={problemListStyle} data-cite-problems="">
            {ask.problems.gone.map((mark, index) => (
              <li key={`gone-${String(index)}`}>{t('design_m.cite_problem_gone', { name: render(mark) })}</li>
            ))}
            {ask.problems.malformed.map((span) => {
              const name = codeName(span.text);
              return (
                <li key={`bad-${String(span.start)}`}>
                  {name === null
                    ? t('design_m.cite_problem_malformed', { code: span.text })
                    : t('design_m.cite_problem_malformed_named', { name, code: span.text })}
                </li>
              );
            })}
            {ask.problems.unknown.map((entry) => (
              <li key={`unknown-${String(entry.start)}`}>
                {entry.foreign === true
                  ? t('design_f1.cite_problem_foreign_token', { code: entry.mark })
                  : entry.token === true
                  ? t('design_p.cite_problem_unknown_number', { code: entry.mark })
                  : entry.authorityKnown
                    ? t('design_m.cite_problem_unknown_passage', { name: render(entry.mark), code: entry.mark })
                    : t('design_m.cite_problem_unknown_authority', { code: entry.mark })}
              </li>
            ))}
          </ul>
          {ask.undoAsk === true ? (
            // The one question before Undo replaces the words: Undo, or Keep editing (the safe choice, focused).
            <div role="group" aria-labelledby={`${fieldId}-cite-undo`} data-cite-undo-ask="">
              <p id={`${fieldId}-cite-undo`} style={{ margin: 0 }}>{t('design_m.cite_undo_ask')}</p>
              <div style={rowStyle}>
                <button type="button" onClick={undoChanges}>{t('paragraph_edit.undo')}</button>
                <button type="button" className="btn-primary" ref={undoKeepRef} onClick={keepEditing}>
                  {t('design_m.cite_keep_editing')}
                </button>
              </div>
            </div>
          ) : (
            <div style={rowStyle}>
              <button type="button" className="btn-primary" onClick={keepEditing}>{t('design_m.cite_keep_editing')}</button>
              <button type="button" onClick={askUndo}>{t('design_m.cite_undo_changes')}</button>
              {mayDropGone(ask.problems) && typing.raw === ask.value.raw ? (
                <button type="button" onClick={saveWithout}>
                  {t('design_m.cite_save_without', { name: ask.problems.gone.map((mark) => render(mark)).join(', ') })}
                </button>
              ) : null}
            </div>
          )}
        </div>
      )}
      {citeUndone ? (
        <p role="status" className="paragraph-editor__note" style={noteStyle} data-cite-undone="">
          {t('design_m.cite_undone')}
        </p>
      ) : null}
      {problem ? <p role="alert" style={problemStyle}>{t('paragraph_edit.blank')}</p> : null}
      {refusedBusy && disabled ? <p role="status" className="paragraph-editor__note" style={noteStyle}>{t('design_v.save_refused_busy')}</p> : null}
    </div>
  );
};

/** The props of a paragraph editor inside a section of the draft: the section is required. */
export type SectionParagraphEditorProps = ParagraphEditorProps & { sectionId: string };

/**
 * The paragraph editor as the app's own screens use it (the paper and the section cards). The section is required, so
 * no in-app caller can fall back to the section-less unsaved id 'paragraph::<id>' and the old box key, which the
 * card's revealer and the redraft and send guards never match. ParagraphEditor itself keeps it optional for an
 * editor used on its own.
 */
export const SectionParagraphEditor = (props: SectionParagraphEditorProps) => <ParagraphEditor {...props} />;
