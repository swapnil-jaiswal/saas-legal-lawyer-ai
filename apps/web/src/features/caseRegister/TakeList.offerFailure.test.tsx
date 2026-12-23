// A failed offer keeps its not-saved words when another offer on the same list is saved. Invented words only.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PaperOffer } from '@arzi/core/caseEntries';
import { factOf } from '@arzi/core/caseFixtures';
import { TakeList } from './TakeList';
import { t } from './testWords';

const offers: PaperOffer[] = ['The gate was locked.', 'The fence was broken.'].map((text, i) => ({ itemKind: 'fact' as const, itemId: `g${i}`, content: factOf(text), link: null }));

it('keeps the not-saved words of a failed offer after another offer is saved', async () => {
  const onAddAndTake = vi.fn((offer: PaperOffer) => (offer.itemId === 'g0' ? Promise.reject(new Error('refused')) : Promise.resolve(true)));
  render(
    <TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={offers} onChange={() => {}}
      onAddAndTake={onAddAndTake} changed={[]} />,
  );
  const [first, second] = screen.getAllByRole('checkbox');
  fireEvent.click(first!);
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not be saved/);
  fireEvent.click(second!);
  await waitFor(() => expect(second).toHaveAttribute('aria-disabled', 'true'));
  expect(screen.getByRole('alert')).toHaveTextContent(/could not be saved/);
});
