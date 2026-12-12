import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SignInScreen } from './SignInScreen';

describe('SignInScreen', () => {
  it('renders the Google button into a div when signed out', () => {
    const renderGoogleButton = vi.fn();
    render(<SignInScreen status="signed_out" renderGoogleButton={renderGoogleButton} />);
    expect(renderGoogleButton).toHaveBeenCalledTimes(1);
    expect(renderGoogleButton.mock.calls[0]?.[0]).toBeInstanceOf(HTMLDivElement);
  });

  it('says the account is not approved', () => {
    render(<SignInScreen status="not_allowed" renderGoogleButton={vi.fn()} />);
    expect(screen.getByText(/This account is not on the approved list/)).toBeInTheDocument();
  });

  it('shows a status role while loading', () => {
    render(<SignInScreen status="loading" renderGoogleButton={vi.fn()} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
