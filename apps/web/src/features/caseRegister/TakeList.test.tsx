// C5b: "From the case register".
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { factOf, orderOf, versionOf } from '@arzi/core/caseFixtures';
import type { TakeRow } from '@arzi/core/caseTaking';
import { TakeList } from './TakeList';
import { t } from './testWords';

const rows: TakeRow[] = [
  { entryId: 'e1', itemKind: 'fact', version: versionOf('v1', { content: factOf('He holds the shop.', '2031-03-03') }), way: 'tick', refusal: null, fresh: true },
  { entryId: 'e2', itemKind: 'fact', version: versionOf('v2', { content: factOf('They say it is theirs.'), standing: 'other_side_says' }), way: 'none', refusal: 'other_side_says', fresh: false },
  { entryId: 'e3', itemKind: 'order', version: versionOf('v3', { content: orderOf('The shop shall stay shut.') }), way: 'order', refusal: null, fresh: false },
];
const show = (over = {}) => {
  const onChange = vi.fn();
  render(<TakeList t={t} rows={rows} value={[]} lastSyncedAt={null} heldOrder="Earlier order." notYet={[]} onChange={onChange} onAddAndTake={() => Promise.resolve(true)} changed={[]} {...over} />);
  return onChange;
};

it('ticks nothing at the start, offers no "tick all" and says what a tick means', () => {
  const onChange = show();
  const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
  expect(boxes.map((box) => box.checked)).toEqual([false]);
  expect(screen.queryByText(/all/i, { selector: 'button, label' })).toBeNull();
  expect(screen.getByText(/will be used as a confirmed fact of this paper/)).toBeVisible();
  expect(screen.getByText(/Is it still so\?/)).toBeVisible();
  fireEvent.click(boxes[0]!);
  expect(onChange).toHaveBeenCalledWith([{ entryId: 'e1', versionId: 'v1', as: 'fact' }]);
});
it('says why an entry cannot be ticked', () => {
  show();
  expect(screen.getByText('They say it is theirs.')).toBeVisible();
  expect(screen.getByText(/The other side says this, so it cannot be taken/)).toBeVisible();
});
it('gives an order its two choices beside the order the paper holds', () => {
  const onChange = show();
  expect(screen.getByText(/Earlier order\./)).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'Use as a row in the list of dates' }));
  expect(onChange).toHaveBeenCalledWith([{ entryId: 'e3', versionId: 'v3', as: 'date' }]);
});
it('shows a tick that was refused because the words changed', () => {
  show({ changed: ['e1'] });
  expect(screen.getByRole('alert').textContent).toMatch(/This entry has changed/);
});
