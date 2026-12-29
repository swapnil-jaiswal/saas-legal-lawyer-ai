// The one line a trial browser sees in Settings: trial features are on here, with the button that turns them off.
// A browser that never asked for the trial has nothing on its screen about it.
import { useState } from 'react';
import type { FC } from 'react';
import type { T } from '../../contractNext';
import { setTrial, trialOn } from '../../app/trySwitch';

export const TrySwitchNotice: FC<{ t: T }> = ({ t }) => {
  const [on, setOn] = useState<boolean>(() => trialOn());
  if (!on) return null;
  return (
    <p className="muted" style={{ margin: '0 0 12px' }}>
      {t('settings.try_on')}{' '}
      <button
        type="button"
        className="btn-quiet"
        onClick={() => {
          setTrial(false);
          setOn(false);
        }}
      >
        {t('settings.try_off')}
      </button>
    </p>
  );
};
