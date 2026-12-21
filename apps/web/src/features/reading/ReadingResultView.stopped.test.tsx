// Item 5: a reading stopped by a limit shows the stop notice and the kept parts, never the cut-off line that belongs
// to an answer the model stopped writing. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ReadingRecord, ReadingResult } from '@arzi/core/reading/contract';
import type { ReadingResultViewProps } from '../../contractReading';
import { ReadingResultView } from './ReadingResultView';

const t = (key: string, params?: Readonly<Record<string, string | number>>) =>
  params === undefined ? key : `${key} ${JSON.stringify(params)}`;

const resultOf = (stopped: ReadingResult['stopped']): ReadingResult =>
  ({ task: 'summary', question: null, lookedAt: null, unread: [], points: [], notFound: [],
    incomplete: true, ...(stopped === undefined ? {} : { stopped }) }) as ReadingResult;

const recordOf = (stopped: ReadingResult['stopped']): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'long-document.pdf', createdAt: '2026-01-02T03:04:05.000Z',
  docHidden: [], followUps: { used: 0, limit: 15 }, results: [resultOf(stopped)],
});

const props = (record: ReadingRecord): ReadingResultViewProps => ({
  t, record, warnAt: 3, busy: false, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(),
});

describe('ReadingResultView: a stop is its own reason', () => {
  it('shows the stop notice and no cut-off line for a stopped result', () => {
    const record = recordOf({ limit: 'day_drafts', untilMs: null, partsDone: 1, of: 2 });
    render(<ReadingResultView {...props(record)} />);
    expect(screen.getByText(/reading\.stopped \{/)).toBeTruthy();
    expect(screen.getByText('reading.stopped_ask_admin')).toBeTruthy();
    expect(screen.queryByText('reading_result.incomplete')).toBeNull();
  });

  it('still shows the cut-off line for an answer that was cut off and not stopped', () => {
    render(<ReadingResultView {...props(recordOf(undefined))} />);
    expect(screen.getByText('reading_result.incomplete')).toBeTruthy();
  });
});
