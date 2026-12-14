import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SignInAgainBar } from './SignInAgainBar';
import { englishLeft, renderHindi } from '../i18n/testing';

describe('SignInAgainBar', () => {
  it('shows the quiet line and a Sign in again button, and calls onSignIn', async () => {
    const onSignIn = vi.fn();
    render(<SignInAgainBar onSignIn={onSignIn} problem={null} />);
    expect(screen.getByRole('status'))
      .toHaveTextContent('Your Google sign-in has ended. Your draft stays open.');
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in again' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('says the problem in an alert when saving failed or Google cannot be opened', () => {
    render(<SignInAgainBar onSignIn={vi.fn()} problem="Your open draft could not be saved. Try again." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Your open draft could not be saved. Try again.');
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('never moves the focus when it appears or when a problem is shown', () => {
    const Harness = ({ problem }: { problem: string | null }) => (
      <div>
        <button type="button">Keep the focus</button>
        {problem !== 'hidden' ? <SignInAgainBar onSignIn={vi.fn()} problem={problem} /> : null}
      </div>
    );
    const view = render(<Harness problem="hidden" />);
    const held = screen.getByRole('button', { name: 'Keep the focus' });
    held.focus();
    expect(document.activeElement).toBe(held);

    view.rerender(<Harness problem={null} />);
    expect(document.activeElement).toBe(held);
    view.rerender(<Harness problem="Your open draft could not be saved. Try again." />);
    expect(document.activeElement).toBe(held);
  });

  it('reads in Hindi with no English left', async () => {
    const onSignIn = vi.fn();
    const view = renderHindi(<SignInAgainBar onSignIn={onSignIn} problem={null} />);
    expect(screen.getByRole('status'))
      .toHaveTextContent('आपका Google साइन इन समाप्त हो गया है। आपका मसौदा खुला रहता है।');
    expect(englishLeft(view.container, ['Google'])).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'फिर से साइन इन करें' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    view.rerender(<SignInAgainBar onSignIn={onSignIn} problem="आपका खुला मसौदा सहेजा नहीं जा सका। फिर कोशिश करें।" />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(englishLeft(view.container, ['Google'])).toEqual([]);
  });
});
