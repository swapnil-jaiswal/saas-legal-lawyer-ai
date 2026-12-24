// The import form's empty password and the sentence shown when no conflict copy was kept.
// Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BackupPanelProps } from '../../contract';
import { BackupPanel } from './BackupPanel';

const renderPanel = (over: Partial<BackupPanelProps> = {}) => {
  const props: BackupPanelProps = {
    onExport: vi.fn(async () => new Blob(['{}'], { type: 'application/json' })),
    onImport: vi.fn(async () => ({ imported: 2, conflictCopies: 0 })),
    persistence: 'granted',
    onRequestPersistence: vi.fn(),
    ...over,
  };
  render(<BackupPanel {...props} />);
  return props;
};

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

describe('BackupPanel import edges', () => {
  it('asks for the backup password before asking to add the file', async () => {
    const props = renderPanel();
    const file = new File(['{}'], 'backup.arzi.json', { type: 'application/json' });
    await userEvent.upload(screen.getByLabelText('Backup file'), file);
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the backup password.');
    expect(screen.queryByRole('button', { name: 'Yes, add these drafts' })).toBeNull();
    expect(props.onImport).not.toHaveBeenCalled();
  });

  it('says nothing about conflict copies when none were kept', async () => {
    const props = renderPanel({ onImport: vi.fn(async () => ({ imported: 2, conflictCopies: 0 })) });
    const file = new File(['{}'], 'backup.arzi.json', { type: 'application/json' });
    await userEvent.upload(screen.getByLabelText('Backup file'), file);
    await userEvent.type(screen.getByLabelText('Backup password'), 'correct horse 1');
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, add these drafts' }));
    expect(await screen.findByText(/Imported 2 drafts/)).toBeInTheDocument();
    expect(props.onImport).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/conflict cop/i)).toBeNull();
  });
});
