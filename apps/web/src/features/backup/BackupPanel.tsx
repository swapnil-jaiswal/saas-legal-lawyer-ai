// Backup panel: password-protected export and import, plus the control that asks
// the browser to keep draft storage safe from cleanup.
import { useEffect, useId, useState } from 'react';
import type { FC } from 'react';
import type { BackupPanelProps } from '../../contract';

/** Shortest password the panel accepts. The backup is the only copy of the key, so
 *  a short one cannot be recovered by guessing. */
const MIN_PASSWORD_LENGTH = 10;

interface Download {
  url: string;
  fileName: string;
}

const errorCodeOf = (err: unknown): string | undefined => {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
};

const importErrorMessage = (err: unknown): string => {
  if (errorCodeOf(err) === 'wrong_password') {
    return 'Wrong password. Check the password and try again.';
  }
  if (errorCodeOf(err) === 'invalid_backup') {
    return 'That file is not an Arzi backup. Choose a backup file and try again.';
  }
  return 'The backup could not be imported. Check the file and the password.';
};

const pad = (value: number): string => String(value).padStart(2, '0');

/** Local date, so the file name matches the day the archivist actually exported. */
const dateStamp = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const releaseUrl = (url: string): void => {
  // jsdom and old browsers may not implement this; a leak here is harmless.
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* ignore */
  }
};

const describeImport = (result: { imported: number; conflictCopies: number }): string => {
  const drafts = `${result.imported} ${result.imported === 1 ? 'draft' : 'drafts'}`;
  const copies =
    result.conflictCopies > 0
      ? ` ${result.conflictCopies} ${result.conflictCopies === 1 ? 'conflict copy was' : 'conflict copies were'} kept as a separate draft.`
      : '';
  return `Imported ${drafts}.${copies}`;
};

const persistenceText = (persistence: BackupPanelProps['persistence']): string => {
  switch (persistence) {
    case 'granted':
      return 'Storage is protected. The browser will not clear your drafts to free space.';
    case 'denied':
      return 'The browser can clear your drafts when space runs low. Ask it to keep them, and export a backup now and then.';
    case 'unsupported':
      return 'This browser cannot protect storage from cleanup. Export a backup regularly.';
    case 'unknown':
      return 'The browser has not said yet whether it will keep your drafts. You can ask it to keep them.';
  }
};

const canRequest = (persistence: BackupPanelProps['persistence']): boolean =>
  persistence === 'denied' || persistence === 'unknown';

export const BackupPanel: FC<BackupPanelProps> = ({
  onExport,
  onImport,
  persistence,
  onRequestPersistence,
}: BackupPanelProps) => {
  const ids = {
    password: useId(),
    confirm: useId(),
    file: useId(),
    importPassword: useId(),
    persistenceHint: useId(),
  };

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [download, setDownload] = useState<Download | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  // True while the panel asks whether to add the chosen file's drafts. Nothing is read or written until the answer.
  const [asking, setAsking] = useState(false);

  // A new export replaces the old one; drop the stale object URL.
  useEffect(() => {
    if (!download) return;
    return () => releaseUrl(download.url);
  }, [download]);

  const handleExport = async (): Promise<void> => {
    setExportError(null);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setExportError(`Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (password !== confirm) {
      setExportError('The two passwords do not match.');
      return;
    }
    setExporting(true);
    try {
      const blob = await onExport(password);
      setDownload({ url: URL.createObjectURL(blob), fileName: `arzi-backup-${dateStamp()}.arzi.json` });
      setPassword('');
      setConfirm('');
    } catch {
      setExportError('The backup could not be prepared. Try again.');
    } finally {
      setExporting(false);
    }
  };

  const askBeforeImport = (): void => {
    setImportError(null);
    setImportNotice(null);
    setAsking(false);
    if (!file) {
      setImportError('Choose a backup file first.');
      return;
    }
    if (importPassword.length === 0) {
      setImportError('Enter the backup password.');
      return;
    }
    setAsking(true);
  };

  const handleImport = async (): Promise<void> => {
    setAsking(false);
    if (!file) return;
    setImporting(true);
    try {
      const result = await onImport(file, importPassword);
      setImportNotice(describeImport(result));
      setImportPassword('');
    } catch (err) {
      setImportError(importErrorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div>
      <section aria-labelledby={`${ids.password}-heading`}>
        <h2 id={`${ids.password}-heading`}>Export a backup</h2>
        <p>Save every draft to one encrypted file, so a cleared browser cannot lose your work.</p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleExport();
          }}
        >
          <p>
            <label htmlFor={ids.password}>Password</label>
            <input
              id={ids.password}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-describedby={`${ids.password}-hint`}
            />
            <span id={`${ids.password}-hint`}>At least {MIN_PASSWORD_LENGTH} characters.</span>
          </p>
          <p>
            <label htmlFor={ids.confirm}>Confirm password</label>
            <input
              id={ids.confirm}
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </p>
          <button type="submit" disabled={exporting}>
            Export backup
          </button>
        </form>

        {exportError ? <p role="alert">{exportError}</p> : null}
        {download ? (
          <p role="status">
            Your backup is ready.{' '}
            <a href={download.url} download={download.fileName}>
              Download backup
            </a>
          </p>
        ) : null}
        <p>Keep the password somewhere safe. Without it the file cannot be opened.</p>
      </section>

      <section aria-labelledby={`${ids.file}-heading`}>
        <h2 id={`${ids.file}-heading`}>Import a backup</h2>
        <p>
          You are asked before anything is added. A draft changed in both places is kept as a second
          copy, so no work is lost.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            askBeforeImport();
          }}
        >
          <p>
            <label htmlFor={ids.file}>Backup file</label>
            <input
              id={ids.file}
              type="file"
              accept=".json,application/json"
              disabled={importing}
              onChange={(event) => {
                // The question names one file, so another choice takes the question away.
                setAsking(false);
                setFile(event.target.files?.[0] ?? null);
              }}
            />
            {file ? <span>{file.name}</span> : null}
          </p>
          <p>
            <label htmlFor={ids.importPassword}>Backup password</label>
            <input
              id={ids.importPassword}
              type="password"
              autoComplete="off"
              value={importPassword}
              onChange={(event) => {
                setAsking(false);
                setImportPassword(event.target.value);
              }}
            />
          </p>
          <button type="submit" disabled={importing}>
            Import backup
          </button>
        </form>

        {asking && file ? (
          <div role="group" aria-labelledby={`${ids.file}-question`}>
            <p id={`${ids.file}-question`} role="status">
              Add the drafts in {file.name} to this device? A draft that is already here is updated when the
              backup holds a newer save of it. If both were changed, yours is kept as a second copy.
            </p>
            <button type="button" onClick={() => void handleImport()}>
              Yes, add these drafts
            </button>{' '}
            <button type="button" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        ) : null}
        {importError ? <p role="alert">{importError}</p> : null}
        {importNotice ? <p role="status">{importNotice}</p> : null}
      </section>

      <section aria-labelledby={`${ids.persistenceHint}-heading`}>
        <h2 id={`${ids.persistenceHint}-heading`}>Storage</h2>
        <p id={ids.persistenceHint}>{persistenceText(persistence)}</p>
        {canRequest(persistence) ? (
          <button type="button" onClick={onRequestPersistence}>
            Request persistent storage
          </button>
        ) : null}
      </section>
    </div>
  );
};
