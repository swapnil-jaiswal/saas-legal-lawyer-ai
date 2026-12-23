import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, dateOf, entryOf, factOf, linkOf, matterOf, orderOf, paperDate, paperFact, personOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { entryState } from '@arzi/core/caseState';
import type { CaseItemLink, CaseMatter } from '@arzi/core/caseTypes';
import { PaperView } from './PaperView';
import { world } from './testHost';

afterEach(cleanup);
const v1 = versionOf('v1');
const v2 = versionOf('v2', { content: factOf('The shop was sealed twice.'), reason: 'corrected', after: ['v1'] });
const inCase = (links: CaseItemLink[], over: Parameters<typeof matterOf>[0] = {}) =>
  ({ ...linkPaper(matterOf(over), 'd1', 'd1'), caseRegister: { version: 1, state: 'in', links } }) as CaseMatter;
const show = (w: ReturnType<typeof world>) => {
  const onOpenRegister = vi.fn();
  const view = () => <PaperView host={w.host()} paper={w.paper()} guard={(action) => { action(); }} onOpenRegister={onOpenRegister} />;
  const { rerender } = render(view());
  return { onOpenRegister, again: () => rerender(view()) };
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const taken = { facts: [paperFact('f1', 'The shop was sealed.')] };

it('puts the new words of a corrected entry into the paper, and keeps the paper as it is on Keep', async () => {
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e1', v1, v2)] })], matter: inCase([linkOf('f1', 'e1', v1)], taken) });
  show(w);
  press('Use the new words');
  await waitFor(() => expect(w.matter.facts.map((one) => one.text)).toEqual(['The shop was sealed twice.']));
  cleanup();
  const k = world({ records: [caseRecordOf({ entries: [entryOf('e1', v1, v2)] })], matter: inCase([linkOf('f1', 'e1', v1)], taken) });
  show(k);
  press("Keep this paper's words");
  await waitFor(() => expect(k.matter).toMatchObject({ caseRegister: { links: [{ decision: { versionId: 'v2', choice: 'keep' } }] } }));
  expect(k.matter.facts[0]!.text).toBe('The shop was sealed.');
});
it('words changed in the paper become a new version of the register, or stay out of it on No', async () => {
  const changed = { facts: [paperFact('f1', 'The shop was sealed at noon.')] };
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e1', v1)] })], matter: inCase([linkOf('f1', 'e1', v1)], changed) });
  const { again } = show(w);
  press('The earlier words were wrong');
  await waitFor(() => expect(entryState(w.rows.get('d1')!.entries[0]!)).toMatchObject({ kind: 'usable',
    version: { content: { text: 'The shop was sealed at noon.' }, reason: 'corrected', standing: 'ours', source: { kind: 'paper', draftId: 'd1' } } }));
  await waitFor(() => expect((w.matter as CaseMatter & { caseRegister: { links: CaseItemLink[] } }).caseRegister.links[0]!.versionId).not.toBe('v1'));
  again();
  expect(screen.queryByText('Also put this in the case register?')).toBeNull();
  cleanup();
  const no = world({ records: [caseRecordOf({ entries: [entryOf('e1', v1)] })], matter: inCase([linkOf('f1', 'e1', v1)], changed) });
  show(no);
  press('No');
  await waitFor(() => expect(no.matter).toMatchObject({ caseRegister: { links: [{ declined: { text: 'The shop was sealed at noon.' } }] } }));
  expect(no.rows.get('d1')!.entries[0]!.versions).toHaveLength(1);
});
it('takes the edited words of a chronology row linked by a legacy order link into the order entry', async () => {
  const ov1 = versionOf('ov1', { content: orderOf('The shop shall stay shut.') });
  const link = { ...linkOf('c1', 'oe', ov1), itemKind: 'order' as const };
  const w = world({ records: [caseRecordOf({ entries: [entryOf('oe', ov1)] })],
    matter: inCase([link], { chronology: [paperDate('c1', 'The stay was ordered.')] }) });
  const { again } = show(w);
  press('The earlier words were wrong');
  await waitFor(() => expect(w.rows.get('d1')!.entries[0]!.versions).toHaveLength(2));
  expect(entryState(w.rows.get('d1')!.entries[0]!)).toMatchObject({ kind: 'usable',
    version: { content: { kind: 'order', text: 'The stay was ordered.', date: '2031-01-09', court: 'Invented Tribunal',
      reference: 'R-1', finality: 'interim', state: 'in_force' }, reason: 'corrected', standing: 'ours' } });
  again();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: 'The earlier words were wrong' })).toBeNull();
});
it('a register that refuses leaves the paper as it is and says so', async () => {
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e1', v1)] })], matter: inCase([linkOf('f1', 'e1', v1)], { facts: [paperFact('f1', 'Other words.')] }) });
  show(w);
  const before = w.matter;
  w.refuse.record = true;
  press('The earlier words were wrong');
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
  expect(w.matter).toBe(before);
});
it('takes ticked entries into the paper as confirmed, hides the names of the case, and stops offering what is taken', async () => {
  const w = world({ records: [caseRecordOf({ people: [personOf('x1', 'Ravi Kapoor')], entries: [entryOf('e1', versionOf('v1', { content: factOf('Ravi Kapoor sealed the shop.') })),
    entryOf('e2', versionOf('v5', { content: dateOf('The notice was served.') })), entryOf('e3', versionOf('v6', { standing: 'disputed', content: factOf('No notice came.') }))] })], matter: inCase([]) });
  const { again } = show(w);
  expect((screen.getAllByRole('checkbox') as HTMLInputElement[]).some((one) => one.checked)).toBe(false);
  const put = () => screen.getByRole('button', { name: 'Put these into this paper' }) as HTMLButtonElement;
  expect(put().disabled).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: /Ravi Kapoor sealed the shop/ }));
  fireEvent.click(put());
  await waitFor(() => expect(w.matter.facts).toMatchObject([{ text: 'Ravi Kapoor sealed the shop.', status: 'confirmed' }]));
  expect(w.matter.parties).toMatchObject([{ name: 'Ravi Kapoor', hidden: true }]);
  again();
  await waitFor(() => expect(screen.queryByRole('checkbox', { name: /Ravi Kapoor sealed the shop/ })).toBeNull());
  expect(screen.getByRole('checkbox', { name: /The notice was served/ })).toBeTruthy();
});
it('reads the register again at the press: a tick on words that have changed since takes nothing and is taken back', async () => {
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e1', v1)] })], matter: inCase([]) });
  const { again } = show(w);
  fireEvent.click(screen.getByRole('checkbox', { name: /The shop was sealed/ }));
  w.rows.set('d1', caseRecordOf({ entries: [entryOf('e1', v1, v2)] }));
  press('Put these into this paper');
  expect(await screen.findByText('This entry has changed. Read the new words and tick it again.')).toBeTruthy();
  expect(w.matter.facts).toEqual([]);
  expect(w.reload).toHaveBeenCalled();
  again();
  expect((screen.getByRole('button', { name: 'Put these into this paper' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('checkbox', { name: /The shop was sealed twice/ }) as HTMLInputElement).checked).toBe(false);
});
it('an order picked as the impugned order replaces the held one, which is shown beside it', async () => {
  const matter = inCase([], { impugnedOrder: { text: 'Held order words.', date: null, authority: 'Invented Office', reference: '' } });
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e1', versionOf('v1', { content: orderOf('New order words.') }))] })], matter });
  show(w);
  expect(screen.getByText(/already has an order.*Held order words\./)).toBeTruthy();
  fireEvent.click(screen.getAllByRole('radio')[0]!);
  press('Put these into this paper');
  await waitFor(() => expect(w.matter.impugnedOrder?.text).toBe('New order words.'));
});
it('an item of the paper that is not in the register yet goes there on its tick', async () => {
  const w = world({ matter: inCase([], taken) });
  show(w);
  fireEvent.click(screen.getByRole('checkbox', { name: 'The shop was sealed.' }));
  await waitFor(() => expect(w.rows.get('d1')!.entries).toHaveLength(1));
  await waitFor(() => expect(w.matter).toMatchObject({ caseRegister: { links: [{ itemId: 'f1', direction: 'given' }] } }));
  expect(w.matter.facts).toHaveLength(1);
});
it('a filed paper shows its flags and nothing to take', () => {
  const w = world({ filed: true, records: [caseRecordOf({ entries: [entryOf('e1', v1, v2), entryOf('e2', versionOf('v7', { content: factOf('Another fact.') }))] })], matter: inCase([linkOf('f1', 'e1', v1)], taken) });
  show(w);
  expect(screen.getByText('Changed in the case register')).toBeTruthy();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Use the new words' })).toBeNull();
});
