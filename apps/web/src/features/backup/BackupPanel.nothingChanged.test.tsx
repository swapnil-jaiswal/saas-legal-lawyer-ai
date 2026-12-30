// An older backup, or the same one twice, changes no draft. "Imported 0 drafts." alone does not say what became of
// the advocate's words, so the screen says it. Made-up names only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BackupPanelProps } from '../../contract';
import { BackupPanel } from './BackupPanel';

const NOTE = 'Nothing on this device was changed: each draft in this backup is already here or older than the draft on this device.';

type Result = Awaited<ReturnType<BackupPanelProps['onImport']>>;

const importWith = async (result: Result) => {
  render(<BackupPanel onExport={vi.fn(async () => new Blob(['{}']))} onImport={vi.fn(async () => result)}
    persistence="granted" onRequestPersistence={vi.fn()} />);
  await userEvent.upload(screen.getByLabelText('Backup file'), new File(['{}'], 'backup.arzi.json', { type: 'application/json' }));
  await userEvent.type(screen.getByLabelText('Backup password'), 'correct ' + 'horse 1');
  await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
  await screen.findByText(/^Imported /);
};

describe('a restore that changes nothing', () => {
  it('says that no draft here was changed', async () => {
    await importWith({ imported: 0, conflictCopies: 0, failed: 0 });
    expect(screen.getByText(NOTE)).toBeVisible();
  });

  it.each<[string, Result]>([
    ['a draft came in', { imported: 1, conflictCopies: 0 }],
    ['a copy was kept', { imported: 0, conflictCopies: 1 }],
    ['a draft could not be saved', { imported: 0, conflictCopies: 0, failed: 1 }],
    ['a draft was removed', { imported: 0, conflictCopies: 0, removedTitles: ['Invented draft'] }],
    ['only deleted drafts were stored', { imported: 0, conflictCopies: 0, failed: 0, deletedStored: 2 }],
  ])('does not say so when %s', async (_name, result) => {
    await importWith(result);
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
