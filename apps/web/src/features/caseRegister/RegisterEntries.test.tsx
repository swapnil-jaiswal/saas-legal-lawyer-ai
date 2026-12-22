// C3b-2: the entries and the conflict view.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { entryOf, factOf, versionOf } from '@arzi/core/caseFixtures';
import { EntryConflict } from './EntryConflict';
import { RegisterEntries } from './RegisterEntries';
import { t } from './testWords';

const v2 = versionOf('v2', { content: factOf('Sealed in May.'), reason: 'corrected', after: ['v1'], device: 'dev-a' });
const v3 = versionOf('v3', { content: factOf('Sealed in June.'), reason: 'corrected', after: ['v1'], device: 'dev-b' });
const none = { onNew: vi.fn(), onVersion: vi.fn(), onWithdraw: vi.fn() };

it('shows the words in force, the standing, the source and the approval, and never "verified"', () => {
  const { container } = render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', versionOf('v1'), v2)]} lookAlikes={[]} {...none} onSettle={() => {}} />);
  expect(screen.getByText('Sealed in May.')).toBeVisible();
  for (const text of [/Our fact/, /Invented petition/, /Approved by you on/]) expect(container.textContent).toMatch(text);
  expect(container.textContent).not.toMatch(/verified/i);
  fireEvent.click(screen.getByRole('button', { name: 'Take off the list' }));
  expect(none.onWithdraw).toHaveBeenCalledWith('e1');
});
it('sends a conflict to be settled and says when an entry cannot be read', () => {
  const onSettle = vi.fn();
  render(<RegisterEntries t={t} thisDeviceId="dev-a" entries={[entryOf('e1', versionOf('v1'), v2, v3), entryOf('e2', { odd: 1 })]} lookAlikes={[]} {...none} onSettle={onSettle} />);
  expect(screen.getByText('Cannot be read in full')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Settle it first/ }));
  expect(onSettle).toHaveBeenCalledWith('e1');
});
it('lets the advocate pick one side', () => {
  const onPick = vi.fn();
  render(<EntryConflict t={t} thisDeviceId="dev-a" versions={[v2, v3]} onPick={onPick} onType={() => {}} onClose={() => {}} />);
  expect(screen.getByText('Sealed in May.')).toBeVisible();
  fireEvent.click(screen.getAllByRole('button', { name: 'Use these words' })[1]!);
  expect(onPick).toHaveBeenCalledWith(v3);
});
