// Answers to a press on an offer that is not yet in the register, seen as the advocate sees them: a refusal and a later
// stored press clear the not-saved line, a re-render while a save is out does not open the offer to a second send, and
// one refused offer does not hold back or unlock another.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PaperOffer } from '@arzi/core/caseEntries';
import { factOf } from '@arzi/core/caseFixtures';
import { TakeList } from './TakeList';
import { t } from './testWords';

const NOT_SAVED = t('case_register.error.not_saved');
const offerOf = (id: string, text: string): PaperOffer => ({ itemKind: 'fact', itemId: id, content: factOf(text), link: null });
const one = offerOf('p1', 'Notice was served.');
const two = offerOf('p2', 'Second served.');
const never = (): Promise<boolean> => new Promise<boolean>(() => {});

it('a refused press and then a stored one clear the not-saved line and the offer stays taken', async () => {
  const onAddAndTake = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[one]} onChange={() => {}}
    onAddAndTake={onAddAndTake} changed={[]} />);
  const box = screen.getByRole('checkbox', { name: 'Notice was served.' });
  fireEvent.click(box);
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  fireEvent.click(box);
  await act(async () => {});
  expect(screen.queryByRole('alert')).toBeNull();
  expect(box).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(2);
});

it('a re-render with a new list while the save is out does not let the offer be sent a second time', async () => {
  const onAddAndTake = vi.fn(never);
  const list = (notYet: PaperOffer[]) => (
    <TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={notYet} onChange={() => {}}
      onAddAndTake={onAddAndTake} changed={[]} />);
  const view = render(list([one]));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Notice was served.' }));
  view.rerender(list([{ ...one }, two]));
  const box = screen.getByRole('checkbox', { name: 'Notice was served.' });
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(1);
});

it('one refused offer shows the not-saved line and can be pressed again, while a stored offer next to it stays taken', async () => {
  const onAddAndTake = vi.fn((offer: PaperOffer) => Promise.resolve(offer.itemId !== 'p1'));
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[one, two]} onChange={() => {}}
    onAddAndTake={onAddAndTake} changed={[]} />);
  const refused = screen.getByRole('checkbox', { name: 'Notice was served.' });
  const stored = screen.getByRole('checkbox', { name: 'Second served.' });
  fireEvent.click(refused);
  fireEvent.click(stored);
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect(refused).toHaveAttribute('aria-disabled', 'false');
  expect(stored).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(refused);
  expect(onAddAndTake).toHaveBeenCalledTimes(3);
  expect(onAddAndTake).toHaveBeenLastCalledWith(one);
});
