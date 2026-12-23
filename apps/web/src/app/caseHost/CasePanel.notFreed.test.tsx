// A case deleted while papers still name it: the panel stays open with the number of those papers, until the panel
// closes, a case is joined, or another paper is open.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { caseRecordOf, entryOf, matterOf, paperOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import type { CaseHost, HostPaper } from './contract';
import { CasePanel } from './CasePanel';
import { world } from './testHost';

afterEach(cleanup);
const guard = (action: () => void) => { action(); };
const notice = (count: number) => translate('en', 'case_register.not_freed', { count });
const e1 = entryOf('e1', versionOf('v1'));
// d1 is the open paper and d2 another paper of the deleted case; d7 is a paper of the other case, k1.
const make = () => world({
  records: [caseRecordOf({ entries: [e1] }), caseRecordOf({ id: 'k1', name: { value: 'Invented case', at: '2031-03-01T10:00:00.000Z', device: 'dev-a' } })],
  drafts: [paperOf('d1', linkPaper(matterOf(), 'd1', 'd1')), paperOf('d2', linkPaper(matterOf(), 'd2', 'd1')),
    paperOf('d7', linkPaper(matterOf(), 'd7', 'k1'))],
  matter: linkPaper(matterOf(), 'd1', 'd1'),
});
type World = ReturnType<typeof make>;
const panel = (host: CaseHost, paper: HostPaper, open: boolean, onClose: () => void) =>
  <CasePanel host={host} paper={paper} open={open} guard={guard} onOpen={() => {}} onClose={onClose} />;
// Deletes the case, then draws the panel again with what is stored now, as the app does after its reload.
const deleteCase = async (w: World, rerender: (ui: ReturnType<typeof panel>) => void, paper: HostPaper,
  onClose: () => void, hostOf: () => CaseHost = () => w.host()) => {
  fireEvent.click(screen.getByRole('button', { name: 'Delete this case' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete this case' }).at(-1)!);
  await waitFor(() => expect(w.rows.get('d1')!.deleted).toBe(true));
  rerender(panel(hostOf(), paper, true, onClose));
};

it('keeps the panel open and shows how many papers still name the case while the delete is done', async () => {
  const w = make();
  w.refuse.draft = true;
  const onClose = vi.fn();
  const { rerender } = render(panel(w.host(), w.paper(), true, onClose));
  await deleteCase(w, rerender, w.paper(), onClose);
  expect((await screen.findByRole('alert')).textContent).toBe(notice(1));
  expect(onClose).not.toHaveBeenCalled();
});
it('closes the panel as now when every paper is freed, with no notice', async () => {
  const w = make();
  const onClose = vi.fn();
  render(panel(w.host(), w.paper(), true, onClose));
  fireEvent.click(screen.getByRole('button', { name: 'Delete this case' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete this case' }).at(-1)!);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('alert')).toBeNull();
});
it('counts the open paper once when its flush is refused after its edit was stored', async () => {
  const w = make();
  w.refuse.paper = true;
  const onClose = vi.fn();
  const { rerender } = render(panel(w.host(), w.paper(), true, onClose));
  await deleteCase(w, rerender, w.paper(), onClose);
  expect((await screen.findByRole('alert')).textContent).toBe(notice(1));
});
it('counts the open paper once when its edit is refused, even if its flush is refused too', async () => {
  const w = make();
  const paper = { ...w.paper(), edit: () => false, flush: async () => false };
  const onClose = vi.fn();
  const { rerender } = render(panel(w.host(), paper, true, onClose));
  await deleteCase(w, rerender, paper, onClose);
  expect((await screen.findByRole('alert')).textContent).toBe(notice(1));
});
it('counts one for the drafts that can not be read and the open paper too when its edit is refused', async () => {
  const w = make();
  const unreadable = (): CaseHost => ({ ...w.host(), readDrafts: async () => { throw new Error('closed'); } });
  const onClose = vi.fn();
  const { rerender } = render(panel(unreadable(), w.paper(), true, onClose));
  await deleteCase(w, rerender, w.paper(), onClose, unreadable);
  expect((await screen.findByRole('alert')).textContent).toBe(notice(1));
  cleanup();
  const again = make();
  const refused = { ...again.paper(), edit: () => false };
  const unreadableAgain = (): CaseHost => ({ ...again.host(), readDrafts: async () => { throw new Error('closed'); } });
  const { rerender: rerenderAgain } = render(panel(unreadableAgain(), refused, true, onClose));
  await deleteCase(again, rerenderAgain, refused, onClose, unreadableAgain);
  expect((await screen.findByRole('alert')).textContent).toBe(notice(2));
});
it('takes the notice away when the panel is closed and opened again', async () => {
  const w = make();
  w.refuse.draft = true;
  const onClose = vi.fn();
  const { rerender } = render(panel(w.host(), w.paper(), true, onClose));
  await deleteCase(w, rerender, w.paper(), onClose);
  await screen.findByRole('alert');
  rerender(panel(w.host(), w.paper(), false, onClose));
  rerender(panel(w.host(), w.paper(), true, onClose));
  expect(screen.queryByRole('alert')).toBeNull();
});
it('takes the notice away when another paper is open', async () => {
  const w = make();
  w.refuse.draft = true;
  const onClose = vi.fn();
  const { rerender } = render(panel(w.host(), w.paper(), true, onClose));
  await deleteCase(w, rerender, w.paper(), onClose);
  await screen.findByRole('alert');
  rerender(panel(w.host(), { ...w.paper(), draftId: 'd9' }, true, onClose));
  expect(screen.queryByRole('alert')).toBeNull();
});
it('takes the notice away when a case is joined', async () => {
  const w = make();
  w.refuse.draft = true;
  const onClose = vi.fn();
  const { rerender } = render(panel(w.host(), w.paper(), true, onClose));
  await deleteCase(w, rerender, w.paper(), onClose);
  await screen.findByRole('alert');
  fireEvent.click(await screen.findByRole('radio', { name: 'Invented case' }));
  fireEvent.click(screen.getByRole('button', { name: /Invented petition.*Invented case/ }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(w.matter).toMatchObject({ caseLink: { root: 'k1' } });
});
