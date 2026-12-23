// C3b-3 repair: a tick, standing and look-alike choice count only for the words and look-alikes they were made on,
// typed by-whom words of a dropped offer stay reported, and a stored add leaves no entry behind.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { entryOf, factOf, versionOf } from '@arzi/core/caseFixtures';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits } from '../../app/unsavedEdits';
import { AddToRegister } from './AddToRegister';
import { t } from './testWords';

const offer = (text: string) => ({ itemKind: 'fact' as const, itemId: 'f1', content: factOf(text), link: null });
const none = () => [];
const props = { t, onCancel: () => {} };
const entry = entryOf('e1', versionOf('v1'));
const other = entryOf('e2', versionOf('v2'));
function deferredAnswer<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

it('a tick does not survive when the offer words change after a sync', () => {
  const onAdd = vi.fn(() => Promise.resolve(true));
  const { rerender } = render(<AddToRegister {...props} offers={[offer('Shop sealed on 3 March.')]} lookAlikesOf={none} onAdd={onAdd} />);
  fireEvent.click(screen.getByRole('checkbox'));
  rerender(<AddToRegister {...props} offers={[offer('Shop was never sealed.')]} lookAlikesOf={none} onAdd={onAdd} />);
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).not.toHaveBeenCalled();
});

it('"same item" is not turned into "new" when the look-alike drops after a sync', () => {
  const onAdd = vi.fn((_: readonly unknown[]) => Promise.resolve(true));
  const o = [offer('The shop was sealed.')];
  const { rerender } = render(<AddToRegister {...props} offers={o} lookAlikesOf={() => [entry]} onAdd={onAdd} />);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getAllByRole('radio')[0]!);
  rerender(<AddToRegister {...props} offers={o} lookAlikesOf={none} onAdd={onAdd} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).not.toHaveBeenCalled();
});

it('a "different item" choice is asked again when a new look-alike arrives', () => {
  const onAdd = vi.fn((_: readonly unknown[]) => Promise.resolve(true));
  const o = [offer('The shop was sealed.')];
  const { rerender } = render(<AddToRegister {...props} offers={o} lookAlikesOf={() => [entry]} onAdd={onAdd} />);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('radio', { name: 'A different item' }));
  rerender(<AddToRegister {...props} offers={o} lookAlikesOf={() => [entry, other]} onAdd={onAdd} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  expect(onAdd).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toBeInTheDocument();
});

it('typed by-whom words of an offer that drops out stay reported and on screen', () => {
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const view = (o: ReturnType<typeof offer>[]) => <UnsavedEditsContext.Provider value={edits}>
    <AddToRegister {...props} offers={o} lookAlikesOf={none} onAdd={() => Promise.resolve(true)} /></UnsavedEditsContext.Provider>;
  const { rerender } = render(view([offer('x')]));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'disputed' } });
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Invented respondent' } });
  rerender(view([]));
  expect(report.mock.calls.at(-1)?.[1]).not.toBeNull();
  expect(screen.getByText('Invented respondent')).toBeInTheDocument();
});

it('a stored add with no typed words left reports its entry gone, even after the screen has closed', async () => {
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const answer = deferredAnswer<boolean>();
  const onAdd = vi.fn(() => answer.promise);
  const { unmount } = render(
    <UnsavedEditsContext.Provider value={edits}>
      <AddToRegister {...props} offers={[offer('The shop was sealed.')]} lookAlikesOf={none} onAdd={onAdd} />
    </UnsavedEditsContext.Provider>,
  );
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'disputed' } });
  fireEvent.change(screen.getByLabelText('By whom'), { target: { value: 'Invented respondent' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  unmount();
  await act(async () => { answer.resolve(true); });
  expect(report).toHaveBeenLastCalledWith('edit:add-to-register', null);
});
