// The note on the restore screen when a restored draft's saved date was not a real date: it names that draft and says
// the date was cleared, in English and in Hindi. Made-up names only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { BackupPanelProps } from '../../contract';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { BackupPanel } from './BackupPanel';

const PASSWORD = 'correct ' + 'horse 1';
const TITLE = 'Invented bad date draft';
const NOTE_KEY = 'backup.cleared_date_note';

const panel = (titles: string[]): BackupPanelProps => ({
  onExport: vi.fn(async () => new Blob(['{}'], { type: 'application/json' })),
  onImport: vi.fn(async () => ({ imported: 2, conflictCopies: 0, clearedDateTitles: titles })),
  persistence: 'granted',
  onRequestPersistence: vi.fn(),
});

const importFile = async (labels: { file: string; password: string; button: string; yes: string }) => {
  const file = new File(['{}'], 'backup.arzi.json', { type: 'application/json' });
  await userEvent.upload(screen.getByLabelText(labels.file), file);
  await userEvent.type(screen.getByLabelText(labels.password), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: labels.button }));
  await userEvent.click(await screen.findByRole('button', { name: labels.yes }));
};

const EN_LABELS = { file: 'Backup file', password: 'Backup password', button: 'Import backup', yes: 'Yes, add these drafts' };
const HI_LABELS = {
  file: translate('hi', 'backup.file_label'), password: translate('hi', 'backup.import_password_label'),
  button: translate('hi', 'backup.import_button'), yes: translate('hi', 'backup.import_yes'),
};

describe('the cleared date note on the restore screen', () => {
  it('names the draft whose date was cleared, in English', async () => {
    render(<BackupPanel {...panel([TITLE])} />);
    await importFile(EN_LABELS);
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(TITLE);
    expect(status).toHaveTextContent(translate('en', NOTE_KEY, { titles: `"${TITLE}"` }));
    expect(status).not.toHaveTextContent('{titles}');
  });

  it('shows the note in Hindi, with no English left', async () => {
    const view = renderHindi(<BackupPanel {...panel([TITLE])} />);
    await importFile(HI_LABELS);
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(TITLE);
    expect(status).toHaveTextContent(translate('hi', NOTE_KEY, { titles: `"${TITLE}"` }));
    expect(englishLeft(view.container, [TITLE, 'backup.arzi.json'])).toEqual([]);
    view.unmount();
  });

  it('says nothing when no date was cleared', async () => {
    const en = translate('en', NOTE_KEY, { titles: TITLE });
    const hi = translate('hi', NOTE_KEY, { titles: TITLE });
    expect(hi).not.toBe(en);
    expect(hi).toMatch(/[\u0900-\u097F]/);
    render(<BackupPanel {...panel([])} />);
    await importFile(EN_LABELS);
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Imported 2 drafts.');
    expect(status).not.toHaveTextContent('real date');
  });
});
