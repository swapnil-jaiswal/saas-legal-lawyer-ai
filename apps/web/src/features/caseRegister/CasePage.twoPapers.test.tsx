// C7: the case page's answers. A save that is refused, rejected, still waiting or answered after another save keeps the
// advocate's words and the screen, says so once in the catalogue's words, and leaves the next press working.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { PaperRow } from '@arzi/core/casePapers';
import type { CasePaperState, CaseRecord } from '@arzi/core/caseTypes';
import type { DraftRecord } from '@arzi/core/types';
import type { CaseRegisterState } from '../../contractCaseRegister';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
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
const NOT_SAVED = 'The register could not be saved. Try again.';
// Longer than the short gap the paper list keeps between two presses of one button.
const PAST_GAP = 450;
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const ROW: PaperRow = { draftId: 'd1', title: 'Invented petition', docType: null, state: 'being_drafted', purpose: '',
  relief: 'Open the shop.', filed: 'not_set', copies: [], holdsCorrected: false };
const SECOND_ROW: PaperRow = { ...ROW, draftId: 'd2', title: 'Invented second petition', relief: 'Stay the sale.' };
const PAPER: DraftRecord = { schemaVersion: 1, meta: { id: 'd1' } as DraftRecord['meta'], body: {} };
const SECOND_PAPER: DraftRecord = { schemaVersion: 1, meta: { id: 'd2' } as DraftRecord['meta'], body: {} };
const LINKED_PAPER: DraftRecord = { schemaVersion: 1, meta: { id: 'd1' } as DraftRecord['meta'],
  body: { caseRegister: { version: 1, state: 'in', links: [] } satisfies CasePaperState } };
const CASE = { schemaVersion: 1, id: 'c1', name: { value: 'Invented case', at: '2031-01-01T00:00:00.000Z', device: 'dev-a' },
  people: [], entries: [], papers: [], deleted: false } as unknown as CaseRecord;
const NEXT = { marker: 'next' } as unknown as CaseRecord;

const change = vi.fn<(next: (record: CaseRecord) => CaseRecord) => Promise<boolean>>();
const onWritePaperState = vi.fn<(draftId: string, next: CasePaperState) => Promise<boolean>>();
const onOpenPaper = vi.fn<(draftId: string) => void>();

const stateOf = (papers: DraftRecord[], over: Partial<CaseRegisterState> = {}): CaseRegisterState =>
  ({ record: CASE, papers, lastSyncedAt: '2031-02-28T09:00:00.000Z', busy: false, error: null, change, ...over });
const props = (state: CaseRegisterState, lang: T = t) => ({ t: lang, today: '2031-03-01', state, now: () => '2031-03-01T10:00:00.000Z',
  deviceId: 'dev-a', newId: () => 'id-1', onOpenPaper, onWritePaperState });
const purposeBox = (): HTMLInputElement => screen.getByLabelText('What this paper is for') as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.paperRows.mockReturnValue([ROW]);
  mocks.setPurpose.mockReturnValue(NEXT);
  mocks.setFiledMark.mockReturnValue(NEXT);
  change.mockResolvedValue(true);
  onWritePaperState.mockResolvedValue(true);
});

it('two papers saved at once: a stored answer on one paper does not hide a refused save on the other', async () => {
  mocks.paperRows.mockReturnValue([ROW, SECOND_ROW]);
  const answers: ((stored: boolean) => void)[] = [];
  change.mockImplementation((next) => {
    next(CASE);
    return new Promise<boolean>((resolve) => { answers.push(resolve); });
  });
  render(<CasePage {...props(stateOf([PAPER, SECOND_PAPER]))} />);
  const boxes = screen.getAllByLabelText('What this paper is for') as HTMLInputElement[];
  const saves = screen.getAllByRole('button', { name: 'Save' });
  fireEvent.change(boxes[0]!, { target: { value: 'Line for one' } });
  fireEvent.change(boxes[1]!, { target: { value: 'Line for two' } });
  fireEvent.click(saves[0]!);
  fireEvent.click(saves[1]!);
  // The first paper is refused, then the second is stored: the first paper's words are still not stored.
  await act(async () => { answers[0]!(false); });
  await act(async () => { answers[1]!(true); });
  expect(await screen.findByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect(boxes[0]!.value).toBe('Line for one');
});
