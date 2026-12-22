// C3b-3: "Add to a case". Names both sides before the link is made. A case name typed for a new case is reported as
// unsaved until it is saved or discarded.
import { useId, useRef, useState } from 'react';
import type { FC } from 'react';
import { useReportUnsaved } from '../../app/unsavedEdits';
import type { JoinCaseProps } from '../../contractCaseRegister';
import './addToRegister.css';

export const JoinCase: FC<JoinCaseProps> = ({ t, paperTitle, cases, onJoin, onStart, onCancel }) => {
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState('');
  // A press after the first one does nothing until the choice or the name changes.
  const sent = useRef(false);
  const base = useId();
  const picked = cases.find((c) => c.id === chosen) ?? null;

  const join = (caseId: string) => {
    if (sent.current) return;
    sent.current = true;
    onJoin(caseId);
  };
  const start = (): boolean => {
    const trimmed = name.trim();
    if (sent.current || trimmed === '') return false;
    sent.current = true;
    onStart(trimmed);
    return true;
  };

  useReportUnsaved('edit:join-case-name', name.trim() === '' ? null : {
    save: start,
    discard: () => { sent.current = false; setName(''); },
    label: t('case_register.start_case'),
  });

  return (
    <section className="case-register-form">
      <fieldset>
        <legend>{t('case_register.add_to_case')}</legend>
        {cases.map((c) => (
          <div key={c.id} className="case-register-choice">
            <label>
              <input type="radio" name={`${base}-case`} value={c.id} checked={chosen === c.id}
                onChange={() => { sent.current = false; setChosen(c.id); }} />
              <span>{c.name}</span>
            </label>
            <span className="muted">{c.papers}</span>
          </div>
        ))}
      </fieldset>
      <div className="case-register-actions">
        {picked === null ? null : (
          <button type="button" onClick={() => join(picked.id)}>
            {t('case_register.join_confirm', { paper: paperTitle, case: picked.name, count: picked.papers })}
          </button>
        )}
      </div>
      <fieldset>
        <legend>{t('case_register.start_case')}</legend>
        <label htmlFor={`${base}-name`}>{t('case_register.case_name')}</label>
        <input id={`${base}-name`} type="text" value={name} onChange={(e) => { sent.current = false; setName(e.target.value); }} />
        <div className="case-register-actions">
          <button type="button" disabled={name.trim() === ''} onClick={() => { start(); }}>
            {t('case_register.start_case')}
          </button>
        </div>
      </fieldset>
      <div className="case-register-actions">
        <button type="button" onClick={onCancel}>{t('case_register.cancel')}</button>
      </div>
    </section>
  );
};
