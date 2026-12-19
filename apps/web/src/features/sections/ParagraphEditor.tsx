// One drafted paragraph, as the advocate reads it and as the advocate changes it by hand (piece N1).
//
// The box holds the draft's own stored text: real names, and the marks of an authority and of a paragraph exactly as
// the draft keeps them. What the card shows in its place (a citation's short form, a cross-reference turned into the
// number the file prints) is for reading only and is never written back, so an edit never turns a name into a mask or
// a mark into the words it stands for.
//
// Save writes the words, Cancel puts the old ones back on the screen, and one step of undo puts them back in the
// draft. The card owns none of that: every change is reported to the workspace, which stores it the usual way.
import { useId, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Paragraph } from '@arzi/core/matter';
import type { ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import { useT } from '../../i18n/language';
import { Icon } from '../../ui/Icon';
import { BoxDictation } from '../dictation/BoxDictation';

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

// Unfinished words stay in the browser, keyed by the open draft and the paragraph, so a switch of tab (which unmounts
// this card) does not lose them. They are never sent anywhere, and Save or Cancel clears them.
const pendingEdits = new Map<string, string>();

// The open draft's random id from the address, never a title or any word of the draft. Empty when there is none.
const draftScope = (): string => {
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  const match = /^#\/draft\/([A-Za-z0-9_-]{1,64})\//.exec(hash);
  return match?.[1] ?? '';
};

const pendingKey = (paragraphId: string): string => `${draftScope()}\u0000${paragraphId}`;

/** Clears unfinished words held in the browser. For tests and for a fresh session of the same page. */
export const resetPendingParagraphEdits = (): void => {
  pendingEdits.clear();
};

export interface ParagraphEditorProps {
  paragraph: Paragraph;
  /** The label the advocate reads (A, 1, 2 ...), never a number this component works out. */
  label: string | undefined;
  /** Turns stored text into text for the screen. Used for reading only, never for the box. */
  render(text: string): string;
  /** A run of the section is in flight: nothing is changed meanwhile. */
  disabled: boolean;
  /** The workspace writes the words and returns the snapshot core recorded for Undo. Absent: read only. */
  onSave?(paragraphId: string, text: string): ParagraphSnapshot | null | void;
  /** The workspace puts back the snapshot the save replaced. */
  onUndo?(paragraphId: string, before: ParagraphSnapshot): void;
}

export const ParagraphEditor = ({ paragraph, label, render, disabled, onSave, onUndo }: ParagraphEditorProps) => {
  const t = useT();
  const fieldId = useId();
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const [typing, setTyping] = useState<string | null>(() => pendingEdits.get(pendingKey(paragraph.id)) ?? null);
  const [problem, setProblem] = useState(false);
  // One step of undo: the words this box last replaced, held only until the next save or a reload of the card.
  const [undo, setUndo] = useState<ParagraphSnapshot | null>(null);
  const key = pendingKey(paragraph.id);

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
            <button type="button" onClick={() => { setProblem(false); setTyping(paragraph.text); }} disabled={disabled}>
              {t('paragraph_edit.edit')}
            </button>
            {undo !== null && onUndo !== undefined ? (
              <button type="button" disabled={disabled} onClick={() => {
                onUndo(paragraph.id, undo);
                setUndo(null);
              }}>
                {t('paragraph_edit.undo')}
              </button>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  // Save keeps the words as typed: only the ends are trimmed, and blank words are refused here, so an edit never
  // empties a paragraph the file has to print.
  const save = (): void => {
    const text = typing.trim();
    if (text === '') {
      setProblem(true);
      return;
    }
    if (text === paragraph.text) {
      setProblem(false);
      pendingEdits.delete(key);
      setTyping(null);
      return;
    }
    // The core edit decides the ids of new parts and returns the snapshot for Undo; the box never works them out.
    const returned = onSave?.(paragraph.id, typing);
    const before = returned === undefined
      ? { text: paragraph.text, editedBy: paragraph.editedBy, editedAt: paragraph.editedAt }
      : returned;
    if (before !== null) setUndo(before);
    setProblem(false);
    pendingEdits.delete(key);
    setTyping(null);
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
        rows={Math.min(12, Math.max(3, Math.ceil(typing.length / 60)))}
        value={typing}
        autoFocus
        onChange={(event) => {
          const value = event.target.value;
          setTyping(value);
          pendingEdits.set(key, value);
        }}
        onKeyDown={(event) => {
          // Escape leaves the words as they were; Ctrl (or Cmd) with Enter saves, as many editors do.
          if (event.key === 'Escape') {
            event.preventDefault();
            setProblem(false);
            pendingEdits.delete(key);
            setTyping(null);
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
          boxKey={`paragraph:${paragraph.id}:text`}
          disabled={disabled}
          placement="bar"
          label={t('paragraph_edit.text_label')}
        />
        <button type="button" className="btn-primary" onClick={save} disabled={disabled}>
          {t('paragraph_edit.save')}
        </button>
        <button type="button" onClick={() => { setProblem(false); pendingEdits.delete(key); setTyping(null); }} disabled={disabled}>
          {t('paragraph_edit.cancel')}
        </button>
      </div>
      {problem ? <p role="alert" style={problemStyle}>{t('paragraph_edit.blank')}</p> : null}
      <p className="muted" style={noteStyle}>{t('paragraph_edit.marks_kept')}</p>
      <p className="muted" style={noteStyle}>{t('paragraph_edit.lapse_note')}</p>
    </div>
  );
};
