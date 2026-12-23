// C5b repair: one impugned order at a time, a choice to use no order, only standing takes sent, focus kept after a save,
// the date separator, and the saves (true, false, rejection, a slow answer, two offers at once).
import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { dateOf, factOf, orderOf, versionOf } from '@arzi/core/caseFixtures';
import type { PaperOffer } from '@arzi/core/caseEntries';
import type { Take, TakeRow } from '@arzi/core/caseTaking';
import { TakeList } from './TakeList';
import { t } from './testWords';

const rows: TakeRow[] = ['a', 'b'].map((id) => ({ entryId: id, itemKind: 'order', version: versionOf('v' + id, { content: orderOf('Order ' + id) }), way: 'order', refusal: null, fresh: false }));
let last: readonly Take[] = [];
const H = () => { const [v, set] = useState<readonly Take[]>([]); last = v;
  return <TakeList t={t} rows={rows} value={v} lastSyncedAt={null} heldOrder={null} notYet={[]} onChange={set} onAddAndTake={vi.fn()} changed={[]} />; };
const impugned = 'Use as the impugned order of this paper';
const none = 'Do not use in this paper';

it('only one order can be the impugned one', () => {
  render(<H />);
  // Each order has three choices; the impugned choice of Order b is found by its group, not by its place in the page.
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Order a' })).getByRole('radio', { name: impugned }));
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Order b' })).getByRole('radio', { name: impugned }));
  expect(last.filter((x) => x.as === 'impugned_order')).toEqual([{ entryId: 'b', versionId: 'vb', as: 'impugned_order' }]);
});

it('an order choice can be taken back', () => {
  render(<H />);
  const r = screen.getAllByRole('radio')[0]!;
  fireEvent.click(r); fireEvent.click(r);
  expect(last).toHaveLength(0);
});

it('does not use the order when the third choice is pressed', () => {
  render(<H />);
  const group = screen.getByRole('radiogroup', { name: 'Order a' });
  expect((within(group).getByRole('radio', { name: none }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(within(group).getByRole('radio', { name: impugned }));
  expect((within(group).getByRole('radio', { name: none }) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(within(group).getByRole('radio', { name: none }));
  expect(last).toHaveLength(0);
});

it('sends only takes that still stand on the screen', () => {
  const onChange = vi.fn();
  const fact: TakeRow = { entryId: 'f1', itemKind: 'fact', version: versionOf('vf', { content: factOf('He holds the shop.') }), way: 'tick', refusal: null, fresh: true };
  const withdrawn: TakeRow = { entryId: 'w1', itemKind: 'fact', version: versionOf('vw', { content: factOf('Old note.') }), way: 'none', refusal: 'withdrawn', fresh: false };
  const stale: Take[] = [{ entryId: 'f1', versionId: 'old', as: 'fact' }, { entryId: 'w1', versionId: 'vw', as: 'fact' }, { entryId: 'gone', versionId: 'x', as: 'fact' }];
  render(<TakeList t={t} rows={[fact, withdrawn]} value={stale} lastSyncedAt={null} heldOrder={null} notYet={[]} onChange={onChange}
    onAddAndTake={() => Promise.resolve(true)} changed={[]} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'He holds the shop.' }));
  expect(onChange).toHaveBeenLastCalledWith([{ entryId: 'f1', versionId: 'vf', as: 'fact' }]);
});

it('puts ": " between a date and its words, in the list and in the offers', () => {
  const dateRow: TakeRow = { entryId: 'd1', itemKind: 'date', version: versionOf('vd', { content: dateOf('Notice served') }), way: 'tick', refusal: null, fresh: true };
  const offer: PaperOffer = { itemKind: 'date', itemId: 'p2', content: dateOf('Hearing held'), link: null };
  render(<TakeList t={t} rows={[dateRow]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[offer]} onChange={() => {}}
    onAddAndTake={() => Promise.resolve(true)} changed={[]} />);
  expect(screen.getByText('9 January 2031: Notice served')).toBeVisible();
  expect(screen.getByRole('checkbox', { name: '9 January 2031: Hearing held' })).toBeVisible();
});

it('keeps the keyboard focus on an offer after it is saved', async () => {
  const offer: PaperOffer = { itemKind: 'fact', itemId: 'p1', content: factOf('Notice was served.'), link: null };
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[offer]} onChange={() => {}}
    onAddAndTake={() => Promise.resolve(true)} changed={[]} />);
  const box = screen.getByRole('checkbox', { name: 'Notice was served.' });
  box.focus();
  fireEvent.click(box);
  await act(async () => { await Promise.resolve(); });
  expect(box).toHaveAttribute('aria-disabled', 'true');
  expect(box).not.toBeDisabled();
  expect(document.activeElement).toBe(box);
  fireEvent.click(box);
  expect(document.activeElement).toBe(box);
});

it('sends an offer once when the answer is true, and keeps it disabled', async () => {
  const offer: PaperOffer = { itemKind: 'fact', itemId: 'p1', content: factOf('Notice was served.'), link: null };
  const onAddAndTake = vi.fn(() => Promise.resolve(true));
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[offer]} onChange={() => {}} onAddAndTake={onAddAndTake} changed={[]} />);
  const box = screen.getByRole('checkbox', { name: 'Notice was served.' });
  fireEvent.click(box);
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('shows the not-saved words and lets the offer be pressed again at once when the answer is false', async () => {
  const offer: PaperOffer = { itemKind: 'fact', itemId: 'p1', content: factOf('Notice was served.'), link: null };
  const onAddAndTake = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[offer]} onChange={() => {}} onAddAndTake={onAddAndTake} changed={[]} />);
  const box = screen.getByRole('checkbox', { name: 'Notice was served.' });
  fireEvent.click(box);
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByRole('alert')).toHaveTextContent('The register could not be saved. Try again.');
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(2);
});

it('shows the not-saved words when the answer is a rejection, and the offer can be pressed again', async () => {
  const offer: PaperOffer = { itemKind: 'fact', itemId: 'p1', content: factOf('Notice was served.'), link: null };
  const onAddAndTake = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce(true);
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[offer]} onChange={() => {}} onAddAndTake={onAddAndTake} changed={[]} />);
  const box = screen.getByRole('checkbox', { name: 'Notice was served.' });
  fireEvent.click(box);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(screen.getByRole('alert')).toHaveTextContent('The register could not be saved. Try again.');
  expect(screen.getByRole('alert').textContent).not.toContain('disk full');
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(2);
});

it('sends a slow offer once however often it is pressed while the answer is out', async () => {
  const offer: PaperOffer = { itemKind: 'fact', itemId: 'p1', content: factOf('Notice was served.'), link: null };
  let answer: (ok: boolean) => void = () => {};
  const onAddAndTake = vi.fn(() => new Promise<boolean>((resolve) => { answer = resolve; }));
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[offer]} onChange={() => {}} onAddAndTake={onAddAndTake} changed={[]} />);
  const box = screen.getByRole('checkbox', { name: 'Notice was served.' });
  fireEvent.click(box); fireEvent.click(box); fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(1);
  await act(async () => { answer(true); await Promise.resolve(); });
  expect(onAddAndTake).toHaveBeenCalledTimes(1);
  expect(box).toHaveAttribute('aria-disabled', 'true');
});

it('sends two offers pressed at once, and stores both', async () => {
  const one: PaperOffer = { itemKind: 'fact', itemId: 'p1', content: factOf('First served.'), link: null };
  const two: PaperOffer = { itemKind: 'fact', itemId: 'p2', content: factOf('Second served.'), link: null };
  const onAddAndTake = vi.fn(() => Promise.resolve(true));
  render(<TakeList t={t} rows={[]} value={[]} lastSyncedAt={null} heldOrder={null} notYet={[one, two]} onChange={() => {}} onAddAndTake={onAddAndTake} changed={[]} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'First served.' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Second served.' }));
  await act(async () => { await Promise.resolve(); });
  expect(onAddAndTake).toHaveBeenCalledTimes(2);
  expect(onAddAndTake).toHaveBeenCalledWith(one);
  expect(onAddAndTake).toHaveBeenCalledWith(two);
  expect(screen.getByRole('checkbox', { name: 'First served.' })).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('checkbox', { name: 'Second served.' })).toHaveAttribute('aria-disabled', 'true');
});
