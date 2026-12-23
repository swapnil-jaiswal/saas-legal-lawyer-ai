// C3b-4: the press rules of the entries and the conflict view, and the look-alike note.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { entryOf, factOf, versionOf } from '@arzi/core/caseFixtures';
import { EntryConflict } from './EntryConflict';
import { RegisterEntries } from './RegisterEntries';
import { t } from './testWords';

afterEach(() => { vi.useRealTimers(); });

const v2 = versionOf('v2', { content: factOf('Sealed in May.'), reason: 'corrected', after: ['v1'], device: 'dev-a' });
const v3 = versionOf('v3', { content: factOf('Sealed in June.'), reason: 'corrected', after: ['v1'], device: 'dev-b' });

it('takes off an entry once when the button is pressed twice', () => {
  const onWithdraw = vi.fn();
  render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', versionOf('v1'))]} lookAlikes={[]} onNew={() => {}} onVersion={() => {}}
    onWithdraw={onWithdraw} onSettle={() => {}} />);
  const button = screen.getByRole('button', { name: 'Take off the list' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(onWithdraw).toHaveBeenCalledTimes(1);
  expect(onWithdraw).toHaveBeenCalledWith('e1');
});

it('takes a later press again once the short gap has passed', () => {
  vi.useFakeTimers();
  const onWithdraw = vi.fn();
  render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', versionOf('v1'))]} lookAlikes={[]} onNew={() => {}} onVersion={() => {}}
    onWithdraw={onWithdraw} onSettle={() => {}} />);
  const button = screen.getByRole('button', { name: 'Take off the list' });
  fireEvent.click(button);
  vi.advanceTimersByTime(1000);
  fireEvent.click(button);
  expect(onWithdraw).toHaveBeenCalledTimes(2);
});

it('offers no take-off or change on an entry that cannot be read in full', () => {
  const onVersion = vi.fn();
  render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e2', { odd: 1 })]} lookAlikes={[]} onNew={() => {}} onVersion={onVersion}
    onWithdraw={() => {}} onSettle={() => {}} />);
  expect(screen.getByText('Cannot be read in full')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Take off the list' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Change this entry' })).toBeNull();
});

it('lets a withdrawn entry be changed but not taken off again', () => {
  const onVersion = vi.fn();
  const withdrawn = versionOf('v2', { content: factOf('Sealed in May.'), reason: 'withdrawn', after: ['v1'] });
  render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', versionOf('v1'), withdrawn)]} lookAlikes={[]} onNew={() => {}}
    onVersion={onVersion} onWithdraw={() => {}} onSettle={() => {}} />);
  expect(screen.getByText('Taken off the list')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Take off the list' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Change this entry' }));
  expect(onVersion).toHaveBeenCalledWith('e1');
});

it('starts a new entry from the top of the list, and says an entry looks like one already there', () => {
  const onNew = vi.fn();
  const { container } = render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', versionOf('v1'))]}
    lookAlikes={[['e1', 'e9']]} onNew={onNew} onVersion={() => {}} onWithdraw={() => {}} onSettle={() => {}} />);
  expect(container.textContent).toMatch(/looks like an entry already in the register/);
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
  expect(onNew).toHaveBeenCalledTimes(1);
});

it('sends a conflict to be settled once, however often it is pressed', () => {
  const onSettle = vi.fn();
  render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', versionOf('v1'), v2, v3)]} lookAlikes={[]} onNew={() => {}}
    onVersion={() => {}} onWithdraw={() => {}} onSettle={onSettle} />);
  const button = screen.getByRole('button', { name: /Settle it first/ });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(onSettle).toHaveBeenCalledTimes(1);
  expect(onSettle).toHaveBeenCalledWith('e1');
});

it('shows the history of an entry, the earlier words included, and never "verified"', () => {
  const { container } = render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', versionOf('v1', { content: factOf('Sealed in April.') }), v2)]}
    lookAlikes={[]} onNew={() => {}} onVersion={() => {}} onWithdraw={() => {}} onSettle={() => {}} />);
  expect(container.textContent).toMatch(/Sealed in April\./);
  expect(container.textContent).toMatch(/The earlier words were wrong/);
  expect(container.textContent).not.toMatch(/verified/i);
});

it('a conflict view picks each side once and never picks by itself', () => {
  const onPick = vi.fn();
  const onType = vi.fn();
  const onClose = vi.fn();
  render(<EntryConflict t={t} thisDeviceId="dev-a" versions={[v2, v3]} onPick={onPick} onType={onType} onClose={onClose} />);
  expect(onPick).not.toHaveBeenCalled();
  const first = screen.getAllByRole('button', { name: 'Use these words' })[0]!;
  fireEvent.click(first);
  fireEvent.click(first);
  expect(onPick).toHaveBeenCalledTimes(1);
  expect(onPick).toHaveBeenCalledWith(v2);
  fireEvent.click(screen.getByRole('button', { name: 'Type other words' }));
  expect(onType).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('a conflict view shows the day of each side and no raw device id', () => {
  const { container } = render(<EntryConflict t={t} thisDeviceId="dev-a" versions={[v2, v3]} onPick={() => {}} onType={() => {}} onClose={() => {}} />);
  expect(container.textContent).not.toMatch(/dev-a/);
  expect(container.textContent).not.toMatch(/dev-b/);
  expect(container.textContent).toMatch(/Approved by you on 1 March 2031/);
});
