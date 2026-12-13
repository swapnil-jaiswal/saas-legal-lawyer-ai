// F152B point 5: when a backup is refused because one id carries two different drafts, the sentence on the screen
// names the drafts it is about, in the words the advocate gave them. The file below is made and opened by the real
// encryptBackup and decryptBackup, so the panel is shown what the app really produces. Invented data only; the
// password is assembled at runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import type { BackupPanelProps } from '../../contract';
import type { BackupPayload, DraftRecord } from '@arzi/core/types';
import { BackupPanel } from './BackupPanel';

const PASSWORD = 'correct ' + 'horse 1';

const drafted = (id: string, title: string, note: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title,
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2030-01-01T09:00:00Z',
    updatedAt: '2030-01-02T09:00:00Z',
    versions: { devA: 1 },
    revision: 1,
    deleted: false,
  },
  body: { note },
});

/** A sound backup file holding two different drafts under one id, each with its own title. */
const twoDraftsOneId = async (): Promise<string> => {
  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: '2030-01-10T12:00:00Z',
    drafts: [
      drafted('d1', 'Invented eviction plea', 'invented first text'),
      drafted('d1', 'Invented licence plea', 'invented second text'),
    ],
  };
  return JSON.stringify(await encryptBackup(payload, PASSWORD, { iterations: 1000 }));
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

/** Renders the panel and imports one file along the App's own path: parse the bytes, then decrypt. */
const importWith = async (contents: string): Promise<HTMLElement> => {
  const onImport = vi.fn(async (file: File) => {
    const payload = await decryptBackup(JSON.parse(await file.text()), PASSWORD);
    return { imported: payload.drafts.length, conflictCopies: 0 };
  });
  const props: BackupPanelProps = {
    onExport: vi.fn(async () => new Blob(['{}'], { type: 'application/json' })),
    onImport,
    persistence: 'granted',
    onRequestPersistence: vi.fn(),
  };
  render(<BackupPanel {...props} />);

  const file = new File([contents], 'invented-backup.arzi.json', { type: 'application/json' });
  await userEvent.upload(screen.getByLabelText('Backup file'), file);
  await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
  await userEvent.click(screen.getByRole('button', { name: 'Yes, add these drafts' }));
  return screen.findByRole('alert');
};

describe('the import panel and a refusal that is about two named drafts', () => {
  it('names both draft titles, says the file is damaged and that nothing was changed', async () => {
    const alert = await importWith(await twoDraftsOneId());

    expect(alert).toHaveTextContent(/two different drafts/i);
    expect(alert).toHaveTextContent('"Invented eviction plea"');
    expect(alert).toHaveTextContent('"Invented licence plea"');
    expect(alert).toHaveTextContent(/Nothing on this device was changed/i);
    // No unfilled placeholder is left on the screen.
    expect(alert).not.toHaveTextContent('{titles}');
  });
});
