// Two damaged drafts on the same screen: each Save button (and each stop-showing button) says which draft it is
// for, so a screen reader never hears two identical buttons with no way to tell them apart. Made-up names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clearDamagedSaved, DamagedDrafts } from './DamagedDrafts';

const t = (key: string): string => key;
const SAVE = 'draft_search.damaged_save';
const KEEP = 'draft_search.damaged_kept';
const one = { key: 'unreadable:d1', title: 'Invented alpha draft', updatedAt: null, record: { meta: { title: 'Invented alpha draft' } } };
const two = { key: 'unreadable:d2', title: null, updatedAt: null, record: { meta: { title: '' } } };

beforeEach(() => {
  clearDamagedSaved();
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('DamagedDrafts per-draft button names', () => {
  it('describes each Save button with its own draft, so two rows never sound the same', () => {
    render(<DamagedDrafts damaged={[one, two]} onKeep={vi.fn(async () => true)} t={t} />);
    const buttons = screen.getAllByRole('button', { name: SAVE });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleDescription('Invented alpha draft');
    expect(buttons[1]).toHaveAccessibleDescription('draft_search.damaged_untitled');
    expect(buttons[0]?.getAttribute('aria-describedby')).not.toBe(buttons[1]?.getAttribute('aria-describedby'));
  });

  it('describes the stop-showing button with the draft it belongs to', async () => {
    render(<DamagedDrafts damaged={[one]} onKeep={vi.fn(async () => true)} t={t} />);
    await userEvent.click(screen.getByRole('button', { name: SAVE }));
    expect(screen.getByRole('button', { name: KEEP })).toHaveAccessibleDescription('Invented alpha draft');
  });
});
