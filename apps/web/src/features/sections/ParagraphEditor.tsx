// One drafted paragraph, as the advocate reads it and as the advocate changes it by hand (piece N1).
//
// The box holds the draft's own stored text: real names, and the marks of an authority and of a paragraph exactly as
// the draft keeps them. What the card shows in its place (a citation's short form, a cross-reference turned into the
// number the file prints) is for reading only and is never written back, so an edit never turns a name into a mask or
// a mark into the words it stands for.
//
// Save writes the words, Cancel puts the old ones back on the screen, and one step of undo puts them back in the
// draft. The card owns none of that: every change is reported to the workspace, which stores it the usual way.
import { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Paragraph } from '@arzi/core/matter';
import { splitEditedParagraph, type ParagraphSnapshot } from '@arzi/core/paragraphEdit';
import { useT } from '../../i18n/language';

const textRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', minWidth: 0 };

const labelStyle: CSSProperties = { flex: 'none', fontWeight: 600, fontSize: 13, color: '#555' };

const bodyStyle: CSSProperties = {
  flex: '1 1 12rem', minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
};

const badgeStyle: CSSProperties = {
  flex: 'none', fontSize: 12, padding: '1px 6px', border: '1px solid #4a6fa5', borderRadius: 4, color: '#26456a',
};

const rowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 6 };

const boxStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0, font: 'inherit', padding: '6px 8px',
};

const noteStyle: CSSProperties = { margin: '2px 0 0', fontSize: 12, color: '#666' };

const problemStyle: CSSProperties = { margin: '4px 0 0', fontSize: 13, color: '#a33' };

export interface ParagraphEditorProps {
  paragraph: Paragraph;
  /** The label the advocate reads (A, 1, 2 ...), never a number this component works out. */
  label: string | undefined;
  /** Turns stored text into text for the screen. Used for reading only, never for the box. */
  render(text: string): string;
  /** A run of the section is in flight: nothing is changed meanwhile. */
  disabled: boolean;
  /** The workspace writes the words. Absent: the paragraph is read only, as before. */
  onSave?(paragraphId: string, text: string): void;
  /** The workspace puts back the snapshot the save replaced. */
  onUndo?(paragraphId: string, before: ParagraphSnapshot): void;
}

export const ParagraphEditor = ({ paragraph, label, render, disabled, onSave, onUndo }: ParagraphEditorProps) => {
  const t = useT();
  const fieldId = useId();
  const [typing, setTyping] = useState<string | null>(null);
  const [problem, setProblem] = useState(false);
  // One step of undo: the words this box last replaced, held only until the next save or a reload of the card.
  const [undo, setUndo] = useState<ParagraphSnapshot | null>(null);

  const edited = paragraph.editedBy === 'advocate';
  // The draft's own text as the card shows it, and the mark that says whose words these are.
  const shown = (
    <div style={textRowStyle}>
      {label === undefined ? null : <span style={labelStyle}>{label}</span>}
      <span style={bodyStyle}>{render(paragraph.text)}</span>
      {edited ? <span style={badgeStyle}>{t('paragraph_edit.edited_by_you')}</span> : null}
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
      setTyping(null);
      return;
    }
    const next: ParagraphSnapshot = { text: paragraph.text, editedBy: paragraph.editedBy, editedAt: paragraph.editedAt };
    // A blank line in the box makes new paragraphs on save; the snapshot holds them so one undo puts them away again.
    const added = splitEditedParagraph(paragraph.id, typing).slice(1).map((part) => ({ id: part.id, text: part.text }));
    if (added.length > 0) next.added = added;
    setUndo(next);
    setProblem(false);
    setTyping(null);
    onSave?.(paragraph.id, typing);
  };

  return (
    <div>
      <div style={textRowStyle}>
        {label === undefined ? null : <span style={labelStyle}>{label}</span>}
        <label style={{ ...bodyStyle, flex: '1 1 100%' }} htmlFor={`${fieldId}-text`}>
          {t('paragraph_edit.text_label')}
        </label>
      </div>
      <textarea
        id={`${fieldId}-text`}
        style={boxStyle}
        rows={Math.min(12, Math.max(3, Math.ceil(typing.length / 60)))}
        value={typing}
        autoFocus
        onChange={(event) => setTyping(event.target.value)}
        onKeyDown={(event) => {
          // Escape leaves the words as they were; Ctrl (or Cmd) with Enter saves, as many editors do.
          if (event.key === 'Escape') {
            event.preventDefault();
            setProblem(false);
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
        <button type="button" className="btn-primary" onClick={save} disabled={disabled}>
          {t('paragraph_edit.save')}
        </button>
        <button type="button" onClick={() => { setProblem(false); setTyping(null); }} disabled={disabled}>
          {t('paragraph_edit.cancel')}
        </button>
      </div>
      {problem ? <p role="alert" style={problemStyle}>{t('paragraph_edit.blank')}</p> : null}
      <p style={noteStyle}>{t('paragraph_edit.marks_kept')}</p>
      <p style={noteStyle}>{t('paragraph_edit.lapse_note')}</p>
    </div>
  );
};
