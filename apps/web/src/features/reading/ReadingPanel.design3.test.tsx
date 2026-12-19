// Design stage 3 piece H, decisions 17 and 25: the reading picker is ui/FileButton, the empty preview is the shared
// EmptyState, and the loading line is a quiet skeleton with the existing word for screen readers.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReadDocument, ReadingRecord } from '@arzi/core/reading/contract';
import type { ReadingPanelProps, ReadingResultViewProps } from '../../contractReading';
import { ReadingPanel } from './ReadingPanel';
import { ReadingResultView } from './ReadingResultView';

const t = (key: string) => key;

const doc: ReadDocument = {
  name: 'order.pdf', source: 'pdf',
  pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text: 'Text of page one.' }],
};

const panelProps = (o: Partial<ReadingPanelProps> = {}): ReadingPanelProps => ({
  t, open: true, onToggle: vi.fn(), maxPages: 150, busy: false,
  readFile: vi.fn(async () => ({ ok: true as const, doc })),
  preview: vi.fn(() => ({ pages: [{ ref: { kind: 'page' as const, n: 1 }, text: 'Masked page.' }], unmaskedHits: [] })),
  onRun: vi.fn(),
  ...o,
});

const record = (points: ReadingRecord['results'][number]['points']): ReadingRecord => ({
  id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', name: 'order.pdf',
  createdAt: '2026-01-02T03:04:05.000Z', docHidden: [], followUps: { used: 0, limit: 15 },
  results: [{ task: 'summary', question: null, lookedAt: null, unread: [], points, notFound: [] }],
});

const viewProps = (r: ReadingRecord, busy = false): ReadingResultViewProps => ({
  t, record: r, warnAt: 3, busy, onAsk: vi.fn(), onCopy: vi.fn(), onDownload: vi.fn(),
});

describe('ReadingPanel file button', () => {
  it('uses catalogue words for the picker and shows the chosen file name', async () => {
    const view = render(<ReadingPanel {...panelProps()} />);
    const picker = screen.getByLabelText('reading.file');
    expect(picker).toHaveAttribute('type', 'file');
    expect(view.container.querySelector('.file-button__label')?.textContent).toBe('reading.file');
    expect(screen.getByText('design_h.file.none')).toBeDefined();
    await userEvent.upload(picker, new File(['x'], 'order.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('order.pdf')).toBeDefined();
  });

  it('shows a quiet skeleton with the loading word for screen readers while the file is read', async () => {
    let release: (value: { ok: true; doc: ReadDocument }) => void = () => undefined;
    const pending = new Promise<{ ok: true; doc: ReadDocument }>((resolve) => {
      release = resolve;
    });
    const view = render(<ReadingPanel {...panelProps({ readFile: vi.fn(() => pending) })} />);
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'order.pdf', { type: 'application/pdf' }));
    const skeleton = view.container.querySelector('.skeleton');
    expect(skeleton).not.toBeNull();
    expect(skeleton?.querySelector('.visually-hidden')?.textContent).toBe('reading.reading');
    release({ ok: true, doc });
    await waitFor(() => expect(view.container.querySelector('.skeleton')).toBeNull());
    expect(await screen.findByRole('button', { name: 'reading.preview' })).toBeDefined();
  });

  it('uses the shared empty state when the preview holds no page', async () => {
    const view = render(<ReadingPanel {...panelProps({ preview: vi.fn(() => ({ pages: [], unmaskedHits: [] })) })} />);
    await userEvent.upload(screen.getByLabelText('reading.file'), new File(['x'], 'order.pdf', { type: 'application/pdf' }));
    await userEvent.click(await screen.findByRole('button', { name: 'reading.preview' }));
    const empty = view.container.querySelector('.empty-state');
    expect(empty).not.toBeNull();
    expect(empty?.textContent).toContain('reading.preview_empty');
  });
});

describe('ReadingResultView empty and loading states', () => {
  it('uses the shared empty state for an empty points list', () => {
    const view = render(<ReadingResultView {...viewProps(record([]))} />);
    const empty = view.container.querySelector('.empty-state');
    expect(empty).not.toBeNull();
    expect(empty?.textContent).toContain('reading_result.no_points');
  });

  it('shows a quiet skeleton with the busy word for screen readers', () => {
    const view = render(<ReadingResultView {...viewProps(record([]), true)} />);
    const skeleton = view.container.querySelector('.skeleton');
    expect(skeleton).not.toBeNull();
    expect(skeleton?.querySelector('.visually-hidden')?.textContent).toBe('reading_result.busy');
  });
});
