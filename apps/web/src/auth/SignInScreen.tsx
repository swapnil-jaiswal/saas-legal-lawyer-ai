import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import type { SignInScreenProps } from '../contract';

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
  const buttonHost = useRef<HTMLDivElement | null>(null);

  // Google renders its button into a real element, so the element has to be
  // mounted before the caller is handed it.
  useEffect(() => {
    const wantsPicker = status === 'signed_out' || status === 'not_allowed';
    if (wantsPicker && buttonHost.current) renderGoogleButton(buttonHost.current);
  }, [status, renderGoogleButton]);

  return (
    <main className="sign-in">
      <h1>Sign in to Arzi</h1>
      {status === 'loading' && <p role="status">Checking your session...</p>}
      {status === 'signed_out' && (
        <>
          <p>Use the Google account the office has approved for you.</p>
          <div ref={buttonHost} />
          {message ? <p>{message}</p> : null}
        </>
      )}
      {status === 'not_allowed' && (
        <>
          <p>This account is not on the approved list. Ask the office to add it, then sign in again.</p>
          <p>Sign in with another account, or sign out of this one.</p>
          <div ref={buttonHost} />
          {onSignOut ? (
            <button type="button" onClick={onSignOut}>
              Sign out
            </button>
          ) : null}
        </>
      )}
      {status === 'error' && (
        <p role="alert">{message ?? 'Sign in did not finish. Please try again.'}</p>
      )}
    </main>
  );
};
