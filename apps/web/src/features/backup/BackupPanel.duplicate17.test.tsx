// Piece XF2: what the import panel says about the three ways a file can fail that are not a wrong password.
// The files below are made and opened by the real encryptBackup and decryptBackup, so the panel is shown what
// the app really produces. Invented data only; passwords are assembled at runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import type { BackupPanelProps } from '../../contract';
import type { BackupPayload, DraftRecord } from '@arzi/core/types';
import { BackupPanel } from './BackupPanel';

const PASSWORD = 'correct ' + 'horse 1';

const drafted = (note: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id: 'd1',
    title: 'Invented draft',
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

/** A sound backup file holding two different drafts under one id. */
const twoDraftsOneId = async (): Promise<string> => {
  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: '2030-01-10T12:00:00Z',
    drafts: [drafted('invented first text'), drafted('invented second text')],
  };
  return JSON.stringify(await encryptBackup(payload, PASSWORD, { iterations: 1000 }));
};

/** A well formed backup file of the given version number, holding bytes that are not a ciphertext. */
const fileOfVersion = (version: number): string =>
  JSON.stringify({
    format: 'arzi-backup',
    version,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 1000, salt: btoa(String.fromCharCode(...new Array<number>(16).fill(1))) },
    cipher: { name: 'AES-GCM', iv: btoa(String.fromCharCode(...new Array<number>(12).fill(2))) },
    data: btoa(String.fromCharCode(1, 2, 3, 4)),
  });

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

describe('the import panel and a file with two different drafts under one id', () => {
  it('says the file is damaged and that nothing on the device was changed', async () => {
    // Input: a sound, correctly encrypted backup whose drafts list holds two different drafts under one id.
    // Result before this fix: both were restored, the second was read as an older save of the first, its text
    //   was never written and the panel said "Imported 1 draft".
    // Expected: the file is refused before anything is written, and the sentence says what happened and that
    //   the device is as it was. It must not be the sentence for a file that is no backup, which sends the
    //   advocate looking for a different file for no reason.
    const alert = await importWith(await twoDraftsOneId());

    expect(alert).toHaveTextContent(/damaged/i);
    expect(alert).toHaveTextContent(/two different drafts/i);
    expect(alert).toHaveTextContent(/Nothing on this device was changed/i);
    expect(alert).not.toHaveTextContent(/not an Arzi backup/i);
  });
});

describe('the import panel and a file this app is too old for', () => {
  it('asks for an app update and never blames the password', async () => {
    // Version 2 is this build's own form for a backup that holds case registers, so version 3 is the first it can't know.
    const alert = await importWith(fileOfVersion(3));

    expect(alert).toHaveTextContent(/newer version of Arzi/i);
    expect(alert).toHaveTextContent(/Update the app/i);
    expect(alert).not.toHaveTextContent(/password/i);
    expect(alert).not.toHaveTextContent(/not an Arzi backup/i);
  });
});
