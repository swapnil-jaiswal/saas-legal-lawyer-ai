// C5b: an offer that is added and taken is saved once per press, each offer on its own, and a save that is not stored
// shows the not-saved words and lets the press work again at once.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PaperOffer } from '@arzi/core/caseEntries';
import { factOf } from '@arzi/core/caseFixtures';
import { TakeList } from './TakeList';
import { t } from './testWords';

const offers: PaperOffer[] = ['The shop was sealed.', 'It rained.'].map((text, i) => ({ itemKind: 'fact' as const, itemId: `f${i}`, content: factOf(text), link: null }));
const never = (): Promise<boolean> => new Promise<boolean>(() => {});
const notStored = (): Promise<boolean> => Promise.resolve(false);
const stored = (): Promise<boolean> => Promise.resolve(true);
const failing = (): Promise<boolean> => Promise.reject(new Error('refused'));

it('shows the not-saved words when the save is not stored, and the box works again at once', async () => {
  const onAddAndTake = vi.fn(notStored);
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={offers.slice(0, 1)} onChange={() => {}}
    onAddAndTake={onAddAndTake} changed={[]} />);
  const box = screen.getByRole('checkbox') as HTMLInputElement;
  fireEvent.click(box);
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not be saved/);
  expect(box.disabled).toBe(false);
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(2);
});

it('shows the not-saved words when the save fails', async () => {
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={offers.slice(0, 1)} onChange={() => {}}
    onAddAndTake={vi.fn(failing)} changed={[]} />);
  fireEvent.click(screen.getByRole('checkbox'));
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not be saved/);
});

it('does nothing on a second press while the save is still running, however slow', () => {
  const onAddAndTake = vi.fn(never);
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={offers.slice(0, 1)} onChange={() => {}}
    onAddAndTake={onAddAndTake} changed={[]} />);
  const box = screen.getByRole('checkbox');
  fireEvent.click(box);
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(1);
});

it('saves each offer on its own, so a slow save does not hold back another offer', () => {
  const onAddAndTake = vi.fn(never);
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={offers} onChange={() => {}}
    onAddAndTake={onAddAndTake} changed={[]} />);
  const [first, second] = screen.getAllByRole('checkbox');
  fireEvent.click(first!);
  fireEvent.click(second!);
  expect(onAddAndTake).toHaveBeenCalledTimes(2);
  expect(onAddAndTake).toHaveBeenNthCalledWith(1, offers[0]);
  expect(onAddAndTake).toHaveBeenNthCalledWith(2, offers[1]);
});

it('does not save an offer again once it is stored, and shows no alert', async () => {
  const onAddAndTake = vi.fn(stored);
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={offers.slice(0, 1)} onChange={() => {}}
    onAddAndTake={onAddAndTake} changed={[]} />);
  const box = screen.getByRole('checkbox') as HTMLInputElement;
  fireEvent.click(box);
  await waitFor(() => expect(box.getAttribute('aria-disabled')).toBe('true'));
  expect(box.disabled).toBe(false);
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('alert')).toBeNull();
});
