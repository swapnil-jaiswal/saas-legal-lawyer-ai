// The note on the restore screen when a restored draft had no saved paper size: it names every such draft and
// says where the size can be changed, in English and in Hindi. Made-up names only; the password is assembled at
// runtime.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { BackupPanelProps } from '../../contract';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { BackupPanel } from './BackupPanel';

const PASSWORD = 'correct ' + 'horse 1';
const TITLE_ONE = 'Invented old petition';
const TITLE_TWO = 'Invented second old petition';
const NOTE_KEY = 'backup.default_paper_note';

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

const panel = (result: { imported: number; conflictCopies: number; defaultPaperTitles?: string[] }): BackupPanelProps => ({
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

describe('the default paper note on the restore screen', () => {
  it('names every draft that got A4 and says where to change it, in English', async () => {
    render(<BackupPanel {...panel({ imported: 2, conflictCopies: 0, defaultPaperTitles: [TITLE_ONE, TITLE_TWO] })} />);
    await importFile({
      file: 'Backup file', password: 'Backup password', button: 'Import backup', yes: 'Yes, add these drafts',
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(TITLE_ONE);
    expect(status).toHaveTextContent(TITLE_TWO);
    expect(status).toHaveTextContent('A4');
    expect(status).toHaveTextContent('Check and download');
    expect(status).toHaveTextContent(/change/i);
    expect(status).not.toHaveTextContent('{titles}');
  });

  it('shows the same note in Hindi, with no English left', async () => {
    const view = renderHindi(
      <BackupPanel {...panel({ imported: 2, conflictCopies: 0, defaultPaperTitles: [TITLE_ONE, TITLE_TWO] })} />,
    );
    await importFile({
      file: translate('hi', 'backup.file_label'),
      password: translate('hi', 'backup.import_password_label'),
      button: translate('hi', 'backup.import_button'),
      yes: translate('hi', 'backup.import_yes'),
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(TITLE_ONE);
    expect(status).toHaveTextContent(TITLE_TWO);
    expect(status).toHaveTextContent(translate('hi', NOTE_KEY, {
      titles: `"${TITLE_ONE}" और "${TITLE_TWO}"`,
    }));
    expect(status).toHaveTextContent('जाँच और डाउनलोड');
    expect(status).toHaveTextContent('A4');
    expect(status).not.toHaveTextContent('Check and download');
    expect(englishLeft(view.container, [TITLE_ONE, TITLE_TWO, 'backup.arzi.json'])).toEqual([]);
    view.unmount();
  });

  it('has the note in both languages in the catalogue and says nothing when no draft needed A4', async () => {
    const en = translate('en', NOTE_KEY, { titles: TITLE_ONE });
    const hi = translate('hi', NOTE_KEY, { titles: TITLE_ONE });
    expect(en).toContain(TITLE_ONE);
    expect(en).toContain('A4');
    expect(en).toContain('Check and download');
    expect(hi).toContain(TITLE_ONE);
    expect(hi).toContain('A4');
    expect(hi).toContain('जाँच और डाउनलोड');
    expect(hi).not.toBe(en);
    expect(hi).toMatch(/[\u0900-\u097F]/);

    render(<BackupPanel {...panel({ imported: 1, conflictCopies: 0 })} />);
    await importFile({
      file: 'Backup file', password: 'Backup password', button: 'Import backup', yes: 'Yes, add these drafts',
    });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Imported 1 draft.');
    expect(status).not.toHaveTextContent('Check and download');
    expect(status).not.toHaveTextContent('A4');
  });
});
