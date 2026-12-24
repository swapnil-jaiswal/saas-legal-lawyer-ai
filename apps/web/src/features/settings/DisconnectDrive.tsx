import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import type { DisconnectDriveProps } from '../../contractAuth';
import { useT } from '../../i18n/language';

type Step = 'closed' | 'confirm' | 'working' | 'done' | 'nothing' | 'failed';

/** Extra prop: false for a session that chose "Save on this device only" (words without Drive). */
export interface DisconnectDriveExtra {
  drive?: boolean;
}

/**
 * Disconnect Drive. The question is asked once in the page itself (no browser dialog) and the result is
 * always said in words: false means there was nothing to withdraw, a rejected or damaged call says it did not work
 * and offers Try again. A device-only session is asked about Google, never Drive. Whether the session held the
 * Drive grant is fixed when the control opens, so the confirmed answer goes on being said to the same words.
 */
export const DisconnectDrive: FC<DisconnectDriveProps & DisconnectDriveExtra> = ({ onDisconnect, drive = true }) => {
  const t = useT();
  const [driveMode] = useState(drive);
  const [step, setStep] = useState<Step>('closed');
  const mounted = useRef(true);
  const busy = useRef(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const questionRef = useRef<HTMLParagraphElement | null>(null);
  const statusRef = useRef<HTMLParagraphElement | null>(null);
  const retryRef = useRef<HTMLButtonElement | null>(null);
  const previousStep = useRef<Step>('closed');

  // Each change of step takes the keyboard with it: the question when it is asked, the status line while the call
  // runs and when its word is said, Try again on a failure, and the trigger when Keep it closes the question. The
  // first drawing moves no focus.
  useEffect(() => {
    if (previousStep.current === step) return;
    previousStep.current = step;
    if (step === 'confirm') questionRef.current?.focus();
    else if (step === 'working' || step === 'done' || step === 'nothing') statusRef.current?.focus();
    else if (step === 'failed') retryRef.current?.focus();
    else triggerRef.current?.focus();
  }, [step]);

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
    let outcome: Step;
    try {
      const value = await onDisconnect();
      outcome = value === true ? 'done' : value === false ? 'nothing' : 'failed';
    } catch {
      outcome = 'failed';
    }
    busy.current = false;
    // A late answer after the page has gone is dropped.
    if (!mounted.current) return;
    setStep(outcome);
  };

  const working = step === 'working';
  const statusWord = working
    ? t('backup.disconnect_working')
    : step === 'done'
      ? t(driveMode ? 'backup.disconnect_done' : 'backup.disconnect_done_google')
      : step === 'nothing' ? t('backup.disconnect_nothing') : '';

  return (
    <div className="disconnect-drive">
      {step === 'closed' ? (
        <button ref={triggerRef} type="button" onClick={() => setStep('confirm')}>
          {t(driveMode ? 'backup.disconnect_drive' : 'backup.disconnect_google')}
        </button>
      ) : step === 'confirm' || working ? (
        <>
          <p ref={questionRef} tabIndex={-1}>{t(driveMode ? 'backup.disconnect_confirm' : 'backup.disconnect_confirm_google')}</p>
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
        </>
      ) : step === 'done' || step === 'nothing' ? null : (
        <>
          <p role="alert">{t(driveMode ? 'backup.disconnect_failed' : 'backup.disconnect_failed_google')}</p>
          <button
            ref={retryRef}
            type="button"
            onClick={() => {
              void run();
            }}
          >
            {t('backup.disconnect_try_again')}
          </button>
        </>
      )}
      {/* One live region stays in place through every step, so a screen reader reads its word when it changes. */}
      <p ref={statusRef} role="status" tabIndex={-1} style={{ margin: statusWord === '' ? 0 : undefined }}>{statusWord}</p>
    </div>
  );
};
