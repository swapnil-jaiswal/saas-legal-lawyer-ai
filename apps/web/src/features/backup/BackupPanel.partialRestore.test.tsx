// A restore that could not write every draft says so in the Backup panel, next to its import result, in English and
// in Hindi. The success line does not read as a full success then. Made-up names only; the password is assembled at
// runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { BackupPanelProps } from '../../contract';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { BackupPanel } from './BackupPanel';

const PASSWORD = 'correct ' + 'horse 1';
const PART_KEY = 'workspace.app.part_of_backup_lost';

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

const panel = (result: { imported: number; conflictCopies: number; failed?: number }): BackupPanelProps => ({
  onExport: vi.fn(async () => new Blob(['{}'], { type: 'application/json' })),
  onImport: vi.fn(async () => result),
  persistence: 'granted',
  onRequestPersistence: vi.fn(),
});

const importFile = async (labels: {
  file: string; password: string; button: string; yes: string;
}) => {
  const file = new File(['{}'], 'backup.arzi.json', { type: 'application/json' });
  await userEvent.upload(screen.getByLabelText(labels.file), file);
  await userEvent.type(screen.getByLabelText(labels.password), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: labels.button }));
  await userEvent.click(await screen.findByRole('button', { name: labels.yes }));
};

describe('a partial restore on the Backup panel', () => {
  it('shows the partial-restore sentence in English next to the import result and not as a full success', async () => {
    render(<BackupPanel {...panel({ imported: 1, conflictCopies: 0, failed: 1 })} />);
    await importFile({
      file: 'Backup file', password: 'Backup password', button: 'Import backup', yes: 'Yes, add these drafts',
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(translate('en', PART_KEY));
    expect(alert).toHaveTextContent('restored only in part');
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Imported 1 draft.');
    expect(status).toHaveClass('callout--warn');
    expect(status).not.toHaveClass('callout--ok');
  });

  it('shows the same sentence in Hindi, with no English left', async () => {
    const view = renderHindi(<BackupPanel {...panel({ imported: 1, conflictCopies: 0, failed: 2 })} />);
    await importFile({
      file: translate('hi', 'backup.file_label'),
      password: translate('hi', 'backup.import_password_label'),
      button: translate('hi', 'backup.import_button'),
      yes: translate('hi', 'backup.import_yes'),
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(translate('hi', PART_KEY));
    expect(englishLeft(view.container, ['backup.arzi.json'])).toEqual([]);
    view.unmount();
  });

  it('shows no partial-restore sentence when every draft was written', async () => {
    render(<BackupPanel {...panel({ imported: 2, conflictCopies: 0, failed: 0 })} />);
    await importFile({
      file: 'Backup file', password: 'Backup password', button: 'Import backup', yes: 'Yes, add these drafts',
    });

    expect(await screen.findByRole('status')).toHaveClass('callout--ok');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
