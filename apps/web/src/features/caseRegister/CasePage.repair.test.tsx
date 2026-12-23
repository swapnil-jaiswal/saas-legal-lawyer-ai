// C7: the case page adds a paper's row to the record before the paper is taken out, so the paper can be put back. A
// refused add takes nothing out. A deleted case shows no paper, title or purpose box.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CasePaperState, CaseRecord } from '@arzi/core/caseTypes';
import type { DraftRecord } from '@arzi/core/types';
import type { CaseRegisterState } from '../../contractCaseRegister';
import { CasePage } from './CasePage';
import { t } from './testWords';

const NOT_SAVED = 'The register could not be saved. Try again.';

const rec = (over = {}) => ({ schemaVersion: 1, id: 'd1', name: { value: 'Invented case', at: '2031-01-01T00:00:00.000Z', device: 'a' },
  people: [], entries: [], papers: [], deleted: false, ...over }) as unknown as CaseRecord;
const paper = (body = {}) => ({ schemaVersion: 1, meta: { id: 'd1', title: 'Invented petition', status: 'in_progress' }, body }) as unknown as DraftRecord;
const base = { t, today: '2031-03-01', now: () => '2031-03-01T10:00:00.000Z', deviceId: 'a', newId: () => 'x', onOpenPaper: vi.fn() };
const st = (record: CaseRecord, papers: DraftRecord[], change: CaseRegisterState['change']): CaseRegisterState =>
  ({ record, papers, lastSyncedAt: null, busy: false, error: null, change });
const withRow = (record: CaseRecord): CaseRecord =>
  ({ ...record, papers: [{ draftId: 'd1', title: { value: 'Invented petition', at: '2031-02-01T00:00:00.000Z', device: 'a' },
    purpose: null, filed: [] }] }) as unknown as CaseRecord;

it('a paper with no row in the record gets its row before it is taken out, so it can be put back', async () => {
  let record = rec();
  const change = vi.fn(async (next: (r: CaseRecord) => CaseRecord) => { record = next(record); return true; });
  const write = vi.fn(async (_draftId: string, _next: CasePaperState) => true);
  const { rerender } = render(<CasePage {...base} state={st(record, [paper()], change)} onWritePaperState={write} />);
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
  expect(change).toHaveBeenCalledTimes(1);
  expect(record.papers.map((one) => one.draftId)).toEqual(['d1']);
  const taken = write.mock.calls[0]?.[1];
  expect(taken).toEqual({ version: 1, state: 'taken_out', links: [] });
  rerender(<CasePage {...base} state={st(record, [paper({ caseRegister: taken })], change)} onWritePaperState={write} />);
  fireEvent.click(screen.getByRole('button', { name: 'Put back into this case' }));
  expect(write).toHaveBeenLastCalledWith('d1', { version: 1, state: 'in', links: [] });
});

it('put back writes state in', () => {
  const write = vi.fn(async () => true);
  const change = vi.fn(async () => true);
  render(<CasePage {...base} state={st(withRow(rec()), [paper({ caseRegister: { version: 1, state: 'taken_out', links: [] } })], change)}
    onWritePaperState={write} />);
  fireEvent.click(screen.getByRole('button', { name: 'Put back into this case' }));
  expect(write).toHaveBeenCalledWith('d1', { version: 1, state: 'in', links: [] });
  expect(change).not.toHaveBeenCalled();
});

it('a refused add takes nothing out, shows the not-saved line and keeps the typed purpose', async () => {
  const change = vi.fn(async () => false);
  const write = vi.fn(async () => true);
  render(<CasePage {...base} state={st(rec(), [paper()], change)} onWritePaperState={write} />);
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Keep me' } });
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  expect(write).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Take out of this case' })).toBeEnabled();
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('Keep me');
});

it('an unsaved purpose stays in the box while the add is still waiting', async () => {
  let finish: (stored: boolean) => void = () => undefined;
  const change = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
  const write = vi.fn(async () => true);
  render(<CasePage {...base} state={st(rec(), [paper()], change)} onWritePaperState={write} />);
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Typed while waiting' } });
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('Typed while waiting');
  finish(true);
  await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('Typed while waiting');
});

it('a deleted case shows no paper, title or purpose box and takes no words', () => {
  const change = vi.fn(async () => true);
  const write = vi.fn(async () => true);
  render(<CasePage {...base} state={st(withRow(rec({ deleted: true, name: { value: '', at: 'x', device: 'a' } })), [paper()], change)}
    onWritePaperState={write} />);
  expect(screen.queryByText('Invented petition')).toBeNull();
  expect(screen.queryByLabelText('What this paper is for')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Take out of this case' })).toBeNull();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(change).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});
