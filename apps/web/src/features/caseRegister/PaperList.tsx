// C7: the paper list of a case. The purpose line is typed by the advocate and never filled by code. Words typed in it
// stay in the box until they are stored, so a re-render with new rows or a refused save loses nothing, and the guard
// asks before another screen takes the box away.
import { useId, useRef, useState } from 'react';
import type { FC } from 'react';
import type { PaperRow } from '@arzi/core/casePapers';
import type { FiledMark } from '@arzi/core/caseTypes';
import type { PaperListProps } from '../../contractCaseRegister';
import { useReportUnsaved } from '../../app/unsavedEdits';
import type { T } from '../../contractNext';
import { docTypeName } from '../doctype/docTypeName';

type ItemProps = Omit<PaperListProps, 'rows'> & { row: PaperRow };

// A second press of one button within this many milliseconds is the same press.
const PRESS_GAP_MS = 400;
const FILED_MARKS: readonly FiledMark[] = ['as_it_stands', 'changed_after_download', 'not_set'];

const stateWord = (t: T, state: PaperRow['state']): string => {
  if (state === 'being_drafted') return t('status.in_progress');
  if (state === 'ready') return t('status.ready');
  if (state === 'filed') return t('status.filed');
  return t(state === 'removed' ? 'case_register.paper.removed' : 'case_register.paper.taken_out');
};

const PaperItem: FC<ItemProps> = ({ t, row, onOpen, onPurpose, onFiled, onTakeOut, onUndo }) => {
  const fieldId = useId();
  const [text, setText] = useState(row.purpose);
  // The purpose as it was last seen stored. A purpose changed elsewhere follows the box only while the box holds
  // nothing the advocate has not saved.
  const [seen, setSeen] = useState(row.purpose);
  if (seen !== row.purpose) {
    setSeen(row.purpose);
    if (text === seen) setText(row.purpose);
  }
  const dirty = text !== row.purpose;
  // A refused change leaves the row as it was and the list cannot see the answer. So a press only ignores a second
  // press of the same button that comes within a short gap; a slow answer is held by the case page.
  const lastPress = useRef<Record<string, number>>({});
  const pressOnce = (key: string, run: () => void): void => {
    const now = Date.now();
    if (now - (lastPress.current[key] ?? 0) < PRESS_GAP_MS) return;
    lastPress.current[key] = now;
    run();
  };

  const save = (): void => {
    if (!dirty) return;
    pressOnce('save', () => { onPurpose(row.draftId, text); });
  };
  // The guard's save answers false: the words are not known to be stored yet, so the guarded action waits and the
  // advocate sees the box still holding them.
  const guardSave = (): boolean => {
    if (dirty) onPurpose(row.draftId, text);
    return !dirty;
  };
  useReportUnsaved(
    `purpose:${row.draftId}`,
    dirty ? { save: guardSave, discard: () => { setText(row.purpose); }, label: t('case_register.purpose') } : null,
  );

  const live = row.state !== 'removed' && row.state !== 'taken_out';
  const takeOut = (): void => {
    pressOnce('takeOut', () => { onTakeOut(row.draftId); });
  };
  const undo = (): void => {
    pressOnce('undo', () => { onUndo(row.draftId); });
  };
  const markFiled = (mark: FiledMark): void => {
    if (row.filed === mark) return;
    pressOnce('filed', () => { onFiled(row.draftId, mark); });
  };

  return (
    <article style={{ display: 'grid', gap: 8, padding: '12px 0', borderTop: '1px solid #ddd' }}>
      <h3 style={{ margin: 0, fontSize: '1.0625rem', overflowWrap: 'anywhere' }}>{row.title}</h3>
      <p style={{ margin: 0 }}>
        {row.docType === null ? null : `${docTypeName(row.docType, t)} · `}
        {stateWord(t, row.state)}
      </p>
      {row.relief.trim() === '' ? null : (
        <p style={{ margin: 0 }}>
          <span>{t('case_register.relief')}</span>{' '}
          <span style={{ overflowWrap: 'anywhere' }}>{row.relief}</span>
        </p>
      )}
      {live ? (
        <div style={{ display: 'grid', gap: 4 }}>
          <label htmlFor={`${fieldId}-purpose`}>{t('case_register.purpose')}</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input
              id={`${fieldId}-purpose`}
              type="text"
              value={text}
              style={{ flex: '1 1 180px', minWidth: 0 }}
              onChange={(event) => { setText(event.target.value); }}
            />
            <button type="button" disabled={!dirty} onClick={save}>{t('case_register.save')}</button>
          </div>
        </div>
      ) : null}
      {live ? (
        <fieldset style={{ display: 'flex', flexWrap: 'wrap', gap: 12, border: 0, padding: 0, margin: 0 }}>
          {FILED_MARKS.map((mark) => (
            <label key={mark} style={{ display: 'flex', alignItems: 'center', gap: 4, minHeight: 44 }}>
              <input
                type="radio"
                name={`${fieldId}-filed`}
                value={mark}
                checked={row.filed === mark}
                onChange={() => { markFiled(mark); }}
              />
              {t(`case_register.filed.${mark}`)}
            </label>
          ))}
        </fieldset>
      ) : null}
      {row.holdsCorrected ? <p style={{ margin: 0 }}>{t('case_register.paper.holds_corrected')}</p> : null}
      {row.copies.map((copy) => (
        <p key={copy} style={{ margin: 0 }}>{t('case_register.paper.conflict_copy')}</p>
      ))}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {row.state === 'removed' ? null : <button type="button" onClick={() => { onOpen(row.draftId); }}>{t('authorities.open')}</button>}
        {live ? <button type="button" onClick={takeOut}>{t('case_register.take_out')}</button> : null}
        {row.state === 'taken_out' ? <button type="button" onClick={undo}>{t('case_register.take_out_undo')}</button> : null}
      </div>
    </article>
  );
};

export const PaperList: FC<PaperListProps> = ({ t, rows, onOpen, onPurpose, onFiled, onTakeOut, onUndo }) => (
  <section>
    <h2 style={{ fontSize: '1.125rem', margin: '16px 0 4px' }}>{t('case_register.papers_heading')}</h2>
    {rows.map((row) => (
      <PaperItem key={row.draftId} t={t} row={row} onOpen={onOpen} onPurpose={onPurpose} onFiled={onFiled}
        onTakeOut={onTakeOut} onUndo={onUndo} />
    ))}
  </section>
);
