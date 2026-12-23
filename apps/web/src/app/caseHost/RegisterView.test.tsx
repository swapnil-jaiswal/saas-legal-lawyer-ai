import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, entryOf, factOf, matterOf, paperOf, personOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { entryState } from '@arzi/core/caseState';
import { RegisterView } from './RegisterView';
import { world } from './testHost';

afterEach(cleanup);
const inCase = (id: string) => paperOf(id, linkPaper(matterOf(), id, 'd1'));
const e1 = entryOf('e1', versionOf('v1'));
const split = entryOf('e2', versionOf('w1', { content: factOf('Old words.') }), versionOf('w2', { content: factOf('First words.'), reason: 'later', after: ['w1'] }),
  versionOf('w3', { content: factOf('Second words.'), reason: 'later', after: ['w1'], device: 'dev-b' }));
const show = (w: ReturnType<typeof world>) => {
  const onDeleted = vi.fn();
  const guard = vi.fn((action: () => void) => { action(); });
  const view = () => <RegisterView host={w.host()} paper={w.paper()} guard={guard} onDeleted={onDeleted} />;
  const { rerender } = render(view());
  return { onDeleted, guard, again: () => rerender(view()) };
};
const make = (over: Parameters<typeof caseRecordOf>[0] = {}) => world({ records: [caseRecordOf({ entries: [e1], ...over })],
  drafts: [inCase('d1'), inCase('d2')], matter: linkPaper(matterOf(), 'd1', 'd1') });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
// The papers above have a Save of their own for their purpose line.
const save = () => fireEvent.click(within(screen.getByLabelText('Words').closest('form')!).getByRole('button', { name: 'Save' }));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('shows the papers and the entries of the case', () => {
  show(make());
  expect(screen.getByText('Invented case 2031')).toBeTruthy();
  expect(screen.getByText('The shop was sealed.')).toBeTruthy();
  expect(screen.getAllByText(/Invented paper d2/).length).toBeGreaterThan(0);
});
it('a typed entry is stored with the names ticked, and a refusal of the rules shows its reason and keeps the words', async () => {
  const w = make({ people: [personOf('x', 'Meena Verma')] });
  const { again } = show(w);
  press('New entry');
  type('Words', 'The lease ended.');
  save();
  expect(await screen.findByText('Choose a standing.')).toBeTruthy();
  expect((screen.getByLabelText('Words') as HTMLTextAreaElement).value).toBe('The lease ended.');
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'ours' } });
  type('Source document', 'Lease deed');
  save();
  await waitFor(() => expect(w.rows.get('d1')!.entries).toHaveLength(2));
  await waitFor(() => expect(screen.queryByLabelText('Words')).toBeNull());
  again();
  expect(screen.getByText('The lease ended.')).toBeTruthy();
});
it('Change this entry opens on the present words and adds a version with its reason', async () => {
  const w = make();
  show(w);
  press('Change this entry');
  expect((screen.getByLabelText('Words') as HTMLTextAreaElement).value).toBe('The shop was sealed.');
  type('Words', 'The shop was sealed twice.');
  if ((screen.getByLabelText('Source document') as HTMLInputElement).value === '') type('Source document', 'Notice');
  fireEvent.change(screen.getByLabelText('Reason for the change'), { target: { value: 'corrected' } });
  save();
  await waitFor(() => expect(w.rows.get('d1')!.entries[0]!.versions).toHaveLength(2));
  expect(entryState(w.rows.get('d1')!.entries[0]!)).toMatchObject({ kind: 'usable', version: { reason: 'corrected', after: ['v1'] } });
});
it('takes an entry off the list, and says so when it was not stored', async () => {
  const w = make();
  show(w);
  w.refuse.record = true;
  press('Take off the list');
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
  cleanup();
  const ok = make();
  show(ok);
  press('Take off the list');
  await waitFor(() => expect(entryState(ok.rows.get('d1')!.entries[0]!).kind).toBe('withdrawn'));
});
it('settles a conflict by picking one side, and by typing other words', async () => {
  const w = make({ entries: [split] });
  show(w);
  press('Settle it first');
  const side = screen.getByText('Second words.').closest('li')!;
  fireEvent.click(within(side).getByRole('button', { name: 'Use these words' }));
  await waitFor(() => expect(entryState(w.rows.get('d1')!.entries[0]!)).toMatchObject({ kind: 'usable', version: { content: { text: 'Second words.' } } }));
  cleanup();
  const typed = make({ entries: [split] });
  show(typed);
  press('Settle it first');
  press('Type other words');
  type('Words', 'Third words.');
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'ours' } });
  type('Source document', 'Notice');
  fireEvent.change(screen.getByLabelText('Reason for the change'), { target: { value: 'corrected' } });
  save();
  await waitFor(() => expect(entryState(typed.rows.get('d1')!.entries[0]!)).toMatchObject({ kind: 'usable', version: { content: { text: 'Third words.' } } }));
});
it('Cancel of the form goes through the guard, and typed words outlive a new record from a sync', () => {
  const w = make();
  const { guard, again } = show(w);
  press('New entry');
  type('Words', 'Half typed');
  w.rows.set('d1', { ...w.rows.get('d1')!, entries: [e1, split] });
  again();
  expect((screen.getByLabelText('Words') as HTMLTextAreaElement).value).toBe('Half typed');
  guard.mockImplementation(() => undefined);
  press('Cancel');
  expect(guard).toHaveBeenCalled();
  expect(screen.getByLabelText('Words')).toBeTruthy();
});
it('takes another paper out through the store and the open paper out through its editor', async () => {
  const w = make();
  show(w);
  const outs = screen.getAllByRole('button', { name: /Take out of this case/ });
  expect(outs).toHaveLength(2);
  fireEvent.click(outs[1]!);
  await waitFor(() => expect(w.drafts.get('d2')!.body).toMatchObject({ caseRegister: { state: 'taken_out' } }));
  expect(w.reload).toHaveBeenCalled();
  fireEvent.click(outs[0]!);
  await waitFor(() => expect(w.matter).toMatchObject({ caseRegister: { state: 'taken_out' } }));
  expect(w.drafts.get('d1')!.body).toMatchObject({ caseRegister: { state: 'in' } });
});
it('deletes the case after one question: the record is emptied and the papers are free to join another case', async () => {
  const w = make();
  const { onDeleted } = show(w);
  press('Delete this case');
  expect(w.rows.get('d1')!.deleted).toBe(false);
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete this case' }).at(-1)!);
  await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
  expect(w.rows.get('d1')).toMatchObject({ deleted: true, entries: [], people: [], papers: [] });
  expect(w.matter).not.toHaveProperty('caseRegister');
  expect(w.drafts.get('d2')!.body).not.toHaveProperty('caseLink');
});
it('a refused delete leaves the papers in the case', async () => {
  const w = make();
  const { onDeleted } = show(w);
  w.refuse.record = true;
  press('Delete this case');
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete this case' }).at(-1)!);
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
  expect(w.matter).toHaveProperty('caseRegister');
  expect(onDeleted).not.toHaveBeenCalled();
});
it('a deleted case shows that it was deleted and offers no writing', () => {
  show(world({ records: [caseRecordOf({ deleted: true })], matter: linkPaper(matterOf(), 'd1', 'd1') }));
  expect(screen.queryByRole('button', { name: 'New entry' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Delete this case' })).toBeNull();
});
