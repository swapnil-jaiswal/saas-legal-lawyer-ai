// C7: the case page. It shows the case name, when the register was last synced and the papers of the case. A change
// that the store or the caller refuses says so, and leaves the screen and the words typed in it as they were. A press
// that is still waiting for its answer does nothing when pressed again.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FC } from 'react';
import { paperRows, setFiledMark, setPurpose } from '@arzi/core/casePapers';
import type { PaperRow } from '@arzi/core/casePapers';
import { paperStateOf } from '@arzi/core/caseMembership';
import type { CasePaperState, CaseRecord, CaseStamp, FiledMark } from '@arzi/core/caseTypes';
import type { CasePageProps } from '../../contractCaseRegister';
import { PaperList } from './PaperList';
import { stampDay } from './stampDay';
import './CasePage.css';

// The state of a paper that has never been in a case: in, with no item links.
const NO_STATE: CasePaperState = { version: 1, state: 'in', links: [] };

export const CasePage: FC<CasePageProps & { onReload?(): void }> = ({ t, state, now, deviceId, newId, onOpenPaper,
  onWritePaperState, onReload }) => {
  // The presses that were not saved, by key, so a stored answer for one paper never hides a refusal of another.
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  const waiting = useRef(new Set<string>());
  const record = state.record;
  // A deleted case is an empty marker: no paper, title or purpose box is drawn for it, so nothing can be typed into it.
  const caseRecord: CaseRecord | null = record !== null && record !== 'missing' && !record.deleted ? record : null;
  // A refusal belongs to the case it was made in: another case opened here starts with no refused press.
  const caseId = caseRecord?.id ?? null;
  const caseIdNow = useRef<string | null>(caseId);
  caseIdNow.current = caseId;
  useEffect(() => { setRefused(new Set()); }, [caseId]);
  const rows = useMemo<PaperRow[]>(
    () => (caseRecord === null ? [] : paperRows(caseRecord, state.papers)),
    [caseRecord, state.papers],
  );

  // Runs one press. A second press with the same key, while the first still waits, does nothing.
  const press = (key: string, run: () => Promise<boolean>): void => {
    if (waiting.current.has(key)) return;
    waiting.current.add(key);
    const at = caseIdNow.current;
    const notSaved = (): void => { if (caseIdNow.current === at) setRefused((before) => new Set(before).add(key)); };
    setRefused((before) => new Set([...before].filter((one) => one !== key)));
    run()
      .then((stored) => { if (!stored) notSaved(); })
      .catch(notSaved)
      .finally(() => { waiting.current.delete(key); });
  };
  const stamp = (): CaseStamp => ({ at: now(), device: deviceId, newId });
  const rowOf = (draftId: string): PaperRow | undefined => rows.find((row) => row.draftId === draftId);
  const titleOf = (draftId: string): string => rowOf(draftId)?.title ?? '';

  // A paper with no row in the record would vanish once taken out, so its row is added first. The row carries no
  // purpose, so it can't replace one typed on another device, and a row that has come meanwhile is left as it is.
  // If the record refuses the change, the paper stays where it is.
  const writeState = (draftId: string, next: CasePaperState['state']): void => {
    const paper = state.papers.find((item) => item.meta.id === draftId);
    if (paper === undefined) return;
    const current = paperStateOf(paper.body) ?? NO_STATE;
    const held = caseRecord !== null && caseRecord.papers.some((one) => one.draftId === draftId);
    press(`link:${draftId}`, async () => {
      if (next === 'taken_out' && !held) {
        const title = titleOf(draftId);
        const added = await state.change((rec) => (rec.deleted || rec.papers.some((one) => one.draftId === draftId) ? rec : {
          ...rec,
          papers: [...rec.papers, { draftId, title: { value: title, at: now(), device: deviceId }, purpose: null, filed: [] }],
        }));
        if (!added) return false;
      }
      return onWritePaperState(draftId, { ...current, state: next });
    });
  };

  return (
    <div className="case-page">
      <h1 className="case-page__title">{t('case_register.open')}</h1>
      {caseRecord !== null && !caseRecord.deleted && caseRecord.name.value !== ''
        ? <h2 className="case-page__name">{caseRecord.name.value}</h2>
        : null}
      {record === 'missing' ? <p role="status">{t('case_register.missing')}</p> : null}
      {record !== null && record !== 'missing' && record.deleted ? <p role="status">{t('case_register.deleted')}</p> : null}
      {state.lastSyncedAt !== null
        ? <p>{t('case_register.last_synced', { when: stampDay(state.lastSyncedAt, t) })}</p>
        : null}
      {state.error !== null ? <p role="alert">{state.error}</p> : null}
      {record === null && state.error !== null && onReload !== undefined
        ? <button type="button" onClick={() => onReload()}>{t('case_register.read_again')}</button>
        : null}
      {refused.size > 0 ? <p role="alert">{t('case_register.error.not_saved')}</p> : null}
      {caseRecord === null ? null : (
        <PaperList
          t={t}
          rows={rows}
          onOpen={(draftId) => { onOpenPaper(draftId); }}
          onPurpose={(draftId, purpose) => {
            press(`purpose:${draftId}`, () => state.change((rec) => setPurpose(rec, draftId, titleOf(draftId), purpose, stamp())));
          }}
          onFiled={(draftId, mark: FiledMark) => {
            press(`filed:${draftId}`, () => state.change((rec) => setFiledMark(rec, draftId, titleOf(draftId), mark, stamp())));
          }}
          onTakeOut={(draftId) => { writeState(draftId, 'taken_out'); }}
          onUndo={(draftId) => { writeState(draftId, 'in'); }}
        />
      )}
    </div>
  );
};
