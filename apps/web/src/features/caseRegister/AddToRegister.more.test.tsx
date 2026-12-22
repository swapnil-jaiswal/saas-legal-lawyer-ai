// C3b-3: typed words in "Add to case register" are reported as unsaved, and a double press adds once.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { entryOf, factOf, versionOf } from '@arzi/core/caseFixtures';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import { AddToRegister } from './AddToRegister';
import { t } from './testWords';

const offers = [{ itemKind: 'fact' as const, itemId: 'f1', content: factOf('The shop was sealed.'), link: null }];
const lookAlikesOf = () => [];

it('reports typed by-whom words as unsaved, keeps them on a new render, and clears them on discard', () => {
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const onAdd = vi.fn();
  const view = (list: typeof offers) => (
    <UnsavedEditsContext.Provider value={edits}>
      <AddToRegister t={t} offers={list} lookAlikesOf={lookAlikesOf} onAdd={onAdd} onCancel={() => {}} />
    </UnsavedEditsContext.Provider>
  );
  const { rerender } = render(view(offers));
  expect(report).not.toHaveBeenCalledWith('edit:add-to-register', expect.anything());
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'admitted' } });
  fireEvent.change(screen.getByLabelText('By whom'), { target: { value: 'Invented Counsel' } });
  const held = report.mock.calls.at(-1)?.[1] as UnsavedEntry;
  expect(report).toHaveBeenLastCalledWith('edit:add-to-register', expect.objectContaining({ save: expect.any(Function) }));

  rerender(view([...offers]));
  expect((screen.getByLabelText('By whom') as HTMLInputElement).value).toBe('Invented Counsel');

  act(() => held.discard());
  expect((screen.getByLabelText('By whom') as HTMLInputElement).value).toBe('');
  expect(report).toHaveBeenLastCalledWith('edit:add-to-register', null);
});

it('refuses a save that has no where for an admitted item and keeps the words', () => {
  const report = vi.fn();
  const onAdd = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  render(
    <UnsavedEditsContext.Provider value={edits}>
      <AddToRegister t={t} offers={offers} lookAlikesOf={lookAlikesOf} onAdd={onAdd} onCancel={() => {}} />
    </UnsavedEditsContext.Provider>,
  );
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'admitted' } });
  fireEvent.change(screen.getByLabelText('By whom'), { target: { value: 'Invented Counsel' } });
  const held = report.mock.calls.at(-1)?.[1] as UnsavedEntry;
  act(() => { expect(held.save()).toBe(false); });
  expect(onAdd).not.toHaveBeenCalled();
  expect((screen.getByLabelText('By whom') as HTMLInputElement).value).toBe('Invented Counsel');
  expect(screen.getByRole('alert')).toHaveTextContent('Say by whom and where.');
});

it('adds once when the button is pressed twice', () => {
  const onAdd = vi.fn();
  render(<AddToRegister t={t} offers={offers} lookAlikesOf={lookAlikesOf} onAdd={onAdd} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox'));
  const add = screen.getByRole('button', { name: 'Add to case register' });
  fireEvent.click(add);
  fireEvent.click(add);
  expect(onAdd).toHaveBeenCalledTimes(1);
});

const affidavit = versionOf('va', { source: { kind: 'paper', draftId: 'd2', title: 'Invented affidavit' } });
const reply = versionOf('vr', { source: { kind: 'paper', draftId: 'd3', title: 'Invented reply' } });
const twoLookAlikes = [entryOf('e1', affidavit), entryOf('e2', reply)];

it('shows every look-alike, each option named apart, and adds the one the advocate picks', () => {
  const onAdd = vi.fn();
  render(<AddToRegister t={t} offers={offers} lookAlikesOf={() => twoLookAlikes} onAdd={onAdd} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getAllByRole('radio')).toHaveLength(5);
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('radio', { name: 'Same item: The shop was sealed. (From the paper Invented reply. Approved by you on 2031-03-01)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).toHaveBeenCalledWith([expect.objectContaining({ as: { kind: 'same', entryId: 'e2' } })]);
});
