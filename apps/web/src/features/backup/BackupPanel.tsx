// Backup panel: password-protected export and import, plus the control that asks
// the browser to keep draft storage safe from cleanup.
import { useEffect, useId, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import { DAMAGED_FILE, DUPLICATE_DRAFT_ID } from '@arzi/core/backup';
import { indiaDay } from '@arzi/core/indiaTime';
import type { BackupPanelProps } from '../../contract';
import { useT } from '../../i18n/language';
import type { T } from '../../contractNext';
import { Icon } from '../../ui/Icon';
import { FileButton } from '../../ui/FileButton';

/** One section of the panel: a card with even padding. */
const sectionStyle: CSSProperties = { padding: 16, maxWidth: '100%', boxSizing: 'border-box', margin: '0 0 16px' };
/** A section heading with its icon on the same line. */
/** A label stands above its box and a hint under it, so neither touches the edge of the box. */
const labelStyle: CSSProperties = { display: 'block', marginBottom: 4, fontWeight: 600 };
const hintStyle: CSSProperties = { display: 'block', marginTop: 4, fontSize: 14 };

const headingStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6 };
/** A button with an icon beside its words. */
const buttonStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6 };

/** Shortest password the panel accepts. The backup is the only copy of the key, so
 *  a short one cannot be recovered by guessing. */
const MIN_PASSWORD_LENGTH = 10;

interface Download {
  url: string;
  fileName: string;
}

/** A sentence the panel is showing, kept as a key and its numbers so a change of the language re-reads it. */
interface Words {
  key: string;
  params?: Readonly<Record<string, string | number>>;
}

/** A count decides which of two whole sentences is used, so the number agrees with the noun. */
const oneOrMany = (count: number, one: string, many: string): Words => ({
  key: count === 1 ? one : many,
  params: { count },
});

const say = (words: Words, t: T): string => t(words.key, words.params);

const errorCodeOf = (err: unknown): string | undefined => {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
};

const reasonOf = (err: unknown): string | undefined => {
  if (typeof err === 'object' && err !== null && 'reason' in err) {
    const reason = (err as { reason?: unknown }).reason;
    return typeof reason === 'string' ? reason : undefined;
  }
  return undefined;
};

/** The titles of the drafts a damaged file marks as one, as the error carries them. */
const titlesOf = (err: unknown): string[] => {
  if (typeof err !== 'object' || err === null || !('titles' in err)) return [];
  const titles = (err as { titles?: unknown }).titles;
  return Array.isArray(titles) ? titles.filter((title): title is string => typeof title === 'string') : [];
};

/** The titles in the sentence, quoted as the advocate's own words, or named as a draft that has no name. */
const namedTitles = (titles: readonly string[], t: T): string => {
  const named = titles.map((title) => (title.trim() === '' ? t('backup.draft_without_title') : `"${title.trim()}"`));
  return (named.length === 0 ? [t('backup.draft_without_title')] : named).join(t('backup.titles_and'));
};

const importErrorMessage = (err: unknown, t: T): Words => {
  switch (errorCodeOf(err)) {
    case 'wrong_password':
      return { key: 'backup.error_wrong_password' };
    case 'unsupported_version':
      // The file and the password are sound: this app is older than the file.
      return { key: 'backup.error_newer_version' };
    case 'bad_format':
    case 'invalid_backup':
      // Two different drafts under one id is a damaged file of its own kind, and the screen says so, naming them.
      if (reasonOf(err) === DUPLICATE_DRAFT_ID) {
        return { key: 'backup.error_duplicate_drafts', params: { titles: namedTitles(titlesOf(err), t) } };
      }
      // A file that starts as an Arzi backup but is cut off or damaged inside is named as that, not as a foreign file.
      return reasonOf(err) === DAMAGED_FILE
        ? { key: 'backup.error_damaged_backup' }
        : { key: 'backup.error_invalid_backup' };
    default:
      return { key: 'backup.error_import_failed' };
  }
};

/** Indian date, so the file name matches the day the advocate exported it, whatever clock the machine keeps. */
export const dateStamp = (now: Date | number = Date.now()): string => indiaDay(now);

const releaseUrl = (url: string): void => {
  // jsdom and old browsers may not implement this; a leak here is harmless.
  try {
    URL.revokeObjectURL(url);
  } catch {
    /* ignore */
  }
};

/** One plain note when restored drafts had no saved paper size, naming each of them. */
const defaultPaperNote = (
  result: { defaultPaperTitles?: readonly string[] },
  t: T,
): string | null => {
  const titles = result.defaultPaperTitles;
  if (titles === undefined || titles.length === 0) return null;
  return t('backup.default_paper_note', { titles: namedTitles(titles, t) });
};

/** One plain note when a restored draft had a date that was not a real date, naming each such draft. */
const clearedDateNote = (
  result: { clearedDateTitles?: readonly string[] },
  t: T,
): string | null => {
  const titles = result.clearedDateTitles;
  if (titles === undefined || titles.length === 0) return null;
  return t('backup.cleared_date_note', { titles: namedTitles(titles, t) });
};

/** One plain sentence when a later deletion in the backup removed live drafts from this device, naming each of them. */
const removedNote = (
  result: { removedTitles?: readonly string[] },
  t: T,
): string | null => {
  const titles = result.removedTitles;
  if (titles === undefined || titles.length === 0) return null;
  const key = titles.length === 1 ? 'backup.removed_one' : 'backup.removed_many';
  return t(key, { count: titles.length, titles: namedTitles(titles, t) });
};

/**
 * Two complete sentences: how many drafts came in, and the copy kept because both places differ.
 */
const describeImport = (result: { imported: number; conflictCopies: number }, t: T): string => {
  const imported = say(oneOrMany(result.imported, 'backup.imported_one', 'backup.imported_many'), t);
  if (result.conflictCopies <= 0) return imported;
  const copies = say(oneOrMany(result.conflictCopies, 'backup.conflict_one', 'backup.conflict_many'), t);
  return `${imported} ${copies}`;
};

const persistenceText = (persistence: BackupPanelProps['persistence'], t: T): string => {
  switch (persistence) {
    case 'granted':
      return t('backup.storage_granted');
    case 'denied':
      return t('backup.storage_denied');
    case 'unsupported':
      return t('backup.storage_unsupported');
    case 'unknown':
      return t('backup.storage_unknown');
  }
};

const canRequest = (persistence: BackupPanelProps['persistence']): boolean =>
  persistence === 'denied' || persistence === 'unknown';

export const BackupPanel: FC<BackupPanelProps> = ({
  onExport,
  unreadableInFile,
  unreadableTitles,
  onImport,
  persistence,
  onRequestPersistence,
}: BackupPanelProps) => {
  const t = useT();
  const ids = {
    password: useId(),
    confirm: useId(),
    file: useId(),
    importPassword: useId(),
    persistenceHint: useId(),
  };

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [exportError, setExportError] = useState<Words | null>(null);
  const [exporting, setExporting] = useState(false);
  const [download, setDownload] = useState<Download | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [importError, setImportError] = useState<Words | null>(null);
  const [importNotice, setImportNotice] = useState<{
    imported: number; conflictCopies: number; failed?: number; defaultPaperTitles?: string[]; clearedDateTitles?: string[]; removedTitles?: string[]; deletedStored?: number;
  } | null>(null);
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
    // An earlier file is no longer this export's offer: its sentence and the unreadable notes beside it would read
    // as this attempt's, and its password is gone from the screen.
    setDownload(null);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setExportError(
        oneOrMany(MIN_PASSWORD_LENGTH, 'backup.error_password_short_one', 'backup.error_password_short_many'),
      );
      return;
    }
    if (password !== confirm) {
      setExportError({ key: 'backup.error_password_mismatch' });
      return;
    }
    setExporting(true);
    try {
      const blob = await onExport(password);
      setDownload({ url: URL.createObjectURL(blob), fileName: `arzi-backup-${dateStamp()}.arzi.json` });
      setPassword('');
      setConfirm('');
    } catch {
      // The last file's sentences would read as this export's.
      setDownload(null);
      setExportError({ key: 'backup.error_export_failed' });
    } finally {
      setExporting(false);
    }
  };

  const askBeforeImport = (): void => {
    setImportError(null);
    setImportNotice(null);
    setAsking(false);
    if (!file) {
      setImportError({ key: 'backup.error_no_file' });
      return;
    }
    if (importPassword.length === 0) {
      setImportError({ key: 'backup.error_no_password' });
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
      setImportNotice(result);
      setImportPassword('');
    } catch (err) {
      setImportError(importErrorMessage(err, t));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div>
      <section className="card" style={sectionStyle} aria-labelledby={`${ids.password}-heading`}>
        <h2 id={`${ids.password}-heading`} className="section-title" style={headingStyle}>
          <Icon name="archive" size={18} />
          {t('backup.export_heading')}
        </h2>
        <p className="muted">{t('backup.export_intro')}</p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleExport();
          }}
        >
          <p>
            <label htmlFor={ids.password} style={labelStyle}>{t('backup.password_label')}</label>
            <input
              id={ids.password}
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-describedby={`${ids.password}-hint`}
            />
            <span id={`${ids.password}-hint`} className="muted" style={hintStyle}>
              {say(oneOrMany(MIN_PASSWORD_LENGTH, 'backup.password_hint_one', 'backup.password_hint_many'), t)}
            </span>
          </p>
          <p>
            <label htmlFor={ids.confirm} style={labelStyle}>{t('backup.confirm_password_label')}</label>
            <input
              id={ids.confirm}
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </p>
          <button type="submit" className="btn-primary" disabled={exporting} style={buttonStyle}>
            <Icon name="download" size={18} />
            {t('backup.export_button')}
          </button>
        </form>

        {exportError ? (
          <p role="alert" className="callout callout--danger">
            {say(exportError, t)}
          </p>
        ) : null}
        {download ? (
          <p role="status" className="callout callout--info">
            {t('backup.export_ready')}{' '}
            <a href={download.url} download={download.fileName}>
              {t('backup.download_link')}
            </a>
          </p>
        ) : null}
        {download && (unreadableInFile ?? 0) > 0 ? (
          <p role="status" className="callout callout--info">
            {say(oneOrMany(unreadableInFile ?? 0, 'backup.unreadable_one', 'backup.unreadable_many'), t)}
          </p>
        ) : null}
        {download && (unreadableTitles?.length ?? 0) > 0 ? (
          <p role="status" className="callout callout--info" style={{ overflowWrap: 'anywhere' }}>
            {t('backup.unreadable_named', { titles: namedTitles((unreadableTitles ?? []).map((title) => title ?? ''), t) })}
          </p>
        ) : null}
        {download && unreadableInFile === null ? (
          <p role="status" className="callout callout--info">{t('backup.unreadable_unknown')}</p>
        ) : null}
        <p className="muted">{t('backup.keep_password_note')}</p>
      </section>

      <section className="card" style={sectionStyle} aria-labelledby={`${ids.file}-heading`}>
        <h2 id={`${ids.file}-heading`} className="section-title" style={headingStyle}>
          <Icon name="upload" size={18} />
          {t('backup.import_heading')}
        </h2>
        <p className="muted">{t('backup.import_intro')}</p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            askBeforeImport();
          }}
        >
          <p>
            <FileButton
              id={ids.file}
              label={t('backup.file_label')}
              chosen={file ? file.name : t('design_h.file.none')}
              accept=".json,application/json"
              disabled={importing}
              onChange={(event) => {
                // The question names one file, so another choice takes the question away. An earlier
                // result or error belonged to the earlier file and would read as this one's.
                setAsking(false);
                setImportError(null);
                setImportNotice(null);
                setFile(event.target.files?.[0] ?? null);
              }}
            />
          </p>
          <p>
            <label htmlFor={ids.importPassword} style={labelStyle}>{t('backup.import_password_label')}</label>
            <input
              id={ids.importPassword}
              type="password"
              autoComplete="off"
              value={importPassword}
              onChange={(event) => {
                setAsking(false);
                setImportError(null);
                setImportNotice(null);
                setImportPassword(event.target.value);
              }}
            />
          </p>
          <button type="submit" className="btn-primary" disabled={importing} style={buttonStyle}>
            <Icon name="upload" size={18} />
            {t('backup.import_button')}
          </button>
        </form>

        {asking && file ? (
          <div role="group" aria-labelledby={`${ids.file}-question`}>
            <p id={`${ids.file}-question`} role="status">
              {t('backup.import_question', { file: file.name })}
            </p>
            <button type="button" onClick={() => void handleImport()}>
              {t('backup.import_yes')}
            </button>{' '}
            <button type="button" onClick={() => setAsking(false)}>
              {t('backup.import_cancel')}
            </button>
          </div>
        ) : null}
        {importError ? (
          <p role="alert" className="callout callout--danger">
            {say(importError, t)}
          </p>
        ) : null}
        {importNotice ? (
          <p role="status" className={importNotice.failed || (importNotice.removedTitles?.length ?? 0) > 0 ? 'callout callout--warn' : 'callout callout--ok'}>
            {describeImport(importNotice, t)}
            {(() => {
              const note = defaultPaperNote(importNotice, t);
              return note === null ? null : ` ${note}`;
            })()}
            {(() => {
              const note = clearedDateNote(importNotice, t);
              return note === null ? null : ` ${note}`;
            })()}
            {(() => {
              const note = removedNote(importNotice, t);
              return note === null ? null : ` ${note}`;
            })()}
          </p>
        ) : null}
        {importNotice && importNotice.imported === 0 && importNotice.conflictCopies === 0 && !importNotice.failed
          && (importNotice.removedTitles?.length ?? 0) === 0 && (importNotice.deletedStored ?? 0) === 0 ? (
          // A count of nought alone does not say what became of the words on this device.
          <p role="status" className="callout callout--info">{t('backup.nothing_changed')}</p>
        ) : null}
        {importNotice?.failed ? (
          // Shown here as well as on the page, so it stays with the import result and a page notice cannot hide it.
          <p role="alert" className="callout callout--danger">
            {t('workspace.app.part_of_backup_lost')}
          </p>
        ) : null}
      </section>

      <section className="card" style={sectionStyle} aria-labelledby={`${ids.persistenceHint}-heading`}>
        <h2 id={`${ids.persistenceHint}-heading`} className="section-title" style={headingStyle}>
          <Icon name="shield-check" size={18} />
          {t('backup.storage_heading')}
        </h2>
        <p id={ids.persistenceHint}>{persistenceText(persistence, t)}</p>
        {canRequest(persistence) ? (
          <button type="button" onClick={onRequestPersistence}>
            {t('backup.request_storage_button')}
          </button>
        ) : null}
      </section>
    </div>
  );
};
