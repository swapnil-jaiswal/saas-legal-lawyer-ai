// The damaged drafts above the list: each is saved as a text file with its words, and can be put out of sight only
// after that. Made-up names only.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DraftsSearch } from './DraftsSearch';
import { clearDamagedSaved } from './DamagedDrafts';

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let files: Array<{ name: string; blob: Blob }> = [];
let blobs: Blob[] = [];
beforeEach(() => {
  clearDamagedSaved();
  files = [];
  blobs = [];
  URL.createObjectURL = vi.fn((blob: Blob) => { blobs.push(blob); return 'blob:fake'; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: blobs[blobs.length - 1] as Blob });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

const record = { meta: { id: '', title: 'Invented damaged' }, body: { parties: [{ id: 'party-9', name: 'Invented Person' }], bareFacts: 'newest words' } };
const one = { key: 'unreadable:d1', title: 'Invented damaged', updatedAt: '2026-12-05T10:00:00.000Z', record };
const two = { key: 'd2', title: null, updatedAt: null, record: {} };
const onKeep = vi.fn(async () => true);
const props = { today: '2026-12-12' as never, store: null, onOpen: vi.fn(), onUpdateMeta: vi.fn(async () => true), statuses: [], drafts: [] };
const textOf = (blob: Blob): Promise<string> => new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.readAsText(blob);
});

describe('the damaged drafts above the list', () => {
  it('saves the words under their field names and then offers to stop showing it', async () => {
    render(<DraftsSearch {...props} damaged={[one, two]} onKeepDamaged={onKeep} />);
    expect(screen.getByText('5 December 2026')).toBeInTheDocument();
    expect(screen.getByText('Draft without a title')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'I have the file: stop showing this' })).toBeNull();
    const [save, saveSecond] = screen.getAllByRole('button', { name: 'Save its words as a file' });
    await userEvent.click(save as HTMLElement);
    expect(files[0]?.name).toBe('damaged draft Invented damaged.txt');
    const text = await textOf(files[0]?.blob as Blob);
    const [words, json] = [text.slice(0, text.indexOf('\n\n{')), text.slice(text.indexOf('\n\n{') + 2)];
    expect(words).toBe('title:\nInvented damaged\n\nname:\nInvented Person\n\nbareFacts:\nnewest words');
    expect(JSON.parse(json)).toEqual(record);
    await userEvent.click(screen.getByRole('button', { name: 'I have the file: stop showing this' }));
    expect(onKeep).toHaveBeenCalledWith(one);
    await userEvent.click(saveSecond as HTMLElement);
    expect(files[1]?.name).toBe('damaged draft 2.txt');
  });

  it('says when saving fails and does not offer to stop showing it', async () => {
    URL.createObjectURL = vi.fn(() => { throw new Error('no room'); });
    render(<DraftsSearch {...props} damaged={[one]} onKeepDamaged={onKeep} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save its words as a file' }));
    expect(screen.getByRole('alert')).toHaveTextContent('The file could not be saved. Try again.');
    expect(screen.queryByRole('button', { name: 'I have the file: stop showing this' })).toBeNull();
  });

  it('says it could not check, never nothing', () => {
    render(<DraftsSearch {...props} damaged={null} />);
    expect(screen.getByRole('status')).toHaveTextContent("Arzi couldn't check for damaged drafts on this device.");
  });
});
