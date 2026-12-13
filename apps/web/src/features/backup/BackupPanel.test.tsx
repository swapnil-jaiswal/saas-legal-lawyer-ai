// Labels chosen for this test (not in the table): export fields "Password" and "Confirm password"
// with button "Export backup"; after export a link "Download backup"; import fields "Backup file"
// and "Backup password" with button "Import backup"; button "Request persistent storage".
// Errors have role alert.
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

const fillExport = async (password: string, confirm: string) => {
  await userEvent.type(screen.getByLabelText('Password'), password);
  await userEvent.type(screen.getByLabelText('Confirm password'), confirm);
  await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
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

describe('BackupPanel', () => {
  it('exports and offers a dated download link', async () => {
    const props = renderPanel();
    await fillExport('correct horse 1', 'correct horse 1');
    expect(props.onExport).toHaveBeenCalledWith('correct horse 1');
    const link = await screen.findByRole('link', { name: 'Download backup' });
    expect(link.getAttribute('download')).toMatch(/^arzi-backup-\d{4}-\d{2}-\d{2}\.arzi\.json$/);
  });

  it('rejects a confirmation that differs', async () => {
    const props = renderPanel();
    await fillExport('correct horse 1', 'correct horse 2');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(props.onExport).not.toHaveBeenCalled();
  });

  it('rejects a 9-character password', async () => {
    const props = renderPanel();
    await fillExport('abcdefghi', 'abcdefghi');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(props.onExport).not.toHaveBeenCalled();
  });

  it('imports a file and reports the count', async () => {
    const props = renderPanel();
    const file = new File(['{}'], 'backup.arzi.json', { type: 'application/json' });
    await userEvent.upload(screen.getByLabelText('Backup file'), file);
    await userEvent.type(screen.getByLabelText('Backup password'), 'correct horse 1');
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, add these drafts' }));
    expect(props.onImport).toHaveBeenCalledWith(file, 'correct horse 1');
    expect(await screen.findByText(/Imported 2 drafts/)).toBeInTheDocument();
  });

  it('adds nothing until the advocate says yes, and nothing at all after Cancel or another choice of file', async () => {
    const props = renderPanel();
    const file = new File(['{}'], 'backup.arzi.json', { type: 'application/json' });
    await userEvent.upload(screen.getByLabelText('Backup file'), file);
    await userEvent.type(screen.getByLabelText('Backup password'), 'correct horse 1');
    const ask = () => userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    const yes = () => screen.queryByRole('button', { name: 'Yes, add these drafts' });

    await ask();
    expect(screen.getByText(/Add the drafts in backup\.arzi\.json to this device\?/)).toBeInTheDocument();
    expect(props.onImport).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(yes()).toBeNull();

    await ask();
    const other = new File(['{}'], 'other.arzi.json', { type: 'application/json' });
    await userEvent.upload(screen.getByLabelText('Backup file'), other);
    expect(yes()).toBeNull();
    expect(props.onImport).not.toHaveBeenCalled();

    await ask();
    await userEvent.click(yes() as HTMLElement);
    expect(props.onImport).toHaveBeenCalledTimes(1);
    expect(props.onImport).toHaveBeenCalledWith(other, 'correct horse 1');
    expect(yes()).toBeNull();
  });

  it('says Wrong password when import rejects with wrong_password', async () => {
    renderPanel({
      onImport: vi.fn(async () => {
        throw Object.assign(new Error('decrypt failed'), { code: 'wrong_password' as const });
      }),
    });
    const file = new File(['{}'], 'backup.arzi.json', { type: 'application/json' });
    await userEvent.upload(screen.getByLabelText('Backup file'), file);
    await userEvent.type(screen.getByLabelText('Backup password'), 'correct horse 9');
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, add these drafts' }));
    expect(await screen.findByText(/Wrong password/)).toBeInTheDocument();
  });

  it('offers a persistence request when denied', async () => {
    const props = renderPanel({ persistence: 'denied' });
    await userEvent.click(screen.getByRole('button', { name: 'Request persistent storage' }));
    expect(props.onRequestPersistence).toHaveBeenCalledTimes(1);
  });
});
