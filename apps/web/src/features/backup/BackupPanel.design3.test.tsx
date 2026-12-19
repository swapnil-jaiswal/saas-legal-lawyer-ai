// Design stage 3 piece H, decision 17: the backup file picker is ui/FileButton with catalogue words, so a Hindi
// screen shows no English "Choose File". The chosen file and the "No file chosen" words both come from the catalogue.
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { BackupPanelProps } from '../../contract';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { BackupPanel } from './BackupPanel';

const hi = (key: string) => translate('hi', key);
const FILE = 'invented-backup.arzi.json';

const props = (over: Partial<BackupPanelProps> = {}): BackupPanelProps => ({
  onExport: vi.fn(async () => new Blob(['{}'], { type: 'application/json' })),
  onImport: vi.fn(async () => ({ imported: 1, conflictCopies: 0 })),
  persistence: 'granted',
  onRequestPersistence: vi.fn(),
  ...over,
});

describe('BackupPanel file button', () => {
  it('uses catalogue words for the picker, and says no file is chosen in Hindi', () => {
    const view = renderHindi(<BackupPanel {...props()} />);
    const picker = screen.getByLabelText(hi('backup.file_label'));
    expect(picker).toHaveAttribute('type', 'file');
    expect(view.container.querySelector('.file-button__label')?.textContent).toBe(hi('backup.file_label'));
    expect(screen.getByText(hi('design_h.file.none'))).toBeInTheDocument();
    expect(screen.queryByText(/choose file/i)).toBeNull();
    expect(englishLeft(view.container, ['Arzi'])).toEqual([]);
  });

  it('shows the chosen file name and still hands the file to the import handler', async () => {
    const onImport = vi.fn(async () => ({ imported: 1, conflictCopies: 0 }));
    renderHindi(<BackupPanel {...props({ onImport })} />);
    const file = new File(['{}'], FILE, { type: 'application/json' });
    await userEvent.upload(screen.getByLabelText(hi('backup.file_label')), file);
    expect(screen.getByText(FILE)).toBeInTheDocument();
    expect(screen.queryByText(hi('design_h.file.none'))).toBeNull();
    await userEvent.type(screen.getByLabelText(hi('backup.import_password_label')), 'correct horse 1');
    await userEvent.click(screen.getByRole('button', { name: hi('backup.import_button') }));
    await userEvent.click(await screen.findByRole('button', { name: hi('backup.import_yes') }));
    expect(onImport).toHaveBeenCalledWith(file, 'correct horse 1');
  });
});
