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
import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Paragraph } from '@arzi/core/matter';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { UnsavedChoice } from '../../ui/UnsavedChoice';
import { UnsavedEditsContext, useReportUnsaved } from '../../app/unsavedEdits';
import { BoxDictation } from '../dictation/BoxDictation';
import { useDictationBar } from '../dictation/dictationBar';
import type { DictationBarPhase } from '../dictation/dictationBar';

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

const labelStyle: CSSProperties = { fontWeight: 600, fontSize: 13, color: 'var(--ink-soft)', textAlign: 'right' };

const bodyStyle: CSSProperties = { minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' };

const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 6 };

const boxStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0, padding: '6px 8px',
};

const noteStyle: CSSProperties = { margin: '2px 0 0', fontSize: 12 };

const problemStyle: CSSProperties = { margin: '4px 0 0', fontSize: 13, color: 'var(--danger)' };

const choiceStyle: CSSProperties = { marginTop: 8 };

// Unfinished words stay in the browser, keyed by the open draft, the section and the paragraph, so a switch of tab
// (which unmounts this card) does not lose them. Paragraph ids repeat across sections (Facts and Grounds may both
// hold a p1), so the section is part of every key. They are never sent anywhere, and Save or Cancel clears them.
const pendingEdits = new Map<string, string>();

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
}

export const ParagraphEditor = ({
  paragraph, label, sectionId, sectionTitle, position, closing, openSignal, render, disabled, onSave, onUndo,
  open, onOpenChange, focusOnOpen = false, onFocused, undoSnapshot,
}: ParagraphEditorProps) => {
  const t = useT();
  const fieldId = useId();
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const [held, setTyping] = useState<string | null>(() => {
    const kept = pendingEdits.get(pendingKey(sectionId, paragraph.id)) ?? null;
    if (open === false) return null;
    return open === true ? kept ?? paragraph.text : kept;
  });
  // Another revision came into force under the same paragraph id (a redraft that kept the ids, an earlier revision
  // chosen): a box that still holds just the words it opened with takes the new stored words, so it never shows the
  // old ones and never reports them as the advocate's unsaved edit. Words the advocate typed stay as they are.
  // Adjusted while rendering (React's way of following a prop), so no render ever shows the old words as pending.
  const [openedWith, setOpenedWith] = useState(paragraph.text);
  if (openedWith !== paragraph.text) {
    setOpenedWith(paragraph.text);
    if (held !== null && held.trim() === openedWith.trim()) setTyping(paragraph.text);
  }
  // The same for the copy held in the browser: words that only repeat the old stored text are no edit of the new.
  const storedBefore = useRef(paragraph.text);
  useEffect(() => {
    const before = storedBefore.current;
    storedBefore.current = paragraph.text;
    if (before === paragraph.text) return;
    const key = pendingKey(sectionId, paragraph.id);
    if (pendingEdits.get(key)?.trim() === before.trim()) pendingEdits.delete(key);
  }, [sectionId, paragraph.id, paragraph.text]);
  // Closed by the workspace: nothing is open here in the same render, so the two views never hold one box at once.
  const typing = open === false ? null : held;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  // Opened or closed by the workspace: an opened box takes the unfinished words held in the browser (typed in the
  // other view), else the stored ones; a closed one forgets its copy, but never the words held in the browser.
  useEffect(() => {
    if (open === undefined) return;
    if (open) setTyping((current) => current ?? pendingEdits.get(pendingKey(sectionId, paragraph.id)) ?? paragraph.text);
    else setTyping(null);
  }, [open, sectionId, paragraph.id, paragraph.text]);
  // A closed box that finds unfinished words held for it (a draft opened again) asks the workspace to open it, once.
  useEffect(() => {
    if (open === false && pendingEdits.has(pendingKey(sectionId, paragraph.id))) onOpenChangeRef.current?.(true);
    // Only when it first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [problem, setProblem] = useState(false);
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
    setTyping((current) => current ?? paragraph.text);
    onOpenChangeRef.current?.(true);
  }, [openSignal, paragraph.text]);
  const key = pendingKey(sectionId, paragraph.id);
  const boxKey = paragraphBoxKey(sectionId, paragraph.id);
  // The words differ from what the box opened with (the draft's stored text) once the ends are trimmed, as Save reads.
  const pending = typing !== null && typing.trim() !== paragraph.text;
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
    unsavedStore?.report(unsavedId, null);
    pendingEdits.delete(key);
    setAsking(false);
    setTyping(null);
    onOpenChangeRef.current?.(false);
  };

  // Stores the words as typed, keeping the box open: only the ends are trimmed, and blank words are refused here, so
  // an edit never empties a paragraph the file has to print. It answers whether the words are stored (or needed no
  // storing): a refusal keeps the box and its words open, so a guarded change of stage or Close does not go ahead.
  const store = (): boolean => {
    if (typing === null) return true;
    // While the section is busy (being drafted or redrafted) Save is disabled, and every way of saving (Ctrl+Enter,
    // the unsaved choice, a guarded change of stage) refuses the same way: an edit stored now would go into the
    // revision the reply is about to replace. The words stay in the box, and a status line says why.
    if (disabled) {
      setRefusedBusy(true);
      return false;
    }
    const text = typing.trim();
    if (text === '') {
      setProblem(true);
      return false;
    }
    if (text === paragraph.text) {
      setProblem(false);
      pendingEdits.delete(key);
      return true;
    }
    // The core edit decides the ids of new parts and returns the snapshot for Undo; the box never works them out.
    const returned = onSave?.(paragraph.id, typing);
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
  const save = (): boolean => {
    if (!store()) return false;
    unsavedStore?.report(unsavedId, null);
    setAsking(false);
    setTyping(null);
    onOpenChangeRef.current?.(false);
    return true;
  };

  // Report the unfinished words so the workspace can guard a change of stage or Close; nothing is reported once the
  // words match the stored ones again or the card leaves the screen.
  useReportUnsaved(unsavedId, pending ? { save, discard } : null);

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
              setTyping(paragraph.text);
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
        rows={Math.min(12, Math.max(3, Math.ceil(typing.length / 60)))}
        value={typing}
        // While the section is busy (its request in flight) an open box is read-only, not merely unsaveable: a reply
        // that brings new paragraph ids would otherwise strand words typed now. Words typed before Confirm and send
        // were asked about there. The Dictate bar holds its Insert for a disabled box in the same way.
        readOnly={disabled}
        onChange={(event) => {
          if (disabled) return;
          const value = event.target.value;
          setTyping(value);
          pendingEdits.set(key, value);
        }}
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
      <p style={noteStyle}>{t('paragraph_edit.new_paragraph_note')}</p>
      <div style={rowStyle}>
        <BoxDictation
          boxRef={textRef}
          value={typing}
          onChange={(next) => {
            setTyping(next);
            pendingEdits.set(key, next);
          }}
          boxKey={boxKey}
          disabled={disabled}
          label={dictationLabel}
          tab="draft"
        />
        <button type="button" className="btn-primary" onClick={save} disabled={disabled}>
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
      {problem ? <p role="alert" style={problemStyle}>{t('paragraph_edit.blank')}</p> : null}
      {refusedBusy && disabled ? <p role="status" style={noteStyle}>{t('design_v.save_refused_busy')}</p> : null}
      <p className="muted" style={noteStyle}>{t('paragraph_edit.marks_kept')}</p>
      <p className="muted" style={noteStyle}>{t('paragraph_edit.lapse_note')}</p>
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
