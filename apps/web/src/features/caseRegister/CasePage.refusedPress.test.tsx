// C7: the case page with the real paper list. A refused take out or save leaves the button working again, the
// not-saved line shows and a press that is still waiting for its answer does nothing when pressed again.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { PaperRow } from '@arzi/core/casePapers';
import type { CaseItemLink, CasePaperState, CaseRecord } from '@arzi/core/caseTypes';
import type { DraftRecord } from '@arzi/core/types';
import type { CaseRegisterState } from '../../contractCaseRegister';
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

const NOT_SAVED = 'The register could not be saved. Try again.';
// Longer than the short gap the paper list keeps between two presses of one button.
const PAST_GAP = 450;
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const ROW: PaperRow = { draftId: 'd1', title: 'Invented petition', docType: null, state: 'being_drafted', purpose: '',
  relief: 'Open the shop.', filed: 'not_set', copies: [], holdsCorrected: false };
const LINK: CaseItemLink = { itemKind: 'fact', itemId: 'f1', entryId: 'e1', versionId: 'v1', words: { kind: 'fact', text: 'Invented words.', asOn: null },
  direction: 'taken', at: '2031-02-01T00:00:00.000Z', decision: null, declined: null };
const PAPER: DraftRecord = { schemaVersion: 1, meta: { id: 'd1' } as DraftRecord['meta'], body: {} };
const LINKED_PAPER: DraftRecord = { schemaVersion: 1, meta: { id: 'd1' } as DraftRecord['meta'],
  body: { caseRegister: { version: 1, state: 'in', links: [LINK] } satisfies CasePaperState } };
const CASE = { schemaVersion: 1, id: 'c1', name: { value: 'Invented case', at: '2031-01-01T00:00:00.000Z', device: 'dev-a' },
  people: [], entries: [], papers: [], deleted: false } as unknown as CaseRecord;
const NEXT = { marker: 'next' } as unknown as CaseRecord;

const change = vi.fn<(next: (record: CaseRecord) => CaseRecord) => Promise<boolean>>();
const onWritePaperState = vi.fn<(draftId: string, next: CasePaperState) => Promise<boolean>>();
const onOpenPaper = vi.fn<(draftId: string) => void>();

const stateOf = (papers: DraftRecord[], over: Partial<CaseRegisterState> = {}): CaseRegisterState =>
  ({ record: CASE, papers, lastSyncedAt: '2031-02-28T09:00:00.000Z', busy: false, error: null, change, ...over });
const props = (state: CaseRegisterState) => ({ t, today: '2031-03-01', state, now: () => '2031-03-01T10:00:00.000Z',
  deviceId: 'dev-a', newId: () => 'id-1', onOpenPaper, onWritePaperState });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.paperRows.mockReturnValue([ROW]);
  mocks.setPurpose.mockReturnValue(NEXT);
  mocks.setFiledMark.mockReturnValue(NEXT);
  change.mockResolvedValue(true);
  onWritePaperState.mockResolvedValue(true);
});

it('after a refused take out the button works again and the not-saved line shows', async () => {
  onWritePaperState.mockResolvedValue(false);
  render(<CasePage {...props(stateOf([LINKED_PAPER]))} />);
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  await pause(PAST_GAP);
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  await waitFor(() => expect(onWritePaperState).toHaveBeenCalledTimes(2));
  expect(onWritePaperState).toHaveBeenLastCalledWith('d1', { version: 1, state: 'taken_out', links: [LINK] });
});

it('after a refused put back the button works again and the not-saved line shows', async () => {
  mocks.paperRows.mockReturnValue([{ ...ROW, state: 'taken_out' }]);
  onWritePaperState.mockResolvedValue(false);
  render(<CasePage {...props(stateOf([LINKED_PAPER]))} />);
  fireEvent.click(screen.getByRole('button', { name: 'Put back into this case' }));
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  await pause(PAST_GAP);
  fireEvent.click(screen.getByRole('button', { name: 'Put back into this case' }));
  expect(onWritePaperState).toHaveBeenCalledTimes(2);
  expect(onWritePaperState).toHaveBeenLastCalledWith('d1', { version: 1, state: 'in', links: [LINK] });
});

it('after a refused save of a purpose the save button works again and the typed words stay', async () => {
  change.mockResolvedValue(false);
  render(<CasePage {...props(stateOf([PAPER]))} />);
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Keep me' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('Keep me');
  await pause(PAST_GAP);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(change).toHaveBeenCalledTimes(2);
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('Keep me');
});

it('clears the previous case\'s refusal when another case is opened', async () => {
  change.mockResolvedValue(false);
  const { rerender } = render(<CasePage {...props(stateOf([PAPER]))} />);
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Keep me' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  const OTHER = { ...CASE, id: 'c2' } as unknown as CaseRecord;
  rerender(<CasePage {...props(stateOf([PAPER], { record: OTHER }))} />);
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
});
it('a press still waiting for a slow answer does nothing when pressed again', async () => {
  let answer: (stored: boolean) => void = () => undefined;
  onWritePaperState.mockImplementation(() => new Promise<boolean>((resolve) => { answer = resolve; }));
  render(<CasePage {...props(stateOf([LINKED_PAPER]))} />);
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  await pause(PAST_GAP);
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  await pause(PAST_GAP);
  expect(onWritePaperState).toHaveBeenCalledTimes(1);
  answer(false);
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  await pause(PAST_GAP);
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  await waitFor(() => expect(onWritePaperState).toHaveBeenCalledTimes(2));
});
