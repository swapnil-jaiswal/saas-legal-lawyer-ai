// C7: the case page keeps typed words through a refused save and a re-render, reports them to the guard, hands each
// press to the store once, and says so when a change is refused.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { PaperRow } from '@arzi/core/casePapers';
import type { CaseItemLink, CasePaperState, CaseRecord } from '@arzi/core/caseTypes';
import type { DraftRecord } from '@arzi/core/types';
import type { CaseRegisterState } from '../../contractCaseRegister';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits } from '../../app/unsavedEdits';
import { CasePage } from './CasePage';
import { t } from './testWords';

const mocks = vi.hoisted(() => ({
  paperRows: vi.fn(),
  setPurpose: vi.fn(),
  setFiledMark: vi.fn(),
}));
// The pure functions of casePapers belong to another piece; this file uses them by their contract only.
vi.mock('@arzi/core/casePapers', () => ({
  paperRows: mocks.paperRows,
  setPurpose: mocks.setPurpose,
  setFiledMark: mocks.setFiledMark,
}));

const hindi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
const openWord = translate('en', 'authorities.open');

const ROW: PaperRow = { draftId: 'd1', title: 'Invented petition', docType: null, state: 'being_drafted', purpose: '',
  relief: 'Open the shop.', filed: 'not_set', copies: [], holdsCorrected: false };
const TAKEN_ROW: PaperRow = { ...ROW, state: 'taken_out' };
const LINK: CaseItemLink = { itemKind: 'fact', itemId: 'f1', entryId: 'e1', versionId: 'v1', words: { kind: 'fact', text: 'Invented words.', asOn: null },
  direction: 'taken', at: '2031-02-01T00:00:00.000Z', decision: null, declined: null };
const PAPER: DraftRecord = { schemaVersion: 1, meta: { id: 'd1' } as DraftRecord['meta'], body: {} };
const LINKED_PAPER: DraftRecord = { schemaVersion: 1, meta: { id: 'd1' } as DraftRecord['meta'],
  body: { caseRegister: { version: 1, state: 'in', links: [LINK] } satisfies CasePaperState } };
const CASE = { schemaVersion: 1, id: 'c1', name: { value: 'Invented case', at: '2031-01-01T00:00:00.000Z', device: 'dev-a' },
  people: [], entries: [], papers: [], deleted: false } as unknown as CaseRecord;
// The case once the paper's row is in it, as the store holds it after a take out.
const HELD_CASE = { ...CASE, papers: [{ draftId: 'd1', title: { value: 'Invented petition', at: '2031-02-01T00:00:00.000Z', device: 'dev-a' },
  purpose: null, filed: [] }] } as unknown as CaseRecord;
const NEXT = { marker: 'next' } as unknown as CaseRecord;
const STAMP = { at: '2031-03-01T10:00:00.000Z', device: 'dev-a', newId: expect.any(Function) };

const change = vi.fn<(next: (record: CaseRecord) => CaseRecord) => Promise<boolean>>();
const onWritePaperState = vi.fn<(draftId: string, next: CasePaperState) => Promise<boolean>>();
const onOpenPaper = vi.fn<(draftId: string) => void>();

const stateOf = (papers: DraftRecord[], over: Partial<CaseRegisterState> = {}): CaseRegisterState =>
  ({ record: CASE, papers, lastSyncedAt: '2031-02-28T09:00:00.000Z', busy: false, error: null, change, ...over });
const props = (state: CaseRegisterState, lang: T = t) => ({ t: lang, today: '2031-03-01', state, now: () => '2031-03-01T10:00:00.000Z',
  deviceId: 'dev-a', newId: () => 'id-1', onOpenPaper, onWritePaperState });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.paperRows.mockReturnValue([ROW]);
  mocks.setPurpose.mockReturnValue(NEXT);
  mocks.setFiledMark.mockReturnValue(NEXT);
  change.mockResolvedValue(true);
  onWritePaperState.mockResolvedValue(true);
});

it('shows the case name, the sync time and the papers of the case', () => {
  render(<CasePage {...props(stateOf([PAPER]))} />);
  expect(screen.getByRole('heading', { name: 'Invented case' })).toBeVisible();
  expect(screen.getByText('Register last synced 28 February 2031')).toBeVisible();
  expect(screen.getByText('Open the shop.')).toBeVisible();
  expect(mocks.paperRows).toHaveBeenCalledWith(CASE, [PAPER]);
});

it('draws no papers and calls no paper function while the case is not on this device', () => {
  render(<CasePage {...props(stateOf([PAPER], { record: null, lastSyncedAt: null }))} />);
  expect(screen.queryByText('Open the shop.')).toBeNull();
  expect(mocks.paperRows).not.toHaveBeenCalled();
});

it('stores a typed purpose through the hook, stamped by the caller, and clears the box once it is shown stored', () => {
  change.mockImplementation(async (next) => { expect(next(CASE)).toBe(NEXT); return true; });
  const { rerender } = render(<CasePage {...props(stateOf([PAPER]))} />);
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Typed line' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(change).toHaveBeenCalledTimes(1);
  expect(mocks.setPurpose).toHaveBeenCalledWith(CASE, 'd1', 'Invented petition', 'Typed line', expect.objectContaining(STAMP));
  mocks.paperRows.mockReturnValue([{ ...ROW, purpose: 'Typed line' }]);
  rerender(<CasePage {...props(stateOf([PAPER]))} />);
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('Typed line');
});

it('says so when the store refuses a purpose, and keeps the typed words and the screen', async () => {
  change.mockResolvedValue(false);
  render(<CasePage {...props(stateOf([PAPER]))} />);
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Keep me' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('The register could not be saved. Try again.')).toBeVisible();
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('Keep me');
  expect(screen.getByText('Open the shop.')).toBeVisible();
});

it('says so in Hindi when a refused take out leaves the paper where it was', async () => {
  onWritePaperState.mockResolvedValue(false);
  render(<CasePage {...props(stateOf([LINKED_PAPER]), hindi)} />);
  fireEvent.click(screen.getByRole('button', { name: 'इस मुकदमे से निकालें' }));
  expect(await screen.findByText('रजिस्टर सहेजा नहीं जा सका। फिर कोशिश करें।')).toBeVisible();
  expect(screen.getByText('Open the shop.')).toBeVisible();
  expect(onWritePaperState).toHaveBeenCalledTimes(1);
});

it('takes a paper out with its item links kept, and puts it back with the same links', async () => {
  const { rerender } = render(<CasePage {...props(stateOf([LINKED_PAPER]))} />);
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  await waitFor(() => expect(onWritePaperState).toHaveBeenCalledTimes(1));
  expect(onWritePaperState).toHaveBeenCalledWith('d1', { version: 1, state: 'taken_out', links: [LINK] });
  mocks.paperRows.mockReturnValue([TAKEN_ROW]);
  rerender(<CasePage {...props(stateOf([{ ...LINKED_PAPER, body: { caseRegister: { version: 1, state: 'taken_out', links: [LINK] } } }], { record: HELD_CASE }))} />);
  fireEvent.click(screen.getByRole('button', { name: 'Put back into this case' }));
  expect(onWritePaperState).toHaveBeenCalledTimes(2);
  expect(onWritePaperState).toHaveBeenLastCalledWith('d1', { version: 1, state: 'in', links: [LINK] });
});

it('starts a paper that has no register state from an empty one', async () => {
  render(<CasePage {...props(stateOf([PAPER]))} />);
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  await waitFor(() => expect(onWritePaperState).toHaveBeenCalledTimes(1));
  expect(onWritePaperState).toHaveBeenCalledWith('d1', { version: 1, state: 'taken_out', links: [] });
});

it('hands one press of take out to the store, not two', async () => {
  render(<CasePage {...props(stateOf([LINKED_PAPER]))} />);
  const take = screen.getByRole('button', { name: 'Take out of this case' });
  fireEvent.click(take);
  fireEvent.click(take);
  await waitFor(() => expect(onWritePaperState).toHaveBeenCalledTimes(1));
  expect(change).toHaveBeenCalledTimes(1);
});

it('marks a paper filed through the store and opens a paper by its draft id', () => {
  change.mockImplementation(async (next) => { next(CASE); return true; });
  render(<CasePage {...props(stateOf([PAPER]))} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Filed as it stands in Arzi' }));
  expect(mocks.setFiledMark).toHaveBeenCalledWith(CASE, 'd1', 'Invented petition', 'as_it_stands', expect.objectContaining(STAMP));
  fireEvent.click(screen.getByRole('button', { name: openWord }));
  expect(onOpenPaper).toHaveBeenCalledWith('d1');
});

it('keeps typed words through a re-render with new props', () => {
  const { rerender } = render(<CasePage {...props(stateOf([PAPER]))} />);
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Still typing' } });
  rerender(<CasePage {...props(stateOf([PAPER], { lastSyncedAt: '2031-03-01T09:00:00.000Z' }))} />);
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('Still typing');
});

it('reports typed words to the guard and clears the report once the row shows them stored', () => {
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const { rerender } = render(
    <UnsavedEditsContext.Provider value={edits}>
      <CasePage {...props(stateOf([PAPER]))} />
    </UnsavedEditsContext.Provider>,
  );
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Guarded' } });
  expect(report).toHaveBeenLastCalledWith('purpose:d1', expect.objectContaining({ save: expect.any(Function) }));
  mocks.paperRows.mockReturnValue([{ ...ROW, purpose: 'Guarded' }]);
  rerender(
    <UnsavedEditsContext.Provider value={edits}>
      <CasePage {...props(stateOf([PAPER]))} />
    </UnsavedEditsContext.Provider>,
  );
  expect(report).toHaveBeenLastCalledWith('purpose:d1', null);
});
