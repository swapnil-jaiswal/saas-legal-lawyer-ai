// C5b: the rest of the take list: stale ticks, double presses, refusals and the Hindi words.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { dateOf, factOf, orderOf, versionOf } from '@arzi/core/caseFixtures';
import type { PaperOffer } from '@arzi/core/caseEntries';
import type { Take, TakeRow } from '@arzi/core/caseTaking';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { TakeList } from './TakeList';
import { t } from './testWords';

const hi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;

const tickRow: TakeRow = { entryId: 'e1', itemKind: 'fact', version: versionOf('v1', { content: factOf('He holds the shop.') }),
  way: 'tick', refusal: null, fresh: true };
const withdrawnRow: TakeRow = { entryId: 'e4', itemKind: 'fact', version: versionOf('v4', { content: factOf('Old note.') }),
  way: 'none', refusal: 'withdrawn', fresh: false };
const conflictRow: TakeRow = { entryId: 'e5', itemKind: null, version: null, way: 'none', refusal: 'conflict', fresh: false };
const unreadableRow: TakeRow = { entryId: 'e6', itemKind: null, version: null, way: 'none', refusal: 'unreadable', fresh: false };
const orderRow: TakeRow = { entryId: 'e3', itemKind: 'order', version: versionOf('v3', { content: orderOf('The shop shall stay shut.') }),
  way: 'order', refusal: null, fresh: false };
const rows: TakeRow[] = [tickRow, withdrawnRow, conflictRow, unreadableRow, orderRow];
const offer: PaperOffer = { itemKind: 'fact', itemId: 'p1', content: factOf('Notice was served.'), link: null };
const offers: PaperOffer[] = [offer];
const noTakes: Take[] = [];
const oneTick: Take[] = [{ entryId: 'e1', versionId: 'v1', as: 'fact' }];
const staleTick: Take[] = [{ entryId: 'e1', versionId: 'old-version', as: 'fact' }];
const noChanges: string[] = [];
const onlyE1Changed = ['e1'];

const base = { t, rows, value: noTakes, lastSyncedAt: null, heldOrder: null, notYet: [] as PaperOffer[], changed: noChanges };

it('shows a tick on the version it was made on and unticks it on a second press', () => {
  const onChange = vi.fn();
  const { rerender } = render(<TakeList {...base} value={oneTick} onChange={onChange} onAddAndTake={() => Promise.resolve(true)} />);
  expect((screen.getAllByRole('checkbox')[0] as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getAllByRole('checkbox')[0]!);
  expect(onChange).toHaveBeenLastCalledWith([]);
  rerender(<TakeList {...base} value={staleTick} onChange={onChange} onAddAndTake={() => Promise.resolve(true)} changed={onlyE1Changed} />);
  expect((screen.getAllByRole('checkbox')[0] as HTMLInputElement).checked).toBe(false);
  fireEvent.click(screen.getAllByRole('checkbox')[0]!);
  expect(onChange).toHaveBeenLastCalledWith([{ entryId: 'e1', versionId: 'v1', as: 'fact' }]);
});

it('sends an offer of this paper once when it is pressed twice, and again only when the offers change', () => {
  const onAddAndTake = vi.fn(() => Promise.resolve(true));
  const { rerender } = render(<TakeList {...base} notYet={offers} onChange={() => {}} onAddAndTake={onAddAndTake} />);
  const box = screen.getByRole('checkbox', { name: 'Notice was served.' });
  fireEvent.click(box);
  fireEvent.click(box);
  expect(onAddAndTake).toHaveBeenCalledTimes(1);
  expect(onAddAndTake).toHaveBeenCalledWith(offer);
  rerender(<TakeList {...base} notYet={[...offers]} onChange={() => {}} onAddAndTake={onAddAndTake} />);
  expect((screen.getByRole('checkbox', { name: 'Notice was served.' }) as HTMLInputElement).disabled).toBe(false);
});

it('says why a withdrawn, conflicted or unreadable entry cannot be taken, and offers no tick for it', () => {
  render(<TakeList {...base} onChange={() => {}} onAddAndTake={() => Promise.resolve(true)} />);
  expect(screen.getByText('This entry was taken off the list.')).toBeVisible();
  expect(screen.getByText('Two devices changed this entry. Settle it first.')).toBeVisible();
  expect(screen.getByText('Cannot be read in full')).toBeVisible();
  expect(screen.getByText('Old note.')).toBeVisible();
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
});

it('shows the held order beside an order and sends the impugned choice as it is', () => {
  const onChange = vi.fn();
  render(<TakeList {...base} heldOrder="Earlier order." onChange={onChange} onAddAndTake={() => Promise.resolve(true)} />);
  expect(screen.getByText('This paper already has an order: Earlier order.')).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'Use as the impugned order of this paper' }));
  expect(onChange).toHaveBeenCalledWith([{ entryId: 'e3', versionId: 'v3', as: 'impugned_order' }]);
});

it('shows no held order line when the paper holds no order', () => {
  render(<TakeList {...base} onChange={() => {}} onAddAndTake={() => Promise.resolve(true)} />);
  expect(screen.queryByText(/This paper already has an order/)).toBeNull();
});

it('marks the date choice as checked when a date row was taken', () => {
  render(<TakeList {...base} value={[{ entryId: 'e3', versionId: 'v3', as: 'date' }]} onChange={() => {}} onAddAndTake={() => Promise.resolve(true)} />);
  expect((screen.getByRole('radio', { name: 'Use as a row in the list of dates' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('radio', { name: 'Use as the impugned order of this paper' }) as HTMLInputElement).checked).toBe(false);
});

it('says the same things in Hindi through the catalogue', async () => {
  // Every point the English screen makes, each checked against its catalogue words in Hindi.
  const dateRow: TakeRow = { entryId: 'd1', itemKind: 'date', version: versionOf('vd', { content: dateOf('Notice served') }),
    way: 'tick', refusal: null, fresh: true };
  const notSaved: PaperOffer = { itemKind: 'fact', itemId: 'p9', content: factOf('Not yet saved.'), link: null };
  render(<TakeList {...base} t={hi} rows={[...rows, dateRow]} value={[]} lastSyncedAt="2031-02-03T00:00:00.000Z"
    heldOrder="Earlier order." changed={['e1']} notYet={[notSaved]} onChange={() => {}}
    onAddAndTake={() => Promise.resolve(false)} />);
  expect(screen.getByRole('heading', { name: hi('case_register.take_heading') })).toBeVisible();
  expect(screen.getByText(hi('case_register.take_intro'))).toBeVisible();
  expect(screen.getByText(hi('case_register.last_synced', { when: '3 फरवरी 2031' }))).toBeVisible();
  expect(screen.getAllByText(hi('case_register.standing.ours'))[0]).toBeVisible();
  expect(screen.getByText(hi('case_register.take_changed'))).toBeVisible();
  expect(screen.getByText(hi('case_register.take_order_held', { order: 'Earlier order.' }))).toBeVisible();
  expect(screen.getByText(hi('case_register.refused.withdrawn'))).toBeVisible();
  expect(screen.getByText(hi('case_register.conflict'))).toBeVisible();
  expect(screen.getByText(hi('case_register.unreadable'))).toBeVisible();
  expect(screen.getByText('यह प्रविष्टि सूची से हटाई गई है।')).toBeVisible();
  const group = screen.getByRole('radiogroup', { name: 'The shop shall stay shut.' });
  expect(within(group).getByRole('radio', { name: hi('case_register.take_order_impugned') })).toBeVisible();
  expect(within(group).getByRole('radio', { name: hi('case_register.take_order_date') })).toBeVisible();
  expect(within(group).getByRole('radio', { name: hi('case_register.take_order_none') })).toBeVisible();
  expect(screen.getByRole('heading', { name: hi('case_register.take_not_yet') })).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Not yet saved.' }));
  await act(async () => { await Promise.resolve(); });
  expect(screen.getByText(hi('case_register.error.not_saved'))).toBeVisible();
});

it('shows no lone colon for a date whose day was never written down', () => {
  const undated = { ...rows[0]!, entryId: 'e9', itemKind: 'date' as const, way: 'tick' as const,
    version: { ...rows[0]!.version!, content: { kind: 'date' as const, text: 'Invented notice served.', date: null, dateText: '', asOn: null } } };
  render(<TakeList {...base} rows={[undated]} value={[]} onChange={() => {}} onAddAndTake={async () => true} />);
  expect(screen.getByText('Invented notice served.').textContent).toBe('Invented notice served.');
});
