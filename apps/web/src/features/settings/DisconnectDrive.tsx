import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { DisconnectDriveProps } from '../../contractAuth';
import { useT } from '../../i18n/language';

type Step = 'closed' | 'confirm' | 'working' | 'done' | 'nothing' | 'failed';

/**
 * Disconnect Google Drive. The question is asked once in the page itself (no browser dialog) and the result is
 * always said in words: false means there was nothing to withdraw, a rejected or damaged call says it did not work
 * and offers Try again.
 */
export const DisconnectDrive: FC<DisconnectDriveProps> = ({ onDisconnect }) => {
  const t = useT();
  const [step, setStep] = useState<Step>('closed');
  const mounted = useRef(true);
  const busy = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = async (): Promise<void> => {
    // Two presses in the same tick must make one call, not two.
    if (busy.current) return;
    busy.current = true;
    setStep('working');
    // Only a clear true is success: a damaged or rejected answer must never claim the permission was withdrawn.
    // A clear false is the relay's answer that there was nothing to withdraw, which has its own words.
    const outcome: Step = await onDisconnect().then(
      (value) => (value === true ? 'done' : value === false ? 'nothing' : 'failed'),
      () => 'failed',
    );
    busy.current = false;
    // A late answer after the page has gone is dropped.
    if (!mounted.current) return;
    setStep(outcome);
  };

  if (step === 'closed') {
    return (
      <div className="disconnect-drive">
        <button type="button" onClick={() => setStep('confirm')}>
          {t('backup.disconnect_drive')}
        </button>
      </div>
    );
  }

  if (step === 'confirm' || step === 'working') {
    const working = step === 'working';
    return (
      <div className="disconnect-drive">
        <p>{t('backup.disconnect_confirm')}</p>
        {working ? <p role="status">{t('backup.disconnect_working')}</p> : null}
        <div className="disconnect-drive__row">
          <button
            type="button"
            className="disconnect-drive__confirm"
            onClick={() => {
              void run();
            }}
            disabled={working}
          >
            {t('backup.disconnect_button')}
          </button>
          <button type="button" onClick={() => setStep('closed')} disabled={working}>
            {t('backup.disconnect_keep')}
          </button>
        </div>
      </div>
    );
  }

  if (step === 'done') {
    return (
      <div className="disconnect-drive">
        <p role="status">{t('backup.disconnect_done')}</p>
      </div>
    );
  }

  if (step === 'nothing') {
    return (
      <div className="disconnect-drive">
        <p role="status">{t('backup.disconnect_nothing')}</p>
      </div>
    );
  }

  return (
    <div className="disconnect-drive">
      <p role="alert">{t('backup.disconnect_failed')}</p>
      <button
        type="button"
        onClick={() => {
          void run();
        }}
      >
        {t('backup.disconnect_try_again')}
      </button>
    </div>
  );
};
