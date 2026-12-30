import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { SignInScreen } from '../../auth/SignInScreen';

const first = () =>
  render(
    <SignInScreen status="signed_out" renderGoogleButton={vi.fn()} oneSignIn={{ notice: null, onBegin: vi.fn(), onChoose: vi.fn() }} />,
  ).container.textContent ?? '';

describe('what the first page promises about names', () => {
  // Drive copies hold the names as typed (privacy page) and dictated names are not masked in the sound.
  it('does not promise that names are masked before anything leaves the device', () => {
    const text = first();
    expect(text).not.toContain('before anything leaves');
    expect(text).toContain('The party names you enter are hidden before anything goes to the AI. Arzi asks about other names it notices.');
    expect(text).toContain('Arzi drafts court papers from your order and facts. You check every line, then download the Word file.');
  });
});

describe('the account that is not on the approved list', () => {
  it('is not told to sign out where the screen has no sign-out button', () => {
    const { container } = render(
      <SignInScreen status="not_allowed" renderGoogleButton={vi.fn()} oneSignIn={{ notice: null, onBegin: vi.fn(), onChoose: vi.fn() }} />,
    );
    const buttons = [...container.querySelectorAll('button')].map((b) => b.textContent);
    expect(buttons).toEqual(['Use another Google account']);
    expect(container.textContent).not.toMatch(/sign out/i);
  });
});
