// The open paper taken out of its case keeps that state on its own panel: the row "No longer in this case" and the
// "Put back into this case" button, not the Add-to-a-case form. Put back restores the link as it was. Invented names only.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, matterOf, paperOf } from '@arzi/core/caseFixtures';
import { linkPaper, takeOutPaper } from '@arzi/core/caseMembership';
import { translate } from '@arzi/core/i18n';
import { CaseMenuButton, CasePanel } from './CasePanel';
import type { CaseHost } from './contract';
import { world } from './testHost';

afterEach(cleanup);
const guard = (action: () => void) => { action(); };
const en = (key: string): string => translate('en', key);

/** The world of a paper taken out of its case: its case id is null, as the host gives it, and the link stays. */
const takenWorld = (matter: ReturnType<typeof takeOutPaper>, root: string) => {
  const w = world({ records: [caseRecordOf({ id: root })], caseId: null, matter: matter as never,
    drafts: [paperOf('d1', matter)] });
  const host = { ...w.host(), takenOutCaseId: root } as CaseHost;
  return { w, host };
};

const renderPanel = (host: CaseHost, w: ReturnType<typeof world>) => render(
  <CasePanel host={host} paper={w.paper()} open guard={guard} onOpen={() => {}} onClose={() => {}} />,
);

it('says the paper is no longer in this case and offers Put back, with no start form', async () => {
  const { w, host } = takenWorld(takeOutPaper(linkPaper(matterOf(), 'd1', 'd1')), 'd1');
  renderPanel(host, w);
  expect(screen.getByText(en('case_register.paper.taken_out'))).toBeTruthy();
  expect(screen.getByRole('button', { name: en('case_register.take_out_undo') })).toBeTruthy();
  expect(screen.queryByLabelText('Name of the case')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Start a new case' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: en('case_register.take_out_undo') }));
  await waitFor(() => expect(w.reload).toHaveBeenCalled());
  expect((w.matter as unknown as Record<string, unknown>).caseRegister).toMatchObject({ version: 1, state: 'in' });
});

it('puts a joined paper back with its case link and its entries as they were', async () => {
  const links = [{ itemKind: 'fact', itemId: 'f1', entryId: 'e1', versionId: 'v1', direction: 'taken',
    words: { kind: 'fact', text: 'The shop was sealed.' }, at: '2031-03-02T10:00:00Z', decision: null, declined: null }];
  const before = takeOutPaper({ ...linkPaper(matterOf(), 'd1', 'd9'), caseRegister: {
    version: 1, state: 'taken_out', links } } as never);
  const { w, host } = takenWorld(before, 'd9');
  renderPanel(host, w);
  fireEvent.click(screen.getByRole('button', { name: en('case_register.take_out_undo') }));
  await waitFor(() => expect(w.reload).toHaveBeenCalled());
  expect(w.matter).toMatchObject({
    caseLink: { root: 'd9', sourceDraftId: 'd9' },
    caseRegister: { version: 1, state: 'in', links },
  });
});

it('the menu button says Case register for a paper taken out of its case', () => {
  const { w, host } = takenWorld(takeOutPaper(linkPaper(matterOf(), 'd1', 'd9')), 'd9');
  render(<CaseMenuButton host={host} onOpen={vi.fn()} />);
  expect(screen.getByRole('button', { name: en('case_register.open') })).toBeTruthy();
  expect(screen.queryByRole('button', { name: en('case_register.add_to_case') })).toBeNull();
  expect(w.matter).toBeTruthy();
});

it('says the case was deleted and offers no Put back when the taken-out case is deleted', async () => {
  const matter = takeOutPaper(linkPaper(matterOf(), 'd1', 'd1'));
  const w = world({ records: [caseRecordOf({ deleted: true })], caseId: 'd1', matter,
    drafts: [paperOf('d1', matter)] });
  const host = { ...w.host(), caseId: null, takenOutCaseId: 'd1' } as CaseHost;
  renderPanel(host, w);
  expect(await screen.findByText(en('case_register.deleted'))).toBeTruthy();
  expect(screen.queryByRole('button', { name: en('case_register.take_out_undo') })).toBeNull();
  expect(await screen.findByRole('button', { name: 'Start a new case' })).toBeTruthy();
});

it('says the case was deleted and offers no Put back for a joined paper whose taken-out case is deleted', async () => {
  const matter = takeOutPaper(linkPaper(matterOf(), 'd1', 'd9'));
  const w = world({ records: [caseRecordOf({ id: 'd9', deleted: true })], caseId: 'd9', matter,
    drafts: [paperOf('d1', matter)] });
  const host = { ...w.host(), caseId: null, takenOutCaseId: 'd9' } as CaseHost;
  renderPanel(host, w);
  expect(await screen.findByText(en('case_register.deleted'))).toBeTruthy();
  expect(screen.queryByRole('button', { name: en('case_register.take_out_undo') })).toBeNull();
  expect(await screen.findByRole('button', { name: 'Start a new case' })).toBeTruthy();
});

it('clears the failed put-back notice when another paper is shown', async () => {
  const records = [caseRecordOf({ id: 'd1' }), caseRecordOf({ id: 'd2' })];
  const w = world({ records, caseId: null, drafts: [paperOf('d1', takeOutPaper(linkPaper(matterOf(), 'd1', 'd1')))] });
  w.refuse.paper = true;
  const host = { ...w.host(), takenOutCaseId: 'd1' } as CaseHost;
  const first = { ...w.paper(), draftId: 'd1' };
  const second = { ...w.paper(), draftId: 'd2' };
  const { rerender } = render(
    <CasePanel host={host} paper={first} open guard={guard} onOpen={() => {}} onClose={() => {}} />,
  );
  fireEvent.click(screen.getByRole('button', { name: en('case_register.take_out_undo') }));
  expect(await screen.findByText(en('case_register.error.not_saved'))).toBeTruthy();
  rerender(<CasePanel host={{ ...host, takenOutCaseId: 'd2' } as CaseHost} paper={second} open guard={guard}
    onOpen={() => {}} onClose={() => {}} />);
  expect(screen.queryByText(en('case_register.error.not_saved'))).toBeNull();
});
