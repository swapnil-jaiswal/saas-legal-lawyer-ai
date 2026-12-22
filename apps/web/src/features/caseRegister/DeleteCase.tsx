// C3b: see DeleteCaseProps in ../../contractCaseRegister.ts.
// The one confirmation before a case is deleted: the sentence names the case and counts what goes; the button is
// the second press. A press that is already with the parent is not sent again, so a double press deletes once.
import { useState } from 'react';
import type { FC } from 'react';
import type { DeleteCaseProps } from '../../contractCaseRegister';
import './DeleteCase.css';

export const DeleteCase: FC<DeleteCaseProps> = ({ t, name, entries, papers, onDelete, onCancel }) => {
  const [sent, setSent] = useState(false);
  const confirm = () => {
    if (sent) return;
    setSent(true);
    onDelete();
  };
  return (
    <div className="case-delete">
      <p>{t('case_register.delete_confirm', { case: name, entries, papers })}</p>
      <div className="case-delete-actions">
        <button type="button" disabled={sent} onClick={confirm}>{t('case_register.delete')}</button>
        <button type="button" onClick={() => onCancel()}>{t('case_register.cancel')}</button>
      </div>
    </div>
  );
};
