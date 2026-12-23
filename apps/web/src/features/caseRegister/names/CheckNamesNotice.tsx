// The notice in a paper whose case has people still to be checked. Nothing is shown at a count of 0 or less.
import { Icon } from '../../../ui/Icon';
import type { CheckNamesNoticeProps } from './contract';
import './names.css';

export function CheckNamesNotice({ t, count, onOpen }: CheckNamesNoticeProps) {
  if (!Number.isFinite(count) || count <= 0) return null;
  const text = count === 1 ? t('case_names.notice.one') : t('case_names.notice.many', { count });
  return (
    <div className="callout callout--warn case-names">
      <div className="case-names__row">
        <p style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          <Icon name="triangle-alert" size={18} />
          <span>{text}</span>
        </p>
        <button type="button" onClick={onOpen}>{t('case_names.check')}</button>
      </div>
    </div>
  );
}
