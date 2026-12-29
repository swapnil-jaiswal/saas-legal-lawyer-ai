// C3b-3: "Add to a case". Names both sides before the link is made. A case name typed for a new case is reported as
// unsaved until it is saved or discarded.
import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { FC } from 'react';
import { UnsavedEditsContext, useReportUnsaved } from '../../app/unsavedEdits';
import type { JoinCaseProps } from '../../contractCaseRegister';
import './addToRegister.css';

const ID = 'edit:join-case-name';

export const JoinCase: FC<JoinCaseProps> = ({ t, paperTitle, cases, onJoin, onStart, onCancel }) => {
  const [chosen, setChosen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const latestName = useRef(name);
  latestName.current = name;
  const [refused, setRefused] = useState(false);
  const edits = useContext(UnsavedEditsContext);
  // A join or a start that is running holds the screen: a press does nothing until its answer comes.
  const busy = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const base = useId();
  const picked = cases.find((c) => c.id === chosen) ?? null;

  // Runs the save and answers whether it was started. A stored save runs `done`; a refused or failed one shows the
  // not-saved words and keeps everything typed. A screen that has closed starts nothing.
  const run = (save: () => Promise<boolean>, done: () => void): boolean => {
    if (busy.current || !live.current) return false;
    busy.current = true;
    setRefused(false);
    let answer: Promise<boolean>;
    try {
      answer = Promise.resolve(save());
    } catch {
      answer = Promise.resolve(false);
    }
    const finish = (ok: boolean) => {
      busy.current = false;
      if (ok) done();
      else if (live.current) setRefused(true);
    };
    answer.then((ok) => finish(ok === true), () => finish(false));
    return true;
  };
  const join = (caseId: string) => {
    // Once the paper has joined a case, a name typed for a new case has no use, and saving it would start a second case.
    run(() => onJoin(caseId), () => {
      setName('');
      edits?.report(ID, null);
    });
  };
  const start = (): boolean => {
    const typed = name.trim();
    if (typed === '') return false;
    return run(() => onStart(typed), () => {
      // A stored start leaves no typed name to keep, unless the name was changed since. Said here also while the screen
      // still stands: the start may close it in the same step, before the effect that would take the name off.
      if (latestName.current === name) edits?.report(ID, null);
      if (!live.current) return;
      setName((current) => (current === name ? '' : current));
    });
  };

  // The guard's save starts the save and answers false: the name goes once it is stored, and the next press goes through.
  useReportUnsaved(ID, name.trim() === '' ? null : {
    save: () => { start(); return false; },
    discard: () => { setName(''); },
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
                onChange={() => setChosen(c.id)} />
              <span>{c.name}</span>
            </label>
            <span className="muted">
              {t(c.papers === 1 ? 'case_register.paper_count_one' : 'case_register.paper_count_many', { count: c.papers })}
            </span>
          </div>
        ))}
      </fieldset>
      <div className="case-register-actions">
        {picked === null ? null : (
          <button type="button" onClick={() => join(picked.id)}>
            {t(picked.papers === 1 ? 'case_register.join_confirm_one' : 'case_register.join_confirm', { paper: paperTitle, case: picked.name, count: picked.papers })}
          </button>
        )}
      </div>
      <fieldset>
        <legend>{t('case_register.start_case')}</legend>
        <label htmlFor={`${base}-name`}>{t('case_register.case_name')}</label>
        <input id={`${base}-name`} type="text" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="case-register-actions">
          <button type="button" disabled={name.trim() === ''} onClick={() => { start(); }}>
            {t('case_register.start_case')}
          </button>
        </div>
      </fieldset>
      <div className="case-register-actions">
        <button type="button" onClick={onCancel}>{t('case_register.cancel')}</button>
      </div>
      {refused ? <p role="alert">{t('case_register.error.not_saved')}</p> : null}
    </section>
  );
};
