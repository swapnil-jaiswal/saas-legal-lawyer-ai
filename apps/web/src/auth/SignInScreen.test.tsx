import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SignInScreen } from './SignInScreen';
import type { SignInScreenProps } from '../contract';

describe('SignInScreen', () => {
  it('renders the Google button into a div when signed out', () => {
    const renderGoogleButton = vi.fn();
    render(<SignInScreen status="signed_out" renderGoogleButton={renderGoogleButton} />);
    expect(renderGoogleButton).toHaveBeenCalledTimes(1);
    expect(renderGoogleButton.mock.calls[0]?.[0]).toBeInstanceOf(HTMLDivElement);
  });

  it('states that party names are hidden before anything goes to the AI, and the Google button is navy', () => {
    render(
      <SignInScreen
        status="signed_out"
        renderGoogleButton={vi.fn()}
        oneSignIn={{ notice: null, onBegin: vi.fn(), onChoose: vi.fn() }}
      />,
    );
    expect(screen.getByText('The party names you enter are hidden before anything goes to the AI. Arzi asks about other names it notices.')).toBeInTheDocument();
    expect(screen.getByText('Arzi drafts court papers from your order and facts. You check every line, then download the Word file.')).toBeInTheDocument();
    // The old masking sentence that said the same is gone.
    expect(screen.queryByText(/Party names you enter are masked/)).toBeNull();
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    expect(google.getAttribute('style')).toContain('background: var(--accent)');
    const card = document.querySelector('main.sign-in');
    expect(card?.parentElement?.getAttribute('style')).toContain('justify-content: center');
  });

  it('says the account is not approved', () => {
    render(<SignInScreen status="not_allowed" renderGoogleButton={vi.fn()} />);
    expect(screen.getByText(/This account is not on the approved list/)).toBeInTheDocument();
  });

  it('shows a status role while loading', () => {
    render(<SignInScreen status="loading" renderGoogleButton={vi.fn()} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows its own two buttons with one sign-in and never calls Google', async () => {
    const renderGoogleButton = vi.fn();
    const onBegin = vi.fn();
    render(
      <SignInScreen
        status="signed_out"
        renderGoogleButton={renderGoogleButton}
        oneSignIn={{ notice: null, onBegin, onChoose: vi.fn() }}
      />,
    );
    expect(renderGoogleButton).not.toHaveBeenCalled();

    const main = screen.getByRole('button', { name: 'Continue with Google' });
    expect(main).toBeInTheDocument();
    expect(screen.getByText('Arzi can see and save only its own files in your Google Drive.')).toBeInTheDocument();
    const device = screen.getByRole('button', { name: 'Save on this device only' });
    expect(device).toBeInTheDocument();

    // An empty, hidden mark stands where Google's logo would be; no logo is copied or drawn.
    const mark = main.querySelector('.google-mark');
    expect(mark).not.toBeNull();
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(mark?.textContent).toBe('');
    expect(main.querySelector('img, svg')).toBeNull();

    await userEvent.click(main);
    expect(onBegin).toHaveBeenCalledTimes(1);
    expect(onBegin).toHaveBeenLastCalledWith(true);
    await userEvent.click(device);
    expect(onBegin).toHaveBeenCalledTimes(2);
    expect(onBegin).toHaveBeenLastCalledWith(false);
  });

  it('shows each sign-in notice in an alert paragraph', () => {
    const cases: [string, string][] = [
      ['refused', 'Google did not finish the sign-in. Try again.'],
      ['mismatch', 'That sign-in was too old or did not start here. Try again.'],
      ['unavailable', 'The sign-in service could not be reached. Try again in a minute.'],
      [
        'storage_blocked',
        "Your browser is blocking storage for this site, so Google's answer could not be matched. Allow site data for Arzi or leave private browsing, then try again.",
      ],
    ];
    for (const [notice, text] of cases) {
      const view = render(
        <SignInScreen
          status="signed_out"
          renderGoogleButton={vi.fn()}
          oneSignIn={{ notice: notice as 'refused', onBegin: vi.fn(), onChoose: vi.fn() }}
        />,
      );
      expect(screen.getByRole('alert')).toHaveTextContent(text);
      view.unmount();
    }
  });

  it('shows no alert when there is no notice', () => {
    render(
      <SignInScreen
        status="signed_out"
        renderGoogleButton={vi.fn()}
        oneSignIn={{ notice: null, onBegin: vi.fn(), onChoose: vi.fn() }}
      />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the not-allowed words and offers another Google account with one sign-in', async () => {
    const renderGoogleButton = vi.fn();
    const onChoose = vi.fn();
    const onSignOut = vi.fn();
    render(
      <SignInScreen
        status="not_allowed"
        renderGoogleButton={renderGoogleButton}
        onSignOut={onSignOut}
        oneSignIn={{ notice: 'not_allowed', onBegin: vi.fn(), onChoose }}
      />,
    );
    expect(renderGoogleButton).not.toHaveBeenCalled();
    expect(screen.getByText(/This account is not on the approved list/)).toBeInTheDocument();
    expect(screen.getByText(/Sign in with another Google account\./)).toBeInTheDocument();
    expect(screen.getByText('Arzi can see and save only its own files in your Google Drive.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Use another Google account' }));
    expect(onChoose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('offers Try again on an error only when the caller can retry', async () => {
    const onRetry = vi.fn();
    const view = render(
      <SignInScreen status="error" renderGoogleButton={vi.fn()} onRetry={onRetry} />,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    view.unmount();

    render(<SignInScreen status="error" renderGoogleButton={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('never calls renderGoogleButton with one sign-in, whatever the status', () => {
    const statuses: SignInScreenProps['status'][] = ['loading', 'signed_out', 'not_allowed', 'error'];
    for (const status of statuses) {
      const renderGoogleButton = vi.fn();
      const view = render(
        <SignInScreen
          status={status}
          renderGoogleButton={renderGoogleButton}
          oneSignIn={{ notice: null, onBegin: vi.fn(), onChoose: vi.fn() }}
        />,
      );
      expect(renderGoogleButton, status).not.toHaveBeenCalled();
      view.unmount();
    }
  });

  // The privacy note is optional: the policy is a plain link on the sign-in screen, with no box to tick and
  // nothing held back until it is read.
  it('links the privacy policy and accepts nothing before the advocate may continue', () => {
    render(
      <SignInScreen
        status="signed_out"
        renderGoogleButton={vi.fn()}
        oneSignIn={{ notice: null, onBegin: vi.fn(), onChoose: vi.fn() }}
      />,
    );
    const privacy = screen.getByRole('link', { name: 'Privacy policy' });
    expect(privacy).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'About Arzi' })).toHaveAttribute('href', '/about');
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect((screen.getByRole('button', { name: 'Continue with Google' }) as HTMLButtonElement).disabled).toBe(false);
  });

  // Final design check, item 12: the "Arzi" word with its brass rule above the heading (as in the app bar), the main
  // sentence first, then the button, then the masking note under the button.
  it('puts the Arzi mark above the heading, then the main sentence, the button and the masking note', () => {
    const renderGoogleButton = vi.fn();
    const view = render(<SignInScreen status="signed_out" renderGoogleButton={renderGoogleButton} />);
    const card = document.querySelector('main.sign-in') as HTMLElement;
    const brand = card.querySelector('.sign-in__brand');
    expect(brand).not.toBeNull();
    expect(brand?.textContent).toBe('Arzi');
    expect(brand).toHaveAttribute('aria-hidden', 'true');
    const heading = screen.getByRole('heading', { level: 1, name: 'Sign in to Arzi' });
    const sentence = screen.getByText('Use the Google account the office has approved for you.');
    const intro = screen.getByText('Arzi drafts court papers from your order and facts. You check every line, then download the Word file.');
    const note = screen.getByText('The party names you enter are hidden before anything goes to the AI. Arzi asks about other names it notices.');
    const host = renderGoogleButton.mock.calls[0]?.[0] as HTMLElement;
    const follows = (first: Node, second: Node): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(brand as Node, heading)).toBe(true);
    expect(follows(heading, sentence)).toBe(true);
    expect(follows(sentence, intro)).toBe(true);
    expect(follows(intro, host)).toBe(true);
    expect(follows(host, note)).toBe(true);
    view.unmount();

    // With one sign-in the line stands right above the Google button and the small note under the buttons.
    const one = render(
      <SignInScreen status="signed_out" renderGoogleButton={vi.fn()}
        oneSignIn={{ notice: null, onBegin: vi.fn(), onChoose: vi.fn() }} />,
    );
    const oneSentence = screen.getByText('Use the Google account the office has approved for you.');
    const oneIntro = screen.getByText('Arzi drafts court papers from your order and facts. You check every line, then download the Word file.');
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    const oneNote = screen.getByText('The party names you enter are hidden before anything goes to the AI. Arzi asks about other names it notices.');
    expect(one.container.querySelector('.sign-in__brand')).not.toBeNull();
    expect(follows(oneSentence, oneIntro)).toBe(true);
    expect(follows(oneIntro, google)).toBe(true);
    expect(follows(google, oneNote)).toBe(true);
    one.unmount();
  });
});
