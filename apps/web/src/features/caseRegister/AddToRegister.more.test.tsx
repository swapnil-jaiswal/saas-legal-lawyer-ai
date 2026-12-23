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
  fireEvent.click(screen.getByRole('radio', { name: 'Same item: The shop was sealed. (From the paper Invented reply. Approved by you on 1 March 2031)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).toHaveBeenCalledWith([expect.objectContaining({ as: { kind: 'same', entryId: 'e2' } })]);
});

function deferredAnswer<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

it('shows the not-saved words when the register refuses, and keeps the ticks and words', async () => {
  const onAdd = vi.fn(() => Promise.resolve(false));
  render(<AddToRegister t={t} offers={offers} lookAlikesOf={lookAlikesOf} onAdd={onAdd} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The register could not be saved. Try again.');
  expect(screen.getByRole('checkbox')).toBeChecked();
  expect(screen.getByRole('button', { name: 'Add to case register' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).toHaveBeenCalledTimes(2);
});

it('sends a slow save once, and lets the ticks go only when it is stored', async () => {
  const answer = deferredAnswer<boolean>();
  const onAdd = vi.fn(() => answer.promise);
  render(<AddToRegister t={t} offers={offers} lookAlikesOf={lookAlikesOf} onAdd={onAdd} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox'));
  const add = screen.getByRole('button', { name: 'Add to case register' });
  fireEvent.click(add);
  fireEvent.click(add);
  expect(onAdd).toHaveBeenCalledTimes(1);
  await act(async () => { answer.resolve(true); });
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('sets no state when the answer comes after the screen has closed', async () => {
  const answer = deferredAnswer<boolean>();
  const onAdd = vi.fn(() => answer.promise);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { unmount } = render(<AddToRegister t={t} offers={offers} lookAlikesOf={lookAlikesOf} onAdd={onAdd} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  unmount();
  await act(async () => { answer.resolve(false); });
  expect(error).not.toHaveBeenCalled();
  error.mockRestore();
});

it('answers the guard false while the save runs, and lets the words go once it is stored', async () => {
  const answer = deferredAnswer<boolean>();
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const onAdd = vi.fn(() => answer.promise);
  render(
    <UnsavedEditsContext.Provider value={edits}>
      <AddToRegister t={t} offers={offers} lookAlikesOf={lookAlikesOf} onAdd={onAdd} onCancel={() => {}} />
    </UnsavedEditsContext.Provider>,
  );
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'admitted' } });
  fireEvent.change(screen.getByLabelText('By whom'), { target: { value: 'Invented Counsel' } });
  fireEvent.change(screen.getByLabelText('Where'), { target: { value: 'Invented court' } });
  const held = report.mock.calls.at(-1)?.[1] as UnsavedEntry;
  act(() => { expect(held.save()).toBe(false); });
  act(() => { held.save(); });
  expect(onAdd).toHaveBeenCalledTimes(1);
  await act(async () => { answer.resolve(true); });
  expect(report).toHaveBeenLastCalledWith('edit:add-to-register', null);
});

it('links the words, source and date of one look-alike to both options', () => {
  const one = [entryOf('e1', versionOf('v1'))];
  render(<AddToRegister t={t} offers={offers} lookAlikesOf={() => one} onAdd={() => Promise.resolve(true)} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('checkbox'));
  const same = screen.getByRole('radio', { name: 'Same item' });
  const version = screen.getByRole('radio', { name: 'New version of it' });
  const described = same.getAttribute('aria-describedby');
  expect(described).not.toBeNull();
  expect(version.getAttribute('aria-describedby')).toBe(described);
  expect(document.getElementById(described!)).toHaveTextContent('The shop was sealed. (From the paper Invented petition. Approved by you on 1 March 2031)');
});
