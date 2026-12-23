// The backup names the damaged drafts it leaves out, says when it could not check and drops the last file's sentences
// when the next export fails. Made-up names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BackupPanel } from './BackupPanel';

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

const onImport = vi.fn(async () => ({ imported: 0, conflictCopies: 0 }));
const onPersist = vi.fn();
const press = async () => {
  await userEvent.type(screen.getByLabelText('Password'), 'correct horse 1');
  await userEvent.type(screen.getByLabelText('Confirm password'), 'correct horse 1');
  await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
};
const onExport = vi.fn(async () => new Blob(['{}']));
const panel = (count: number | null, titles?: (string | null)[]) => <BackupPanel onExport={onExport} unreadableInFile={count}
  unreadableTitles={titles} onImport={onImport} persistence="granted" onRequestPersistence={onPersist} />;

describe('BackupPanel and the damaged drafts', () => {
  it('names the drafts that are not in the file', async () => {
    render(panel(2, ['Invented damaged', null]));
    await press();
    expect(await screen.findByText('Not in this file: "Invented damaged" and a draft with no name.')).toBeInTheDocument();
  });

  it('says when it could not check', async () => {
    render(panel(null));
    await press();
    expect(await screen.findByText("Arzi couldn't check for damaged drafts on this device.")).toBeInTheDocument();
  });

  it('clears the sentences of the last export when the next one fails', async () => {
    render(panel(1, ['Invented damaged']));
    await press();
    await screen.findByRole('link', { name: 'Download backup' });
    onExport.mockRejectedValueOnce(new Error('full'));
    await press();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Download backup' })).toBeNull();
    expect(screen.queryByText(/not in this file|Not in this file/)).toBeNull();
  });
});
