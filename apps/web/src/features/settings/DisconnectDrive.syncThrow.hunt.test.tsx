// A disconnect function that throws before returning a promise says it did not work and leaves Try again working.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DisconnectDrive } from './DisconnectDrive';

describe('DisconnectDrive when the call throws at once', () => {
  it('shows the failure and offers Try again instead of staying on Disconnecting…', async () => {
    const onDisconnect = vi.fn()
      .mockImplementationOnce(() => { throw new Error('invented failure'); })
      .mockResolvedValueOnce(true);
    render(<DisconnectDrive onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Google Drive could not be disconnected. Try again.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('status')).toHaveTextContent('Google Drive is disconnected.');
  });
});
