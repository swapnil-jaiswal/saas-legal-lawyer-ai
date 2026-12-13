import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import type { SignInScreenProps } from '../contract';
import { useT } from '../i18n/language';

/**
 * On the not-allowed screen the advocate needs a way out: sign out of the account
 * that was refused, or pick another one. Google's own button is the picker, so the
 * screen offers it there too.
 */
export interface SignInScreenActions {
  onSignOut?: () => void;
}

export const SignInScreen = ({
  status,
  message,
  renderGoogleButton,
  onSignOut,
}: SignInScreenProps & SignInScreenActions): ReactElement => {
  const t = useT();
  const buttonHost = useRef<HTMLDivElement | null>(null);

  // Google renders its button into a real element, so the element has to be
  // mounted before the caller is handed it.
  useEffect(() => {
    const wantsPicker = status === 'signed_out' || status === 'not_allowed';
    if (wantsPicker && buttonHost.current) renderGoogleButton(buttonHost.current);
  }, [status, renderGoogleButton]);

  return (
    <main className="sign-in">
      <h1>{t('backup.sign_in_heading')}</h1>
      {status === 'loading' && <p role="status">{t('backup.sign_in_checking')}</p>}
      {status === 'signed_out' && (
        <>
          <p>{t('backup.sign_in_use_approved_account')}</p>
          <div ref={buttonHost} />
          {/* The caller's own words: a message from the sign-in service is data, not a label of this screen. */}
          {message ? <p>{message}</p> : null}
        </>
      )}
      {status === 'not_allowed' && (
        <>
          <p>{t('backup.sign_in_not_allowed')}</p>
          <p>{t('backup.sign_in_other_account')}</p>
          <div ref={buttonHost} />
          {onSignOut ? (
            <button type="button" onClick={onSignOut}>
              {t('backup.sign_in_sign_out')}
            </button>
          ) : null}
        </>
      )}
      {status === 'error' && <p role="alert">{message ?? t('backup.sign_in_error')}</p>}
    </main>
  );
};
