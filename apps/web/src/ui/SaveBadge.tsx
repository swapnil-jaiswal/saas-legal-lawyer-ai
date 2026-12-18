// Whether the open draft is stored, in words with an icon. It never says Saved while a save is pending, was refused or
// went to a conflict copy. Contract written first; piece U finishes it. Props must not change.
import { Icon } from './Icon';
import { useT } from '../i18n/language';

export type SaveState = 'saving' | 'saved' | 'not_saved';

export interface SaveBadgeProps {
  state: SaveState;
  /** The time of the last stored change, already written for the reader (e.g. "4:05 PM"); null when unknown. */
  savedAt: string | null;
  /** For not_saved: opens the notice that says why. */
  onWhy?(): void;
}

export function SaveBadge({ state, savedAt, onWhy }: SaveBadgeProps) {
  const t = useT();
  if (state === 'saving') {
    return <span role="status" className="badge badge--info save-badge"><Icon name="loader-circle" size={16} />{t('design_u.save.saving')}</span>;
  }
  if (state === 'saved') {
    return (
      <span role="status" className="badge badge--ok save-badge">
        <Icon name="circle-check" size={16} />
        {savedAt === null ? t('design_u.save.saved') : t('design_u.save.saved_at', { time: savedAt })}
      </span>
    );
  }
  return (
    <span role="status" className="badge badge--danger save-badge">
      <Icon name="circle-x" size={16} />
      {onWhy === undefined ? t('design_u.save.not_saved')
        : <button type="button" className="btn-quiet" onClick={onWhy}>{t('design_u.save.not_saved_why')}</button>}
    </span>
  );
}
