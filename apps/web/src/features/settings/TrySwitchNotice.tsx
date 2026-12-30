// The one line a trial browser sees in Settings: trial features are on here, with the button that turns them off.
// A browser that never asked for the trial has nothing on its screen about it. Turning it off reloads the page (the
// switches are read at load), which the workspace does once unsaved words are saved.
import { useState } from 'react';
import type { FC } from 'react';
import type { T } from '../../contractNext';
import { setTrial, trialOn } from '../../app/trySwitch';

export interface TrySwitchNoticeProps {
  t: T;
  /** Runs after the mark is taken off: the workspace then reloads the page once unsaved words are saved. */
  onOff?: () => void;
  /** True when the draft could not be saved, so the page was not reloaded. */
  notSaved?: boolean;
}

export const TrySwitchNotice: FC<TrySwitchNoticeProps> = ({ t, onOff, notSaved = false }) => {
  const [on, setOn] = useState<boolean>(() => trialOn());
  return (
    <>
      {on ? (
        <p className="muted" style={{ margin: '0 0 12px' }}>
          {t('settings.try_on')}{' '}
          <button
            type="button"
            className="btn-quiet"
            onClick={() => {
              setTrial(false);
              setOn(false);
              onOff?.();
            }}
          >
            {t('settings.try_off')}
          </button>
        </p>
      ) : null}
      {notSaved ? <p role="alert" style={{ margin: '0 0 12px' }}>{t('frame.new_version.unsaved')}</p> : null}
    </>
  );
};
