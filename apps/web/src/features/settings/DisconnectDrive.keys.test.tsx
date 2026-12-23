// Keyboard of the registry defect checks settings: Enter saves an edit or adds the check, Escape leaves the edit
// without saving, and the live status of Disconnecting keeps one region in place from the start. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import { resetDefectSettingsCache } from '../../lib/defectSettingsStore';
import { DefectChecksSettings } from './DefectChecksSettings';
import { DisconnectDrive } from './DisconnectDrive';

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
};

describe('DefectChecksSettings keyboard', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetDefectSettingsCache();
  });
  afterEach(() => {
    window.localStorage.clear();
    resetDefectSettingsCache();
  });

  const addCheck = async (user: ReturnType<typeof userEvent.setup>, title = 'Made-up own check') => {
    await user.type(screen.getByLabelText('Short title'), title);
    await user.click(screen.getByRole('button', { name: 'Add check' }));
  };

  it('saves the edit when Enter is pressed in the title field', async () => {
    const user = userEvent.setup();
    render(<DefectChecksSettings builtIn={[]} />);
    await addCheck(user);
    await user.click(screen.getByRole('button', { name: 'Edit Made-up own check' }));
    const editTitle = within(screen.getByRole('list', { name: 'Your own defect checks' })).getByLabelText('Short title');
    await user.clear(editTitle);
    await user.type(editTitle, 'Edited made-up check{Enter}');
    expect(screen.getByRole('button', { name: 'Edit Edited made-up check' })).toHaveFocus();
  });

  it('cancels the edit on Escape and returns the focus to the Edit button', async () => {
    const user = userEvent.setup();
    render(<DefectChecksSettings builtIn={[]} />);
    await addCheck(user);
    await user.click(screen.getByRole('button', { name: 'Edit Made-up own check' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit Made-up own check' })).toHaveFocus();
  });

  it('adds the check when Enter is pressed in the new title field', async () => {
    const user = userEvent.setup();
    render(<DefectChecksSettings builtIn={[]} />);
    await user.type(screen.getByLabelText('Short title'), 'Enter added check{Enter}');
    expect(screen.getByRole('checkbox', { name: 'Enter added check' })).toBeInTheDocument();
  });
});

describe('DisconnectDrive keyboard and status', () => {
  it('keeps one live status region in place before the work starts, and moves the keyboard with each step', async () => {
    const pending = deferred<boolean>();
    render(<DisconnectDrive onDisconnect={() => pending.promise} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    // The question has the keyboard, and the status region is already in place (empty) so its word is read when it
    // changes.
    expect(screen.getByText(translate('en', 'backup.disconnect_confirm'))).toHaveFocus();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('');
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(status).toHaveTextContent(translate('en', 'backup.disconnect_working'));
    await act(async () => { pending.resolve(true); });
    expect(status).toHaveTextContent(translate('en', 'backup.disconnect_done'));
    expect(status).toHaveFocus();
  });

  it('returns the keyboard to the trigger when Keep it closes the question', async () => {
    render(<DisconnectDrive onDisconnect={vi.fn(async () => true)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.getByRole('button', { name: 'Disconnect Google Drive' })).toHaveFocus();
  });

  it('puts the keyboard on Try again when the disconnect fails', async () => {
    render(<DisconnectDrive onDisconnect={vi.fn(async () => { throw new Error('invented failure'); })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }));
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(translate('en', 'backup.disconnect_failed'));
    expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus();
  });
});
