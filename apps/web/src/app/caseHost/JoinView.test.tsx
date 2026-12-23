import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, linkOf, matterOf, paperOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper, takeOutPaper } from '@arzi/core/caseMembership';
import type { CaseMatter } from '@arzi/core/caseTypes';
import { JoinView } from './JoinView';
import { world } from './testHost';

afterEach(cleanup);
const other = caseRecordOf({ id: 'k1', name: { value: 'Invented case', at: '2031-03-01T10:00:00.000Z', device: 'dev-a' } });
const show = (w: ReturnType<typeof world>) => {
  const onJoined = vi.fn();
  const onClose = vi.fn();
  const guard = vi.fn((action: () => void) => { action(); });
  render(<JoinView host={w.host()} paper={w.paper()} guard={guard} onJoined={onJoined} onClose={onClose} />);
  return { onJoined, onClose, guard };
};
const start = (name: string) => {
  fireEvent.change(screen.getByLabelText('Name of the case'), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: 'Start a new case' }));
};

it('starts a case: the record first, then the paper, with no caseLink on the first paper', async () => {
  const w = world({ records: [], caseId: null });
  const { onJoined } = show(w);
  start('Sealed shop');
  await waitFor(() => expect(onJoined).toHaveBeenCalledTimes(1));
  expect(w.rows.get('d1')?.name.value).toBe('Sealed shop');
  expect(w.matter).toMatchObject({ caseRegister: { state: 'in' } });
  expect(w.matter).not.toHaveProperty('caseLink');
  expect(w.reload).toHaveBeenCalled();
});
it('joins a case that is picked and names both sides first', async () => {
  const w = world({ records: [other], caseId: null, drafts: [paperOf('d1'), paperOf('d7', linkPaper(matterOf(), 'd7', 'k1'))] });
  const { onJoined } = show(w);
  fireEvent.click(await screen.findByRole('radio', { name: 'Invented case' }));
  fireEvent.click(screen.getByRole('button', { name: /Invented petition.*Invented case.*1/ }));
  await waitFor(() => expect(onJoined).toHaveBeenCalledTimes(1));
  expect(w.matter).toMatchObject({ caseLink: { root: 'k1' }, caseRegister: { state: 'in' } });
});
it('says so and changes nothing when the case store refuses', async () => {
  const w = world({ records: [], caseId: null });
  const before = w.matter;
  const { onJoined } = show(w);
  w.refuse.record = true;
  start('Sealed shop');
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
  expect(w.matter).toBe(before);
  expect(onJoined).not.toHaveBeenCalled();
});
it('answers not saved when the paper itself was not stored', async () => {
  const w = world({ records: [], caseId: null });
  w.refuse.paper = true;
  const { onJoined } = show(w);
  start('Sealed shop');
  expect((await screen.findByRole('alert')).textContent).toMatch(/could not be saved/i);
  expect(onJoined).not.toHaveBeenCalled();
});
it('for a paper whose case record is missing here: draws no form and creates nothing under the case id', () => {
  const matter = matterOf({ caseLink: { root: 'd5', sourceDraftId: 'd5' } });
  const w = world({ records: [other], caseId: 'd5', matter, drafts: [paperOf('d1', matter)] });
  render(<JoinView host={w.host()} paper={w.paper()} guard={(action: () => void) => { action(); }}
    onJoined={() => {}} onClose={() => {}} />);
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Start a new case' })).toBeNull();
  expect(w.rows.has('d5')).toBe(false);
  expect(w.rows.size).toBe(1);
});
it('a paper of a deleted case, or one taken out, joins another case without the old item links', async () => {
  const held = linkPaper(matterOf(), 'd1', 'd9');
  const linked = { ...held, caseRegister: { version: 1, state: 'in', links: [linkOf('f1', 'e1', versionOf('v1'))] } } as CaseMatter;
  for (const i of [{ caseId: 'd9', matter: linked }, { caseId: null, matter: takeOutPaper(linked) }]) {
    const w = world({ records: [other, caseRecordOf({ id: 'd9', deleted: true })], ...i });
    const { onJoined } = show(w);
    fireEvent.click(await screen.findByRole('radio', { name: 'Invented case' }));
    fireEvent.click(screen.getByRole('button', { name: /Join/ }));
    await waitFor(() => expect(onJoined).toHaveBeenCalled());
    expect(w.matter).toMatchObject({ caseLink: { root: 'k1' }, caseRegister: { state: 'in', links: [] } });
    cleanup();
  }
});
it('a taken-out paper that joins the case it was taken out of keeps its item links', async () => {
  const held = linkPaper(matterOf(), 'd1', 'k1');
  const linked = takeOutPaper({ ...held, caseRegister: { version: 1, state: 'in', links: [linkOf('f1', 'e1', versionOf('v1'))] } } as CaseMatter);
  const w = world({ records: [other], caseId: null, matter: linked });
  const { onJoined } = show(w);
  fireEvent.click(await screen.findByRole('radio', { name: 'Invented case' }));
  fireEvent.click(screen.getByRole('button', { name: /Join/ }));
  await waitFor(() => expect(onJoined).toHaveBeenCalled());
  expect(w.matter).toMatchObject({ caseRegister: { state: 'in', links: [{ entryId: 'e1' }] } });
});
it('Cancel goes through the unsaved-words guard', () => {
  const { guard, onClose } = show(world({ records: [], caseId: null }));
  guard.mockImplementation(() => undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(guard).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
});
