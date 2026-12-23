// Repair round: the failed-save alert belongs to the offers it was raised for and goes with them.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { factOf, versionOf } from '@arzi/core/caseFixtures';
import type { TakeRow } from '@arzi/core/caseTaking';
import { TakeList } from './TakeList';
import { t } from './testWords';

const rows: TakeRow[] = [
  { entryId: 'e1', itemKind: 'fact', version: versionOf('v1', { content: factOf('He holds the shop.') }), way: 'tick', refusal: null, fresh: true },
];
const offer = (id: string, text: string) => ({ itemKind: 'fact' as const, itemId: id, content: factOf(text), link: null });

it('clears the not-saved alert when the offers change to another paper', async () => {
  const view = (notYet: ReturnType<typeof offer>[]) => (
    <TakeList t={t} rows={rows} value={[]} lastSyncedAt={null} heldOrder={null} notYet={notYet}
      onChange={() => {}} onAddAndTake={() => Promise.reject(new Error('no'))} changed={[]} />
  );
  const { rerender } = render(view([offer('f1', 'The shop was sealed.')]));
  const notYet = screen.getByRole('heading', { name: 'In this paper, not yet in the register' }).closest('section')!;
  fireEvent.click(within(notYet).getByRole('checkbox'));
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
  rerender(view([offer('f2', 'It rained.')]));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});
