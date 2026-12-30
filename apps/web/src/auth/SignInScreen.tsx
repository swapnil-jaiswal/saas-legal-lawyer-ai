import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import type { SignInScreenProps } from '../contract';
import type { OneSignInScreenProps, SignInNotice } from '../contractAuth';
import { useT } from '../i18n/language';

/**
 * On the not-allowed screen the advocate needs a way out: sign out of the account
 * that was refused, or pick another one. Google's own button is the picker, so the
 * screen offers it there too.
 */
export interface SignInScreenActions {
  onSignOut?: () => void;
}

// The three notices that carry words of their own. 'not_allowed' is shown by its own screen instead.
const NOTICE_KEY: Readonly<Record<Exclude<SignInNotice, null | 'not_allowed'>, string>> = {
  refused: 'backup.sign_in_notice_refused',
  mismatch: 'backup.sign_in_notice_mismatch',
  unavailable: 'backup.sign_in_notice_unavailable',
  storage_blocked: 'backup.sign_in_notice_storage_blocked',
};

export const SignInScreen = ({
  status,
  message,
  renderGoogleButton,
  onSignOut,
  oneSignIn,
  onRetry,
}: SignInScreenProps & SignInScreenActions & OneSignInScreenProps): ReactElement => {
  const t = useT();
  const buttonHost = useRef<HTMLDivElement | null>(null);
  const custom = oneSignIn !== undefined;

  // Google renders its button into a real element, so the element has to be
  // mounted before the caller is handed it. With one sign-in the screen draws
  // its own buttons, so Google's is never asked for.
  useEffect(() => {
    const wantsPicker = status === 'signed_out' || status === 'not_allowed';
    if (!custom && wantsPicker && buttonHost.current) renderGoogleButton(buttonHost.current);
  }, [status, renderGoogleButton, custom]);

  const noticeText =
    oneSignIn && oneSignIn.notice !== null && oneSignIn.notice !== 'not_allowed'
      ? t(NOTICE_KEY[oneSignIn.notice])
      : null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', width: '100%', padding: '1rem', boxSizing: 'border-box' }}>
    <main className="sign-in" style={{ margin: 0 }}>
      {/* Final design check, item 12: the "Arzi" word with its brass rule above the heading, as in the app bar. The mark
          is decoration: the heading already names the app. */}
      <span className="sign-in__brand" aria-hidden="true">Arzi</span>
      <h1>{t('backup.sign_in_heading')}</h1>
      {status === 'loading' && <p role="status">{t('backup.sign_in_checking')}</p>}
      {status === 'signed_out' && (
        <>
          <p>{t('backup.sign_in_use_approved_account')}</p>
          {noticeText ? <p role="alert">{noticeText}</p> : null}
          {/* One line above the button: what Arzi does, and what the advocate does before the download. */}
          <p className="sign-in__intro">{t('polish_q.signin_intro')}</p>
          {oneSignIn ? (
            <div className="sign-in__choices">
              {/* Google's custom button rules: its words, a neutral light button and no drawn logo. */}
              <button
                type="button"
                className="sign-in__google"
                style={{ background: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }}
                onClick={() => oneSignIn.onBegin(true)}
              >
                <span className="google-mark" aria-hidden="true" />
                {t('backup.sign_in_continue_google')}
              </button>
              <p className="sign-in__note">{t('backup.sign_in_drive_only_own')}</p>
              <button
                type="button"
                className="btn-quiet sign-in__device"
                onClick={() => oneSignIn.onBegin(false)}
              >
                {t('backup.sign_in_device_only')}
              </button>
            </div>
          ) : (
            <div ref={buttonHost} />
          )}
          {/* Final design check, item 12: main sentence first, then the button, then the masking note under it. */}
          <p className="sign-in__note">{t('polish_q.signin_mask_line')}</p>
          {/* The caller's own words: a message from the sign-in service is data, not a label of this screen. */}
          {message ? <p>{message}</p> : null}
        </>
      )}
      {status === 'not_allowed' && (
        <>
          <p>{t('backup.sign_in_not_allowed')}</p>
          <p>{t('backup.sign_in_other_account')}</p>
          {noticeText ? <p role="alert">{noticeText}</p> : null}
          <div className="sign-in__choices">
            {oneSignIn ? (
              <>
                <button type="button" onClick={() => oneSignIn.onChoose()}>
                  {t('backup.sign_in_use_another_account')}
                </button>
                <p className="sign-in__note">{t('backup.sign_in_drive_only_own')}</p>
              </>
            ) : (
              <div ref={buttonHost} />
            )}
            {onSignOut ? (
              <button type="button" onClick={onSignOut}>
                {t('backup.sign_in_sign_out')}
              </button>
            ) : null}
          </div>
        </>
      )}
      {status === 'error' && (
        <>
          <p role="alert">{message ?? t('backup.sign_in_error')}</p>
          {onRetry ? (
            <button type="button" onClick={onRetry}>
              {t('backup.sign_in_try_again')}
            </button>
          ) : null}
        </>
      )}
      <p className="sign-in__pages">
        <a href="/about">{t('backup.page_about')}</a> · <a href="/privacy">{t('backup.page_privacy')}</a>
      </p>
    </main>
    </div>
  );
};
