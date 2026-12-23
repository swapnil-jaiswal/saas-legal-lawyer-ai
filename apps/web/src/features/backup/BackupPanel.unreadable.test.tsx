// After the backup file is made, the panel says how many drafts on this device could not be read and so are not in it.
// The file is still made and offered. Made-up names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BackupPanel } from './BackupPanel';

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

const exportWith = async (unreadable: number) => {
  const onExport = vi.fn(async () => new Blob(['{}']));
  render(<BackupPanel onExport={onExport} unreadableInFile={unreadable}
    onImport={vi.fn(async () => ({ imported: 0, conflictCopies: 0 }))} persistence="granted"
    onRequestPersistence={vi.fn()} />);
  await userEvent.type(screen.getByLabelText('Password'), 'correct horse 1');
  await userEvent.type(screen.getByLabelText('Confirm password'), 'correct horse 1');
  await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
  return onExport;
};

describe('BackupPanel and the drafts that could not be read', () => {
  it('says how many are not in the file and still offers the file', async () => {
    await exportWith(2);
    expect(await screen.findByText('2 drafts could not be read and are not in this file.')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('link', { name: 'Download backup' })).toBeInTheDocument();
  });

  it('says it in the singular for one draft', async () => {
    await exportWith(1);
    expect(await screen.findByText('1 draft could not be read and is not in this file.')).toBeInTheDocument();
  });

  it('says nothing about it when every draft was written', async () => {
    await exportWith(0);
    expect(await screen.findByRole('link', { name: 'Download backup' })).toBeInTheDocument();
    expect(screen.queryByText(/could not be read/)).toBeNull();
  });
});
