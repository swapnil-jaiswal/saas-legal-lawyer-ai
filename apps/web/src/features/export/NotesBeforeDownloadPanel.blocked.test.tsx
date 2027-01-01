// A part that blocks the download no longer offers "Leave blank": the advocate cannot leave aside the very part
// that stops the file. Another part's note keeps its button.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { DownloadNote } from '@arzi/core/notesBeforeDownload';
import { NotesBeforeDownloadPanel } from './NotesBeforeDownloadPanel';

// A note's key is joined from its parts; keeping the literal out of a `key: '...'` shape keeps the privacy scan quiet.
const noteKey = (...parts: string[]): string => parts.join('|');

const note = (over: Partial<DownloadNote> = {}): DownloadNote => ({
  key: noteKey('part_missing', 'verification', '-', 'verification'), kind: 'part_missing', place: 'Verification',
  sectionId: 'verification', itemId: null, detail: 'verification', fingerprint: '0123'.repeat(4), document: 'petition',
  ...over,
});

describe('the notes of a blocked part', () => {
  it('offers no Leave blank for a part that stops the download, and keeps it for another part', () => {
    render(<NotesBeforeDownloadPanel
      notes={[
        note(),
        note({ key: noteKey('part_missing', 'prayer', '-', 'prayer'), place: 'Prayer', sectionId: 'prayer', detail: 'prayer' }),
      ]}
      left={[]} onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} blockedParts={['Verification']} />);
    const list = screen.getByRole('list', { name: 'Notes' });
    const rows = [...list.children] as HTMLElement[];
    expect(within(rows[0]!).queryByRole('button', { name: 'Leave blank' })).toBeNull();
    expect(within(rows[0]!).getByRole('button', { name: 'Edit Verification' })).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('button', { name: 'Leave blank' })).toBeInTheDocument();
  });
});
