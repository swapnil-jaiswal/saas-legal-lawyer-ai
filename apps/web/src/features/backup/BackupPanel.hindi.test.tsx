// U10-BACKUP: the backup panel read in Hindi. Every word it shows comes from the catalogue, the values it hands back
// are exactly the ones the English screen hands back, and a change of the interface language keeps what was typed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DAMAGED_FILE } from '@arzi/core/backup';
import { translate } from '@arzi/core/i18n';
import type { BackupPanelProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { BackupPanel } from './BackupPanel';

const hi = (key: string, params?: Readonly<Record<string, string | number>>) => translate('hi', key, params);
const en = (key: string) => translate('en', key);

const PASSWORD = 'correct horse 1';
// Made-up file name: the test's own data, never translated.
const BACKUP_FILE = 'backup.arzi.json';
// Signs that stay as they are in both languages.
const SIGNS = ['Arzi', BACKUP_FILE];

const props = (over: Partial<BackupPanelProps> = {}): BackupPanelProps => ({
  onExport: vi.fn(async () => new Blob(['{}'], { type: 'application/json' })),
  onImport: vi.fn(async () => ({ imported: 2, conflictCopies: 0 })),
  persistence: 'granted',
  onRequestPersistence: vi.fn(),
  ...over,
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

const typeExport = async (password: string, confirm: string) => {
  await userEvent.type(screen.getByLabelText(hi('backup.password_label')), password);
  await userEvent.type(screen.getByLabelText(hi('backup.confirm_password_label')), confirm);
  await userEvent.click(screen.getByRole('button', { name: hi('backup.export_button') }));
};

const typeImport = async (file: File, password: string) => {
  await userEvent.upload(screen.getByLabelText(hi('backup.file_label')), file);
  await userEvent.type(screen.getByLabelText(hi('backup.import_password_label')), password);
  await userEvent.click(screen.getByRole('button', { name: hi('backup.import_button') }));
  // Nothing is added before the yes.
  await userEvent.click(await screen.findByRole('button', { name: hi('backup.import_yes') }));
};

describe('BackupPanel in Hindi', () => {
  it('has no English left in any of the four storage states', () => {
    for (const persistence of ['granted', 'denied', 'unsupported', 'unknown'] as const) {
      const view = renderHindi(<BackupPanel {...props({ persistence })} />);
      expect(englishLeft(view.container, SIGNS)).toEqual([]);
      expect(screen.getByText(hi(`backup.storage_${persistence}`))).toBeInTheDocument();
      view.unmount();
    }
  });

  it('asks for persistent storage in Hindi when the browser is denied', async () => {
    const onRequestPersistence = vi.fn();
    renderHindi(<BackupPanel {...props({ persistence: 'denied', onRequestPersistence })} />);
    await userEvent.click(screen.getByRole('button', { name: hi('backup.request_storage_button') }));
    expect(onRequestPersistence).toHaveBeenCalledTimes(1);
  });

  it('says a too-short password in Hindi and leaves no English', async () => {
    const p = props();
    const view = renderHindi(<BackupPanel {...p} />);
    await typeExport('abcdefghi', 'abcdefghi');
    expect(screen.getByRole('alert')).toHaveTextContent(hi('backup.error_password_short_many', { count: 10 }));
    expect(p.onExport).not.toHaveBeenCalled();
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
  });

  it('says two passwords differ in Hindi', async () => {
    const p = props();
    const view = renderHindi(<BackupPanel {...p} />);
    await typeExport(PASSWORD, 'correct horse 2');
    expect(screen.getByRole('alert')).toHaveTextContent(hi('backup.error_password_mismatch'));
    expect(p.onExport).not.toHaveBeenCalled();
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
  });

  it('says a failed export in Hindi', async () => {
    const p = props({ onExport: vi.fn(async () => Promise.reject(new Error('no room'))) });
    const view = renderHindi(<BackupPanel {...p} />);
    await typeExport(PASSWORD, PASSWORD);
    expect(await screen.findByRole('alert')).toHaveTextContent(hi('backup.error_export_failed'));
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
  });

  it('offers the finished backup and its download in Hindi', async () => {
    const view = renderHindi(<BackupPanel {...props()} />);
    await typeExport(PASSWORD, PASSWORD);
    expect(await screen.findByRole('link', { name: hi('backup.download_link') })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(hi('backup.export_ready').replace('.', '\\.')))).toBeInTheDocument();
    expect(englishLeft(view.container, SIGNS)).toEqual([]);
  });

  it('reports a one-draft import and a many-draft import in Hindi', async () => {
    const file = new File(['{}'], BACKUP_FILE, { type: 'application/json' });
    const one = renderHindi(<BackupPanel {...props({ onImport: vi.fn(async () => ({ imported: 1, conflictCopies: 0 })) })} />);
    await typeImport(file, PASSWORD);
    expect(await screen.findByRole('status')).toHaveTextContent(hi('backup.imported_one', { count: 1 }));
    expect(englishLeft(one.container, SIGNS)).toEqual([]);
    one.unmount();

    const many = renderHindi(<BackupPanel {...props({ onImport: vi.fn(async () => ({ imported: 2, conflictCopies: 0 })) })} />);
    await typeImport(file, PASSWORD);
    expect(await screen.findByRole('status')).toHaveTextContent(hi('backup.imported_many', { count: 2 }));
    expect(englishLeft(many.container, SIGNS)).toEqual([]);
    many.unmount();
  });

  it('reports a kept conflict copy in Hindi, one and many', async () => {
    const file = new File(['{}'], BACKUP_FILE, { type: 'application/json' });
    const one = renderHindi(<BackupPanel {...props({ onImport: vi.fn(async () => ({ imported: 2, conflictCopies: 1 })) })} />);
    await typeImport(file, PASSWORD);
    expect(await screen.findByRole('status')).toHaveTextContent(hi('backup.conflict_one', { count: 1 }));
    expect(englishLeft(one.container, SIGNS)).toEqual([]);
    one.unmount();

    const many = renderHindi(<BackupPanel {...props({ onImport: vi.fn(async () => ({ imported: 2, conflictCopies: 3 })) })} />);
    await typeImport(file, PASSWORD);
    expect(await screen.findByRole('status')).toHaveTextContent(hi('backup.conflict_many', { count: 3 }));
    expect(englishLeft(many.container, SIGNS)).toEqual([]);
  });

  it('says every import refusal in Hindi', async () => {
    const file = new File(['{}'], BACKUP_FILE, { type: 'application/json' });
    const cases = [
      { error: null, said: 'backup.error_no_file', act: async () => {} },
      {
        error: null,
        said: 'backup.error_no_password',
        act: async () => userEvent.upload(screen.getByLabelText(hi('backup.file_label')), file),
      },
      {
        error: 'wrong_password',
        said: 'backup.error_wrong_password',
        act: async () => typeImport(file, 'correct horse 9'),
      },
      {
        error: 'invalid_backup',
        said: 'backup.error_invalid_backup',
        act: async () => typeImport(file, PASSWORD),
      },
      {
        error: 'bad_format',
        reason: DAMAGED_FILE,
        said: 'backup.error_damaged_backup',
        act: async () => typeImport(file, PASSWORD),
      },
      {
        error: 'other',
        said: 'backup.error_import_failed',
        act: async () => typeImport(file, PASSWORD),
      },
    ];

    for (const { error, reason, said, act } of cases as readonly { error: string | null; reason?: string; said: string; act: () => Promise<void> }[]) {
      const onImport = vi.fn(async () => {
        if (error === null) return { imported: 0, conflictCopies: 0 };
        throw Object.assign(new Error('invented'), { code: error, ...(reason === undefined ? {} : { reason }) });
      });
      const view = renderHindi(<BackupPanel {...props({ onImport })} />);
      if (error === null) {
        await act();
        await userEvent.click(screen.getByRole('button', { name: hi('backup.import_button') }));
      } else {
        await act();
      }
      expect(await screen.findByRole('alert')).toHaveTextContent(hi(said));
      expect(englishLeft(view.container, SIGNS)).toEqual([]);
      view.unmount();
    }
  });

  it('hands back the same values in Hindi as in English', async () => {
    const file = new File(['{}'], BACKUP_FILE, { type: 'application/json' });
    const blob = async () => new Blob(['{}'], { type: 'application/json' });
    const imported = async () => ({ imported: 2, conflictCopies: 0 });
    const englishExport = vi.fn(blob);
    const englishImport = vi.fn(imported);
    const hindiExport = vi.fn(blob);
    const hindiImport = vi.fn(imported);

    const englishView = render(
      <BackupPanel onExport={englishExport} onImport={englishImport} persistence="granted" onRequestPersistence={vi.fn()} />,
    );
    await userEvent.type(screen.getByLabelText(en('backup.password_label')), PASSWORD);
    await userEvent.type(screen.getByLabelText(en('backup.confirm_password_label')), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: en('backup.export_button') }));
    await screen.findByRole('link', { name: en('backup.download_link') });
    await userEvent.upload(screen.getByLabelText(en('backup.file_label')), file);
    await userEvent.type(screen.getByLabelText(en('backup.import_password_label')), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: en('backup.import_button') }));
    expect(englishImport).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: en('backup.import_yes') }));
    await screen.findByText(en('backup.imported_many').replace('{count}', '2'));
    englishView.unmount();

    const hindiView = renderHindi(
      <BackupPanel onExport={hindiExport} onImport={hindiImport} persistence="granted" onRequestPersistence={vi.fn()} />,
    );
    await typeExport(PASSWORD, PASSWORD);
    await screen.findByRole('link', { name: hi('backup.download_link') });
    await typeImport(file, PASSWORD);
    await screen.findByText(hi('backup.imported_many', { count: 2 }));
    hindiView.unmount();

    expect(englishExport).toHaveBeenCalledWith(PASSWORD);
    expect(hindiExport.mock.calls).toEqual(englishExport.mock.calls);
    expect(englishImport).toHaveBeenCalledWith(file, PASSWORD);
    expect(hindiImport.mock.calls).toEqual(englishImport.mock.calls);
  });

  it('keeps a typed password when the language changes', async () => {
    const p = props();
    const view = render(<UiLangProvider value="hi"><BackupPanel {...p} /></UiLangProvider>);
    await userEvent.type(screen.getByLabelText(hi('backup.password_label')), PASSWORD);
    await userEvent.type(screen.getByLabelText(hi('backup.confirm_password_label')), PASSWORD);

    view.rerender(<UiLangProvider value="en"><BackupPanel {...p} /></UiLangProvider>);
    await waitFor(() => expect(screen.getByLabelText(en('backup.password_label'))).toHaveValue(PASSWORD));
    expect(screen.getByLabelText(en('backup.confirm_password_label'))).toHaveValue(PASSWORD);
    expect(screen.queryByText(hi('backup.export_heading'))).toBeNull();
    expect(screen.getByRole('button', { name: en('backup.export_button') })).toBeInTheDocument();
  });
});
