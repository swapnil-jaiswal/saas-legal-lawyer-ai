// C7: the paper list and the case page.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PaperRow } from '@arzi/core/casePapers';
import { CasePage } from './CasePage';
import { PaperList } from './PaperList';
import { t } from './testWords';

const row: PaperRow = { draftId: 'd1', title: 'Invented petition', docType: 'petition', state: 'filed', purpose: '', relief: 'Open the shop.',
  filed: 'changed_after_download', copies: [], holdsCorrected: true };

it('shows the relief, an empty purpose and the warnings, and lets the first paper be taken out', () => {
  const calls = { onOpen: vi.fn(), onPurpose: vi.fn(), onFiled: vi.fn(), onTakeOut: vi.fn(), onUndo: vi.fn() };
  render(<PaperList t={t} rows={[row]} {...calls} />);
  expect(screen.getByText('Open the shop.')).toBeVisible();
  expect((screen.getByLabelText('What this paper is for') as HTMLInputElement).value).toBe('');
  expect(screen.getByText('Filed with words that were corrected later')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Take out of this case' }));
  expect(calls.onTakeOut).toHaveBeenCalledWith('d1');
});
it('says plainly that the register is not on this device', () => {
  render(<CasePage t={t} today="2031-03-01" state={{ record: 'missing', papers: [], lastSyncedAt: null, busy: false, error: null, change: async () => false }} />);
  expect(screen.getByText(/not on this device/)).toBeVisible();
});
