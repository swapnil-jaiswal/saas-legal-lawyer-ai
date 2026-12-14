import type { ReactElement } from 'react';
import type { SignInAgainBarProps } from '../contractAuth';
import { useT } from '../i18n/language';

/**
 * The quiet bar at the top of the page when the Google sign-in has ended and can't be renewed. It never moves
 * the focus: it appears above work already in progress. The app saves the open draft first, then calls begin().
 */
export const SignInAgainBar = ({ onSignIn, problem }: SignInAgainBarProps): ReactElement => {
  const t = useT();
  return (
    <div className="sign-in-again-bar">
      <p role="status" className="sign-in-again-bar__text">{t('frame.sign_in_again.ended')}</p>
      <button
        type="button"
        className="sign-in-again-bar__button"
        onClick={() => onSignIn()}
      >
        {t('frame.sign_in_again.button')}
      </button>
      {problem !== null ? <p role="alert" className="sign-in-again-bar__problem">{problem}</p> : null}
    </div>
  );
};
