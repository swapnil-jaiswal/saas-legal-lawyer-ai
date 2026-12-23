// A saved damaged draft is remembered for the same record across the pages of one session: saved once on Due, the
// Drafts page offers to stop showing it too, and no other record gets that offer. Made-up names only.
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { clearDamagedSaved, DamagedDrafts } from './DamagedDrafts';

const t = (key: string): string => translate('en', key);
const SAVE = 'Save its words as a file';
const KEEP = 'I have the file: stop showing this';
const record = { meta: { title: 'Invented damaged' }, body: { bareFacts: 'newest words' } };
const one = { key: 'unreadable:d1', title: 'Invented damaged', updatedAt: null, record };
const other = { ...one, record: { ...record, body: { bareFacts: 'other words' } } };

beforeEach(() => {
  clearDamagedSaved();
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('offers to stop showing the same record on another page once its file was saved', async () => {
  const onKeep = vi.fn(async () => true);
  const due = render(<DamagedDrafts damaged={[one]} onKeep={onKeep} t={t} />);
  expect(screen.queryByRole('button', { name: KEEP })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: SAVE }));
  due.unmount();
  render(<DamagedDrafts damaged={[one]} onKeep={onKeep} t={t} />);
  expect(screen.getByRole('button', { name: KEEP })).toBeInTheDocument();
});

it('does not offer it for another record under the same key', async () => {
  const onKeep = vi.fn(async () => true);
  const due = render(<DamagedDrafts damaged={[one]} onKeep={onKeep} t={t} />);
  await userEvent.click(screen.getByRole('button', { name: SAVE }));
  due.unmount();
  render(<DamagedDrafts damaged={[other]} onKeep={onKeep} t={t} />);
  expect(screen.queryByRole('button', { name: KEEP })).toBeNull();
});
