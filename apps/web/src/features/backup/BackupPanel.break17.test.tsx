// Break-the-code pass (piece X2): what the import panel says about a file that is not
// the backup the advocate thinks it is. The errors below are the real ones decryptBackup
// throws for these files, so the panel is shown what the app actually produces.
// Invented data only; passwords are assembled at runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { decryptBackup } from '@arzi/core/backup';
import type { BackupPanelProps } from '../../contract';
import { BackupPanel } from './BackupPanel';

const PASSWORD = 'correct ' + 'horse 1';

const asBase64 = (bytes: readonly number[]): string => btoa(String.fromCharCode(...bytes));
const SALT = asBase64(new Array<number>(16).fill(1));
const IV = asBase64(new Array<number>(12).fill(2));

/** A well formed backup file of the given version number, holding bytes that are not a ciphertext. */
const fileOfVersion = (version: number): unknown => ({
  format: 'arzi-backup',
  version,
  kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 1000, salt: SALT },
  cipher: { name: 'AES-GCM', iv: IV },
  data: asBase64([1, 2, 3, 4]),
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

/** Renders the panel and imports one file whose decryption is done by the real decryptBackup. */
const importWith = async (contents: string): Promise<HTMLElement> => {
  const onImport = vi.fn(async (file: File) => {
    // The App's own path: the bytes are parsed, then decrypted.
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

describe('the import panel and a file it cannot open', () => {
  it('a file that is not an Arzi backup is named as that, not blamed on the password', async () => {
    // Input: a file whose bytes are valid JSON but not a backup ({}), with the correct password.
    // Result today: decryptBackup throws code bad_format, and the panel shows
    //   "The backup could not be imported. Check the file and the password."
    //   The guide's own sentence "That file is not an Arzi backup. Choose a backup file and try again."
    //   can never appear: importErrorMessage looks for the code 'invalid_backup', which no code throws
    //   (BackupErrorCode is bad_format, unsupported_version, wrong_password, weak_password).
    // Expected: the promised sentence, because the password was right and the file is the problem.
    const alert = await importWith('{}');
    expect(alert).toHaveTextContent(/not an Arzi backup/i);
  });

  it('a backup from a newer app does not tell the advocate to check the password', async () => {
    // Input: a backup file written by a newer version of the app (version 2), with the correct password.
    // Result today: decryptBackup throws code unsupported_version, and the panel shows
    //   "The backup could not be imported. Check the file and the password."
    //   The password is right and the file is sound: the app is too old. Nothing on screen says so,
    //   so the advocate re-checks a correct password and has no next step.
    // Expected: a sentence about the file being newer than this app (or at least not this one),
    //   never one that sends the advocate back to the password.
    const alert = await importWith(JSON.stringify(fileOfVersion(2)));
    expect(alert).not.toHaveTextContent(/check the file and the password/i);
  });
});
