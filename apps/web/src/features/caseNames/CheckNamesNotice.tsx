// The notice in a paper whose case has hidden people with spellings still to be checked. Nothing is shown at 0.
import type { FC } from 'react';
import type { T } from '../../contractNext';
import { Icon } from '../../ui/Icon';

export const CheckNamesNotice: FC<{ t: T; count: number; onOpen(): void }> = ({ t, count, onOpen }) => {
  if (count <= 0) return null;
  return (
    <div className="callout callout--warn" style={{ margin: '0 0 12px' }}>
      <p style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <Icon name="triangle-alert" size={18} />
        <span>{count === 1 ? t('case_names.notice_one') : t('case_names.notice_many', { count })}</span>
      </p>
      <button type="button" onClick={onOpen}>{t('case_names.check')}</button>
    </div>
  );
};
