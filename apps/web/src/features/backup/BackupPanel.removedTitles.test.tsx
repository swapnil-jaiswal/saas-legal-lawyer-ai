// The import result says when a later deletion in the backup removed live drafts from this device: one plain sentence
// that names each of them, in English and in Hindi, in the warning style. Made-up names only; the password is
// assembled at runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { BackupPanelProps } from '../../contract';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { BackupPanel } from './BackupPanel';

const PASSWORD = 'correct ' + 'horse 1';
const TITLE_ONE = 'Invented live draft';
const TITLE_TWO = 'Invented second live draft';

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

const panel = (result: { imported: number; conflictCopies: number; removedTitles?: string[] }): BackupPanelProps => ({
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

describe('the removed-drafts sentence on the restore screen', () => {
  it('names one removed draft in English, in the warning style', async () => {
    render(<BackupPanel {...panel({ imported: 0, conflictCopies: 0, removedTitles: [TITLE_ONE] })} />);
    await importFile({
      file: 'Backup file', password: 'Backup password', button: 'Import backup', yes: 'Yes, add these drafts',
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(
      `1 draft was removed because the backup holds a later deletion of it: "${TITLE_ONE}".`,
    );
    expect(status).toHaveClass('callout--warn');
    expect(status).not.toHaveClass('callout--ok');
    expect(status).not.toHaveTextContent('{titles}');
  });

  it('names every removed draft in English when there are several', async () => {
    render(<BackupPanel {...panel({ imported: 0, conflictCopies: 0, removedTitles: [TITLE_ONE, TITLE_TWO] })} />);
    await importFile({
      file: 'Backup file', password: 'Backup password', button: 'Import backup', yes: 'Yes, add these drafts',
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(
      `2 drafts were removed because the backup holds later deletions of them: "${TITLE_ONE}" and "${TITLE_TWO}".`,
    );
    expect(status).toHaveClass('callout--warn');
  });

  it('shows the one-draft sentence in Hindi, with no English left', async () => {
    const view = renderHindi(<BackupPanel {...panel({ imported: 0, conflictCopies: 0, removedTitles: [TITLE_ONE] })} />);
    await importFile({
      file: translate('hi', 'backup.file_label'),
      password: translate('hi', 'backup.import_password_label'),
      button: translate('hi', 'backup.import_button'),
      yes: translate('hi', 'backup.import_yes'),
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(translate('hi', 'backup.removed_one', { count: 1, titles: `"${TITLE_ONE}"` }));
    expect(status).toHaveTextContent(TITLE_ONE);
    expect(status).toHaveClass('callout--warn');
    expect(englishLeft(view.container, [TITLE_ONE, 'backup.arzi.json'])).toEqual([]);
    view.unmount();
  });

  it('shows the several-drafts sentence in Hindi, with no English left', async () => {
    const view = renderHindi(<BackupPanel {...panel({ imported: 0, conflictCopies: 0, removedTitles: [TITLE_ONE, TITLE_TWO] })} />);
    await importFile({
      file: translate('hi', 'backup.file_label'),
      password: translate('hi', 'backup.import_password_label'),
      button: translate('hi', 'backup.import_button'),
      yes: translate('hi', 'backup.import_yes'),
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(translate('hi', 'backup.removed_many', {
      count: 2,
      titles: `"${TITLE_ONE}" और "${TITLE_TWO}"`,
    }));
    expect(englishLeft(view.container, [TITLE_ONE, TITLE_TWO, 'backup.arzi.json'])).toEqual([]);
    view.unmount();
  });

  it('says nothing about removal, and keeps the ok style, when no draft was removed', async () => {
    render(<BackupPanel {...panel({ imported: 1, conflictCopies: 0 })} />);
    await importFile({
      file: 'Backup file', password: 'Backup password', button: 'Import backup', yes: 'Yes, add these drafts',
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Imported 1 draft.');
    expect(status).not.toHaveTextContent('removed');
    expect(status).toHaveClass('callout--ok');
  });
});
