// Choosing another file or retyping the password clears the earlier import result or error: its sentence belonged
// to the earlier file and would read as this one's. Made-up data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BackupPanelProps } from '../../contract';
import { BackupPanel } from './BackupPanel';

const PASSWORD = 'correct ' + 'horse 1';
const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

const panel = (onImport: BackupPanelProps['onImport']) => render(<BackupPanel
  onExport={vi.fn(async () => new Blob(['{}'], { type: 'application/json' }))}
  onImport={onImport}
  persistence="granted"
  onRequestPersistence={vi.fn()}
/>);

const importFile = async (contents: string, name: string) => {
  await userEvent.upload(screen.getByLabelText('Backup file'), new File([contents], name));
  if ((screen.getByLabelText('Backup password') as HTMLInputElement).value === '') {
    await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
  }
  await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
};

describe('BackupPanel after an import, when another file is chosen', () => {
  it('drops the earlier success result from beside the new file', async () => {
    panel(vi.fn(async () => ({ imported: 2, conflictCopies: 0 })));
    await importFile('{}', 'first.arzi.json');
    expect(await screen.findByText('Imported 2 drafts.')).toBeInTheDocument();

    await userEvent.upload(screen.getByLabelText('Backup file'), new File(['{}'], 'second.arzi.json'));

    expect(screen.queryByText('Imported 2 drafts.')).toBeNull();
  });

  it('drops the earlier error from beside a new password', async () => {
    panel(vi.fn(async () => {
      throw Object.assign(new Error('bad'), { code: 'bad_format' as const });
    }));
    await importFile('{}', 'first.arzi.json');
    expect(await screen.findByRole('alert')).toHaveTextContent(/not an Arzi backup/i);

    await userEvent.type(screen.getByLabelText('Backup password'), 'x');

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
