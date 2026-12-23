import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CaseRecord } from '@arzi/core/caseTypes';
import type { DraftRecord } from '@arzi/core/types';
import type { CaseRegisterState } from '../../contractCaseRegister';
import { CasePage } from './CasePage';
import { t } from './testWords';

it('a purpose saved just before Take out is not overwritten with an empty one', async () => {
  let record = { schemaVersion: 1, id: 'd1', name: { value: 'Invented case', at: '2031-01-01T00:00:00.000Z', device: 'a' },
    people: [], entries: [], papers: [], deleted: false } as unknown as CaseRecord;
  const queue: (() => void)[] = [];
  const change: CaseRegisterState['change'] = (next) => new Promise<boolean>(res => queue.push(() => { record = next(record); res(true); }));
  const paper = { schemaVersion: 1, meta: { id: 'd1', title: 'Invented petition', status: 'in_progress' }, body: {} } as unknown as DraftRecord;
  render(<CasePage t={t} today="2031-03-01" now={() => '2031-03-01T10:00:00.000Z'} deviceId="a" newId={() => 'x'}
    onOpenPaper={vi.fn()} onWritePaperState={async () => true}
    state={{ record, papers: [paper], lastSyncedAt: null, busy: false, error: null, change }} />);
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Stay of the order' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  await act(async () => { while (queue.length) queue.shift()!(); });
  expect(record.papers[0]?.purpose?.value).toBe('Stay of the order');
});
