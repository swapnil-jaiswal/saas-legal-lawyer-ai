// C7: the paper list's words. Every control has its catalogue name in Hindi, and words typed in a row are still held for
// the unsaved-words guard after the list is closed, so the advocate is asked before they are lost.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PaperRow } from '@arzi/core/casePapers';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits } from '../../app/unsavedEdits';
import { PaperList } from './PaperList';
import { t } from './testWords';

const row: PaperRow = { draftId: 'd1', title: 'Invented petition', docType: null, state: 'being_drafted', purpose: '', relief: 'Open the shop.',
  filed: 'not_set', copies: [], holdsCorrected: false };
const hindi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
const hi = (key: string): string => translate('hi', key);

const calls = () => ({ onOpen: vi.fn(), onPurpose: vi.fn(), onFiled: vi.fn(), onTakeOut: vi.fn(), onUndo: vi.fn() });

it('every control of a paper in Hindi carries its catalogue name', () => {
  const { rerender } = render(<PaperList t={hindi} rows={[row]} {...calls()} />);
  expect(screen.getByRole('heading', { name: hi('case_register.papers_heading') })).toBeVisible();
  expect(screen.getByText(hi('case_register.relief'))).toBeVisible();
  expect(screen.getByText(hi('status.in_progress'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.purpose'))).toBeVisible();
  expect(screen.getByRole('button', { name: hi('case_register.save') })).toBeDisabled();
  expect(screen.getByRole('button', { name: hi('authorities.open') })).toBeVisible();
  expect(screen.getByRole('button', { name: hi('case_register.take_out') })).toBeVisible();
  expect(screen.getByRole('radio', { name: hi('case_register.filed.as_it_stands') })).toBeVisible();
  expect(screen.getByRole('radio', { name: hi('case_register.filed.changed_after_download') })).toBeVisible();
  expect(screen.getByRole('radio', { name: hi('case_register.filed.not_set') })).toBeVisible();
  rerender(<PaperList t={hindi} rows={[{ ...row, state: 'taken_out' }]} {...calls()} />);
  expect(screen.getByText(hi('case_register.paper.taken_out'))).toBeVisible();
  expect(screen.getByRole('button', { name: hi('case_register.take_out_undo') })).toBeVisible();
  expect(screen.queryByLabelText(hi('case_register.purpose'))).toBeNull();
});

it('closing the list with words not yet stored keeps them held for the guard, and the guard can still save them', () => {
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const c = calls();
  const { unmount } = render(
    <UnsavedEditsContext.Provider value={edits}>
      <PaperList t={t} rows={[row]} {...c} />
    </UnsavedEditsContext.Provider>,
  );
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'Not yet stored' } });
  unmount();
  // Closing reports nothing as saved: the words stay held until the guard saves or discards them.
  expect(report).not.toHaveBeenLastCalledWith('purpose:d1', null);
  const held = report.mock.calls[report.mock.calls.length - 1]?.[1] as { save(): boolean | void };
  held.save();
  expect(c.onPurpose).toHaveBeenCalledWith('d1', 'Not yet stored');
});
