// The sample case: "Open a sample case" beside "Start your first draft", the Sample badge, and the way out after its
// download. Invented names and data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContinueCard } from './ContinueCard';
import { DraftsList } from './DraftsList';
import { ExportPanel } from '../export/ExportPanel';
import type { DraftMeta } from '@arzi/core/types';
import type { ExportGate } from '@arzi/core/export';

const meta = (over: Partial<DraftMeta> = {}): DraftMeta => ({
  id: 'd1', title: 'Sample: writ petition', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'legal', createdAt: '2031-03-01T10:00:00.000Z', updatedAt: '2031-03-01T10:00:00.000Z',
  versions: { d: 1 }, revision: 1, deleted: false, ...over,
});

describe('the sample case on the lists', () => {
  it('stands beside "Start your first draft" on the empty Due screen', async () => {
    const onOpenSample = vi.fn();
    render(<ContinueCard last={null} onContinue={vi.fn()} onNew={vi.fn()} onOpenSample={onOpenSample} />);
    expect(screen.getByRole('button', { name: 'Start your first draft' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open a sample case' }));
    expect(onOpenSample).toHaveBeenCalledTimes(1);
  });

  it('marks the sample row "Sample" in the Drafts list, and no other row', () => {
    render(<DraftsList drafts={[meta({ sample: true }), meta({ id: 'd2', title: 'My own draft' })]} today="2031-03-01"
      onOpen={vi.fn()} onUpdateMeta={vi.fn(async () => true)} statuses={['in_progress', 'ready', 'filed', 'archived']} />);
    expect(screen.getAllByText('Sample')).toHaveLength(1);
  });

  it('withholds Filed from the dates form of the sample row, and keeps it on every other row', () => {
    render(<DraftsList drafts={[meta({ sample: true }), meta({ id: 'd2', title: 'My own draft' })]} today="2031-03-01"
      onOpen={vi.fn()} onUpdateMeta={vi.fn(async () => true)} statuses={['in_progress', 'ready', 'filed', 'archived']} />);
    const selects = screen.getAllByLabelText('Status') as HTMLSelectElement[];
    const values = (el: HTMLSelectElement) => Array.from(el.options).map((option) => option.value);
    expect(values(selects[0]!)).toEqual(['in_progress', 'ready', 'archived']);
    expect(values(selects[1]!)).toEqual(['in_progress', 'ready', 'filed', 'archived']);
  });

  it('offers "Start my own draft" after the sample has been downloaded, and never before', async () => {
    const gate: ExportGate = { canExport: true, blockedBy: [], items: [] };
    const onStartOwnDraft = vi.fn();
    const props = {
      documentId: 'petition' as const, onDocument: vi.fn(), paperOptions: [{ value: 'legal' as const, label: 'Legal' }],
      paperSize: 'legal' as const, onPaperSize: vi.fn(), gate, gateText: () => '', unconfirmed: [], templateName: 'Made-up',
      templateRevision: 1, indexNote: '', fileNamePreview: 'SAMPLE-sample.docx', busy: false, error: null, lastExportAt: null,
      exportWarnings: [], onExport: vi.fn(), onBackup: vi.fn(), sample: true, onStartOwnDraft,
    };
    const view = render(<ExportPanel {...props} />);
    expect(screen.queryByRole('button', { name: 'Start my own draft' })).toBeNull();
    view.rerender(<ExportPanel {...props} lastExportAt="2031-03-01T10:00:00.000Z" />);
    await userEvent.click(screen.getByRole('button', { name: 'Start my own draft' }));
    expect(onStartOwnDraft).toHaveBeenCalledTimes(1);
  });

  it('does not offer that button on an ordinary draft even after a download', () => {
    const gate: ExportGate = { canExport: true, blockedBy: [], items: [] };
    const props = {
      documentId: 'petition' as const, onDocument: vi.fn(), paperOptions: [{ value: 'legal' as const, label: 'Legal' }],
      paperSize: 'legal' as const, onPaperSize: vi.fn(), gate, gateText: () => '', unconfirmed: [], templateName: 'Made-up',
      templateRevision: 1, indexNote: '', fileNamePreview: 'ordinary.docx', busy: false, error: null, lastExportAt: null,
      exportWarnings: [], onExport: vi.fn(), onBackup: vi.fn(), onStartOwnDraft: vi.fn(),
    };
    const view = render(<ExportPanel {...props} />);
    view.rerender(<ExportPanel {...props} lastExportAt="2031-03-01T10:00:00.000Z" />);
    expect(screen.queryByRole('button', { name: 'Start my own draft' })).toBeNull();
  });
});
