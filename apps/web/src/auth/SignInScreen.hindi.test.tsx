// U10-BACKUP: the sign-in screen read in Hindi. Its own words come from the catalogue; the message the caller passes
// in is data and stays as it was, whatever the language.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import { UiLangProvider } from '../i18n/language';
import { englishLeft, renderHindi } from '../i18n/testing';
import { SignInScreen } from './SignInScreen';

const hi = (key: string) => translate('hi', key);
const en = (key: string) => translate('en', key);

// Words that stay as they are in both languages: the product name, the account name and the Drive name.
const SIGNS = ['Arzi', 'Google', 'Drive', 'Word', 'AI'];
const MESSAGE = 'Invented message from the caller';

describe('SignInScreen in Hindi', () => {
  it('has no English left while the session is checked', () => {
    const view = renderHindi(<SignInScreen status="loading" renderGoogleButton={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent(hi('backup.sign_in_checking'));
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
  });

  it('has no English left while signed out, with and without a message', () => {
    const plain = renderHindi(<SignInScreen status="signed_out" renderGoogleButton={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(hi('backup.sign_in_heading'));
    expect(screen.getByText(hi('backup.sign_in_use_approved_account'))).toBeInTheDocument();
    expect(englishLeft(plain.container, SIGNS)).toEqual([]);
    plain.unmount();

    const withMessage = renderHindi(
      <SignInScreen status="signed_out" message={MESSAGE} renderGoogleButton={vi.fn()} />,
    );
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(englishLeft(withMessage.container, [...SIGNS, MESSAGE])).toEqual([]);
  });

  it('has no English left when the account is not allowed, and signs out in Hindi', async () => {
    const onSignOut = vi.fn();
    const view = renderHindi(
      <SignInScreen status="not_allowed" renderGoogleButton={vi.fn()} onSignOut={onSignOut} />,
    );
    expect(screen.getByText(hi('backup.sign_in_not_allowed'))).toBeInTheDocument();
    expect(screen.getByText(hi('backup.sign_in_other_account'))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: hi('backup.sign_in_sign_out') }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
  });

  it('offers no sign-out button when the caller has none', () => {
    renderHindi(<SignInScreen status="not_allowed" renderGoogleButton={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says a failed sign-in in Hindi, both with and without a message', () => {
    const plain = renderHindi(<SignInScreen status="error" renderGoogleButton={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(hi('backup.sign_in_error'));
    expect(englishLeft(plain.container, SIGNS)).toEqual([]);
    plain.unmount();

    const withMessage = renderHindi(
      <SignInScreen status="error" message={MESSAGE} renderGoogleButton={vi.fn()} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(MESSAGE);
    expect(englishLeft(withMessage.container, [...SIGNS, MESSAGE])).toEqual([]);
  });

  it('renders the Google button into the same element as in English', () => {
    const hindiButton = vi.fn();
    const englishButton = vi.fn();
    const hindiView = renderHindi(<SignInScreen status="signed_out" renderGoogleButton={hindiButton} />);
    hindiView.unmount();
    render(<SignInScreen status="signed_out" renderGoogleButton={englishButton} />);

    expect(hindiButton).toHaveBeenCalledTimes(1);
    expect(hindiButton.mock.calls[0]?.[0]).toBeInstanceOf(HTMLDivElement);
    expect(englishButton).toHaveBeenCalledTimes(1);
    expect(englishButton.mock.calls[0]?.[0]).toBeInstanceOf(HTMLDivElement);
  });

  it('keeps the message from the caller when the language changes', () => {
    const view = render(
      <UiLangProvider value="hi">
        <SignInScreen status="signed_out" message={MESSAGE} renderGoogleButton={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByText(hi('backup.sign_in_use_approved_account'))).toBeInTheDocument();
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();

    view.rerender(
      <UiLangProvider value="en">
        <SignInScreen status="signed_out" message={MESSAGE} renderGoogleButton={vi.fn()} />
      </UiLangProvider>,
    );
    expect(screen.getByText(en('backup.sign_in_use_approved_account'))).toBeInTheDocument();
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText(hi('backup.sign_in_use_approved_account'))).toBeNull();
  });

  it('has no English left with one sign-in, in both buttons and every notice', async () => {
    const onBegin = vi.fn();
    const view = renderHindi(
      <SignInScreen
        status="signed_out"
        renderGoogleButton={vi.fn()}
        oneSignIn={{ notice: 'mismatch', onBegin, onChoose: vi.fn() }}
      />,
    );
    expect(screen.getByRole('button', { name: hi('backup.sign_in_continue_google') })).toBeInTheDocument();
    expect(screen.getByText(hi('backup.sign_in_drive_only_own'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('backup.sign_in_device_only') })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(hi('backup.sign_in_notice_mismatch'));
    await userEvent.click(screen.getByRole('button', { name: hi('backup.sign_in_continue_google') }));
    expect(onBegin).toHaveBeenCalledWith(true);
    await userEvent.click(screen.getByRole('button', { name: hi('backup.sign_in_device_only') }));
    expect(onBegin).toHaveBeenCalledWith(false);
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
    view.unmount();

    const blocked = renderHindi(
      <SignInScreen
        status="signed_out"
        renderGoogleButton={vi.fn()}
        oneSignIn={{ notice: 'storage_blocked', onBegin, onChoose: vi.fn() }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(hi('backup.sign_in_notice_storage_blocked'));
    expect(englishLeft(blocked.container, SIGNS)).toEqual([]);
  });

  it('offers another Google account in Hindi on the not-allowed screen', async () => {
    const onChoose = vi.fn();
    const view = renderHindi(
      <SignInScreen
        status="not_allowed"
        renderGoogleButton={vi.fn()}
        oneSignIn={{ notice: 'not_allowed', onBegin: vi.fn(), onChoose }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: hi('backup.sign_in_use_another_account') }));
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
  });

  it('offers Try again in Hindi on an error', async () => {
    const onRetry = vi.fn();
    const view = renderHindi(<SignInScreen status="error" renderGoogleButton={vi.fn()} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole('button', { name: hi('backup.sign_in_try_again') }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
  });
});
