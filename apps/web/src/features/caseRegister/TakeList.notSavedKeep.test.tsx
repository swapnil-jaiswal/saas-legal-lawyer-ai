// The not-saved words stay while the same offers are listed, however often the list is given again, and go only when the
// set of offers changes.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PaperOffer } from '@arzi/core/caseEntries';
import { factOf } from '@arzi/core/caseFixtures';
import { TakeList } from './TakeList';
import { t } from './testWords';

const offers: PaperOffer[] = ['The shop was sealed.', 'It rained.'].map((text, i) => ({ itemKind: 'fact' as const, itemId: `f${i}`, content: factOf(text), link: null }));
const failing = (): Promise<boolean> => Promise.reject(new Error('refused'));

it('keeps the not-saved words when the list is given again with the same offers', async () => {
  const onAddAndTake = vi.fn(failing);
  const view = (list: PaperOffer[]) => (
    <TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={list} onChange={() => {}}
      onAddAndTake={onAddAndTake} changed={[]} />
  );
  const { rerender } = render(view(offers.slice(0, 1)));
  fireEvent.click(screen.getByRole('checkbox'));
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not be saved/);
  rerender(view(offers.slice(0, 1)));
  rerender(view(offers.slice(0, 1)));
  expect(screen.getByRole('alert')).toHaveTextContent(/could not be saved/);
});

it('clears the not-saved words when the offers change', async () => {
  const onAddAndTake = vi.fn(failing);
  const view = (list: PaperOffer[]) => (
    <TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={list} onChange={() => {}}
      onAddAndTake={onAddAndTake} changed={[]} />
  );
  const { rerender } = render(view(offers.slice(0, 1)));
  fireEvent.click(screen.getByRole('checkbox'));
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not be saved/);
  rerender(view(offers));
  expect(screen.queryByRole('alert')).toBeNull();
});
