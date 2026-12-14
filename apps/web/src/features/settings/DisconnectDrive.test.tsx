import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { DisconnectDrive } from './DisconnectDrive';

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('DisconnectDrive', () => {
  it('asks in the page itself, and Keep it calls nothing', async () => {
    const onDisconnect = vi.fn(async () => true);
    render(<DisconnectDrive onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    expect(
      screen.getByText(
        'Arzi will stop saving to your Google Drive on every device, and Google will ask you to sign in again on each device. Drafts on this device stay here.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(onDisconnect).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Disconnect Google Drive' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  });

  it('disconnects once and says so in words', async () => {
    const onDisconnect = vi.fn(async () => true);
    render(<DisconnectDrive onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Google Drive is disconnected.');
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  });

  it('makes one call when two presses arrive at once, and disables both buttons meanwhile', async () => {
    const pending = deferred<boolean>();
    const onDisconnect = vi.fn(() => pending.promise);
    render(<DisconnectDrive onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    const disconnect = screen.getByRole('button', { name: 'Disconnect' });
    const keep = screen.getByRole('button', { name: 'Keep it' });
    fireEvent.click(disconnect);
    fireEvent.click(disconnect);
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeDisabled();
    expect(keep).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Disconnecting…');

    await act(async () => {
      pending.resolve(true);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Google Drive is disconnected.');
  });

  it('says how to remove Arzi in the Google account when the answer is false', async () => {
    const onDisconnect = vi.fn(async () => false);
    render(<DisconnectDrive onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Nothing was found to withdraw here. You can remove Arzi in your Google Account under Security, third-party access.',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('says it did not work on a rejection and leaves Try again, which calls again', async () => {
    const onDisconnect = vi.fn().mockRejectedValueOnce(new Error('invented failure')).mockResolvedValueOnce(true);
    render(<DisconnectDrive onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Google Drive could not be disconnected. Try again.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onDisconnect).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toHaveTextContent('Google Drive is disconnected.');
  });

  it('treats a damaged answer as a failure, never as success or as nothing found', async () => {
    const damaged = vi.fn(async () => 'yes' as unknown as boolean);
    render(<DisconnectDrive onDisconnect={damaged} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Google Drive could not be disconnected. Try again.');
    expect(screen.queryByText(/Nothing was found/)).toBeNull();
  });

  it('drops a late answer that arrives after the page has gone', async () => {
    const pending = deferred<boolean>();
    const onDisconnect = vi.fn(() => pending.promise);
    const view = render(<DisconnectDrive onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    view.unmount();
    await act(async () => {
      pending.resolve(true);
    });
    expect(document.body.textContent).not.toContain('disconnected');
  });

  it('uses words without Drive for a device-only session, and keeps its wording after the grant flag changes', async () => {
    const onDisconnect = vi.fn(async () => true);
    const view = render(<DisconnectDrive drive={false} onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google' }));
    const question = screen.getByText(/Arzi will stop using your Google account/);
    expect(question).toBeInTheDocument();
    expect(question).not.toHaveTextContent(/Drive/);
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(screen.getByRole('status')).toHaveTextContent('Google is disconnected.');
    expect(screen.queryByText(/Drive/)).toBeNull();

    // A Drive session keeps its Drive words when the grant flag clears after a confirmed Disconnect.
    view.rerender(<DisconnectDrive drive={false} onDisconnect={onDisconnect} />);
    view.unmount();
    const driveView = render(<DisconnectDrive drive onDisconnect={onDisconnect} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    driveView.rerender(<DisconnectDrive drive={false} onDisconnect={onDisconnect} />);
    expect(screen.getByRole('status')).toHaveTextContent('Google Drive is disconnected.');
  });

  it('reads in Hindi with no English left in every step', async () => {
    const data = ['Google', 'Drive', 'Arzi'];
    const hi = (key: string) => translate('hi', key);
    const pending = deferred<boolean>();
    const onDisconnect = vi
      .fn()
      .mockRejectedValueOnce(new Error('invented failure'))
      .mockImplementationOnce(() => pending.promise);
    const view = renderHindi(<DisconnectDrive onDisconnect={onDisconnect} />);
    expect(screen.getByRole('button', { name: hi('backup.disconnect_drive') })).toBeInTheDocument();
    expect(englishLeft(view.container, data)).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: hi('backup.disconnect_drive') }));
    expect(screen.getByText(/Google Drive.*साइन इन/)).toBeInTheDocument();
    expect(englishLeft(view.container, data)).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: hi('backup.disconnect_button') }));
    expect(screen.getByRole('alert')).toHaveTextContent(hi('backup.disconnect_failed'));
    expect(englishLeft(view.container, data)).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: hi('backup.disconnect_try_again') }));
    expect(screen.getByRole('status')).toHaveTextContent(hi('backup.disconnect_working'));
    expect(englishLeft(view.container, data)).toEqual([]);

    await act(async () => {
      pending.resolve(true);
    });
    expect(screen.getByRole('status')).toHaveTextContent(hi('backup.disconnect_done'));
    expect(englishLeft(view.container, data)).toEqual([]);
    view.unmount();

    const nothing = renderHindi(<DisconnectDrive onDisconnect={vi.fn(async () => false)} />);
    await userEvent.click(screen.getByRole('button', { name: hi('backup.disconnect_drive') }));
    await userEvent.click(screen.getByRole('button', { name: hi('backup.disconnect_button') }));
    expect(screen.getByRole('status')).toHaveTextContent(hi('backup.disconnect_nothing'));
    expect(englishLeft(nothing.container, data)).toEqual([]);
  });
});
