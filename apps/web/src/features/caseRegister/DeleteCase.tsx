// C3b: see DeleteCaseProps in ../../contractCaseRegister.ts.
// The one confirmation before a case is deleted: the sentence names the case and counts what goes; the button is
// the second press. A press that is already with the parent is not sent again, so a double press deletes once. A
// refused delete shows the not-saved line and the button works again at once.
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { DeleteCaseProps } from '../../contractCaseRegister';
import './DeleteCase.css';

export const DeleteCase: FC<DeleteCaseProps> = ({ t, name, entries, papers, onDelete, onCancel }) => {
  const [sent, setSent] = useState(false);
  const [refused, setRefused] = useState(false);
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const confirm = () => {
    if (running.current) return;
    running.current = true;
    setSent(true);
    setRefused(false);
    // true: deleted, the button stays off. false or a rejection: the case is still there, so the button works again.
    const answered = (done: boolean) => {
      if (done) return;
      running.current = false;
      if (alive.current) {
        setSent(false);
        setRefused(true);
      }
    };
    Promise.resolve(onDelete()).then(answered, () => answered(false));
  };
  return (
    <div className="case-delete">
      <p>{t('case_register.delete_confirm', { case: name, entries, papers })}</p>
      <div className="case-delete-actions">
        <button type="button" disabled={sent} onClick={confirm}>{t('case_register.delete')}</button>
        <button type="button" onClick={() => onCancel()}>{t('case_register.cancel')}</button>
      </div>
      {refused && <p role="alert">{t('case_register.error.not_saved')}</p>}
    </div>
  );
};
