// C7: the purpose line keeps what the advocate typed, reports it to the guard, and a double press does nothing twice.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PaperRow } from '@arzi/core/casePapers';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits } from '../../app/unsavedEdits';
import { PaperList } from './PaperList';
import { t } from './testWords';

const row: PaperRow = { draftId: 'd1', title: 'Invented petition', docType: null, state: 'being_drafted', purpose: 'Old line', relief: 'Open the shop.',
  filed: 'not_set', copies: [], holdsCorrected: false };
const hindi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;

const calls = () => ({ onOpen: vi.fn(), onPurpose: vi.fn(), onFiled: vi.fn(), onTakeOut: vi.fn(), onUndo: vi.fn() });

it('keeps typed words through a re-render with new rows and a save that is not stored', () => {
  const c = calls();
  const { rerender } = render(<PaperList t={t} rows={[row]} {...c} />);
  const box = screen.getByLabelText('What this paper is for') as HTMLInputElement;
  fireEvent.change(box, { target: { value: 'Typed by the advocate' } });
  rerender(<PaperList t={t} rows={[{ ...row }]} {...c} />);
  expect(box.value).toBe('Typed by the advocate');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(c.onPurpose).toHaveBeenCalledTimes(1);
  expect(c.onPurpose).toHaveBeenCalledWith('d1', 'Typed by the advocate');
  // The save was refused: the rows still hold the old line and the words stay in the box.
  rerender(<PaperList t={t} rows={[{ ...row }]} {...c} />);
  expect(box.value).toBe('Typed by the advocate');
});

it('takes a purpose stored elsewhere into an empty box, but never over typed words', () => {
  const c = calls();
  const { rerender } = render(<PaperList t={t} rows={[row]} {...c} />);
  const box = screen.getByLabelText('What this paper is for') as HTMLInputElement;
  rerender(<PaperList t={t} rows={[{ ...row, purpose: 'From another device' }]} {...c} />);
  expect(box.value).toBe('From another device');
  fireEvent.change(box, { target: { value: 'Still typing' } });
  rerender(<PaperList t={t} rows={[{ ...row, purpose: 'Later again' }]} {...c} />);
  expect(box.value).toBe('Still typing');
});

it('reports typed words to the guard until the row shows them stored', () => {
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const c = calls();
  const { rerender } = render(
    <UnsavedEditsContext.Provider value={edits}>
      <PaperList t={t} rows={[row]} {...c} />
    </UnsavedEditsContext.Provider>,
  );
  fireEvent.change(screen.getByLabelText('What this paper is for'), { target: { value: 'New line' } });
  expect(report).toHaveBeenLastCalledWith('purpose:d1', expect.objectContaining({ save: expect.any(Function), discard: expect.any(Function) }));
  rerender(
    <UnsavedEditsContext.Provider value={edits}>
      <PaperList t={t} rows={[{ ...row, purpose: 'New line' }]} {...c} />
    </UnsavedEditsContext.Provider>,
  );
  expect(report).toHaveBeenLastCalledWith('purpose:d1', null);
});

it('does a one-off action once when pressed twice', () => {
  const c = calls();
  render(<PaperList t={t} rows={[row]} {...c} />);
  const take = screen.getByRole('button', { name: 'Take out of this case' });
  fireEvent.click(take);
  fireEvent.click(take);
  expect(c.onTakeOut).toHaveBeenCalledTimes(1);
});

it('shows a taken-out paper with a way back and no purpose box', () => {
  const c = calls();
  render(<PaperList t={t} rows={[{ ...row, state: 'taken_out' }]} {...c} />);
  expect(screen.queryByLabelText('What this paper is for')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Put back into this case' }));
  expect(c.onUndo).toHaveBeenCalledWith('d1');
});

it('writes its words in Hindi through the catalogue', () => {
  render(<PaperList t={hindi} rows={[row]} {...calls()} />);
  expect(screen.getByLabelText('यह मसौदा किसलिए है')).toBeVisible();
  expect(screen.getByRole('button', { name: 'इस मुकदमे से निकालें' })).toBeVisible();
});
