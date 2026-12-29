import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, entryOf, factOf, linkOf, matterOf, paperDate, paperFact, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import type { CaseMatter, CaseVersion } from '@arzi/core/caseTypes';
import { GiveView } from './GiveView';
import { world } from './testHost';

afterEach(cleanup);
const inCase = (over: Parameters<typeof matterOf>[0]) => linkPaper(matterOf(over), 'd1', 'd1');
const facts = [paperFact('f1', 'The shop was sealed.'), paperFact('f2', 'No notice was given.')];
const show = (w: ReturnType<typeof world>) => {
  const onClose = vi.fn();
  const guard = vi.fn((action: () => void) => { action(); });
  const view = () => <GiveView host={w.host()} paper={w.paper()} guard={guard} onClose={onClose} />;
  const { rerender } = render(view());
  return { onClose, guard, again: () => rerender(view()) };
};

it('offers the confirmed items that are not in the register, none ticked, and stores the ticked one on both sides', async () => {
  const v = versionOf('v0');
  const matter = { ...inCase({ facts, chronology: [paperDate('c1', 'Hearing.', 'proposed')] }),
    caseRegister: { version: 1, state: 'in', links: [linkOf('f1', 'e0', v)] } } as CaseMatter;
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e0', v)] })], matter });
  const { again } = show(w);
  const boxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
  expect(boxes.map((one) => one.checked)).toEqual([false]);
  fireEvent.click(screen.getByRole('checkbox', { name: 'No notice was given.' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  await waitFor(() => expect(w.rows.get('d1')!.entries).toHaveLength(2));
  await waitFor(() => expect((w.matter as CaseMatter & { caseRegister: { links: unknown[] } }).caseRegister.links).toHaveLength(2));
  expect((w.rows.get('d1')!.entries[1]!.versions[0] as CaseVersion).source).toEqual({ kind: 'paper', draftId: 'd1', title: 'Invented petition' });
  again();
  expect(screen.queryByRole('checkbox')).toBeNull();
});
it('asks about a look-alike that is usable, and links the same item without a second entry', async () => {
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e0', versionOf('v0'))] })], matter: inCase({ facts: [facts[0]!] }) });
  show(w);
  fireEvent.click(screen.getByRole('checkbox', { name: 'The shop was sealed.' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Same item' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  await waitFor(() => expect(w.matter).toMatchObject({ caseRegister: { links: [{ entryId: 'e0' }] } }));
  expect(w.rows.get('d1')!.entries).toHaveLength(1);
});
it('a refusal of the rules or of the store writes neither side and says so', async () => {
  const split = entryOf('e0', versionOf('v1'), versionOf('v2', { content: factOf('The shop was sealed.'), standing: 'disputed', reason: 'later', after: ['v1'] }),
    versionOf('v3', { reason: 'later', after: ['v1'] }));
  const w = world({ records: [caseRecordOf({ entries: [split] })], matter: inCase({ facts: [facts[0]!] }) });
  const before = { record: w.rows.get('d1'), matter: w.matter };
  show(w);
  fireEvent.click(screen.getByRole('checkbox', { name: 'The shop was sealed.' }));
  fireEvent.click(screen.getAllByRole('radio', { name: /Same item/ })[0]!);
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
  expect(w.rows.get('d1')).toEqual(before.record);
  expect(w.matter).toBe(before.matter);
});
it('Cancel goes through the unsaved-words guard, and the view draws nothing for a deleted or missing case', () => {
  const { guard, onClose } = show(world({ matter: inCase({ facts }) }));
  guard.mockImplementation(() => undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(guard).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
  cleanup();
  show(world({ records: [caseRecordOf({ deleted: true })], matter: inCase({ facts }) }));
  expect(screen.queryByRole('checkbox')).toBeNull();
});
it('answers not saved when the register stored the items but the paper refused the change', async () => {
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e0', versionOf('v0'))] })], matter: inCase({ facts: [facts[0]!] }) });
  const before = w.matter;
  const guard = vi.fn((action: () => void) => { action(); });
  render(<GiveView host={w.host()} paper={{ ...w.paper(), edit: () => false }} guard={guard} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'The shop was sealed.' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Same item' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
  expect(w.rows.get('d1')!.entries).toHaveLength(1);
  expect(w.matter).toBe(before);
});
it('says a paper has no confirmed facts or dates to give, and offers only the way back', () => {
  const { guard, onClose } = show(world({ matter: inCase({}) }));
  expect(screen.getByText('This paper has no confirmed facts or dates to give.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Add to case register' })).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(guard).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});
it('answers not saved when the paper could not store its links', async () => {
  const w = world({ records: [caseRecordOf({ entries: [entryOf('e0', versionOf('v0'))] })], matter: inCase({ facts: [facts[0]!] }) });
  w.refuse.paper = true;
  const guard = vi.fn((action: () => void) => { action(); });
  render(<GiveView host={w.host()} paper={w.paper()} guard={guard} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'The shop was sealed.' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Same item' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
});
