// C3b-3: a typed case name is reported as unsaved, starts a case once, and survives a new render.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import { JoinCase } from './JoinCase';
import { t } from './testWords';

const cases = [{ id: 'd1', name: 'Invented case', papers: 3 }];

it('says what the count beside a case counts, with one paper and with more', () => {
  const { rerender } = render(
    <JoinCase t={t} paperTitle="Stay application" cases={[{ id: 'd1', name: 'Invented case', papers: 1 }]}
      onJoin={() => Promise.resolve(true)} onStart={() => Promise.resolve(true)} onCancel={() => {}} />,
  );
  expect(screen.getByText('1 paper')).toBeVisible();
  rerender(
    <JoinCase t={t} paperTitle="Stay application" cases={[{ id: 'd1', name: 'Invented case', papers: 2 }]}
      onJoin={() => Promise.resolve(true)} onStart={() => Promise.resolve(true)} onCancel={() => {}} />,
  );
  expect(screen.getByText('2 papers')).toBeVisible();
});

it('reports a typed case name as unsaved until it is saved or discarded', () => {
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const onStart = vi.fn();
  const view = () => (
    <UnsavedEditsContext.Provider value={edits}>
      <JoinCase t={t} paperTitle="Stay application" cases={cases} onJoin={() => Promise.resolve(true)} onStart={onStart} onCancel={() => {}} />
    </UnsavedEditsContext.Provider>
  );
  const { rerender } = render(view());
  expect(screen.getByRole('button', { name: 'Start a new case' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Name of the case'), { target: { value: 'Invented new case' } });
  const held = report.mock.calls.at(-1)?.[1] as UnsavedEntry;
  expect(held).toEqual(expect.objectContaining({ save: expect.any(Function) }));

  rerender(view());
  expect((screen.getByLabelText('Name of the case') as HTMLInputElement).value).toBe('Invented new case');

  act(() => held.discard());
  expect((screen.getByLabelText('Name of the case') as HTMLInputElement).value).toBe('');
  expect(report).toHaveBeenLastCalledWith('edit:join-case-name', null);
  expect(onStart).not.toHaveBeenCalled();
});

it('starts a case once with the trimmed name when pressed twice', () => {
  const onStart = vi.fn();
  render(<JoinCase t={t} paperTitle="Stay application" cases={cases} onJoin={() => Promise.resolve(true)} onStart={onStart} onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText('Name of the case'), { target: { value: '  Invented new case ' } });
  const start = screen.getByRole('button', { name: 'Start a new case' });
  fireEvent.click(start);
  fireEvent.click(start);
  expect(onStart).toHaveBeenCalledTimes(1);
  expect(onStart).toHaveBeenCalledWith('Invented new case');
});

it('joins once when the join is pressed twice', () => {
  const onJoin = vi.fn();
  render(<JoinCase t={t} paperTitle="Stay application" cases={cases} onJoin={onJoin} onStart={() => Promise.resolve(true)} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Invented case' }));
  const join = screen.getByRole('button', { name: "Join 'Stay application' to the case 'Invented case' with 3 papers" });
  fireEvent.click(join);
  fireEvent.click(join);
  expect(onJoin).toHaveBeenCalledTimes(1);
  expect(onJoin).toHaveBeenCalledWith('d1');
});

function deferredAnswer<T>(): { promise: Promise<T>; resolve(value: T): void } {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

it('shows the not-saved words when a join is refused, and keeps the choice', async () => {
  const onJoin = vi.fn(() => Promise.resolve(false));
  render(<JoinCase t={t} paperTitle="Stay application" cases={cases} onJoin={onJoin} onStart={() => Promise.resolve(true)} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Invented case' }));
  const join = screen.getByRole('button', { name: "Join 'Stay application' to the case 'Invented case' with 3 papers" });
  fireEvent.click(join);
  expect(await screen.findByRole('alert')).toHaveTextContent('The register could not be saved. Try again.');
  expect(screen.getByRole('radio', { name: 'Invented case' })).toBeChecked();
  expect(join).toBeEnabled();
});

it('keeps a typed case name when the start is refused', async () => {
  const onStart = vi.fn(() => Promise.resolve(false));
  render(<JoinCase t={t} paperTitle="Stay application" cases={cases} onJoin={() => Promise.resolve(true)} onStart={onStart} onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText('Name of the case'), { target: { value: 'Invented new case' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start a new case' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The register could not be saved. Try again.');
  expect((screen.getByLabelText('Name of the case') as HTMLInputElement).value).toBe('Invented new case');
});

it('lets a typed case name go only when the start is stored, and starts once while it runs', async () => {
  const answer = deferredAnswer<boolean>();
  const onStart = vi.fn(() => answer.promise);
  render(<JoinCase t={t} paperTitle="Stay application" cases={cases} onJoin={() => Promise.resolve(true)} onStart={onStart} onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText('Name of the case'), { target: { value: 'Invented new case' } });
  const start = screen.getByRole('button', { name: 'Start a new case' });
  fireEvent.click(start);
  fireEvent.click(start);
  expect(onStart).toHaveBeenCalledTimes(1);
  await act(async () => { answer.resolve(true); });
  expect((screen.getByLabelText('Name of the case') as HTMLInputElement).value).toBe('');
});

it('answers the guard false while the start runs, and lets the name go once it is stored', async () => {
  const answer = deferredAnswer<boolean>();
  const report = vi.fn();
  const edits: UnsavedEdits = { report, pending: () => [] };
  const onStart = vi.fn(() => answer.promise);
  render(
    <UnsavedEditsContext.Provider value={edits}>
      <JoinCase t={t} paperTitle="Stay application" cases={cases} onJoin={() => Promise.resolve(true)} onStart={onStart} onCancel={() => {}} />
    </UnsavedEditsContext.Provider>,
  );
  fireEvent.change(screen.getByLabelText('Name of the case'), { target: { value: 'Invented new case' } });
  const held = report.mock.calls.at(-1)?.[1] as UnsavedEntry;
  act(() => { expect(held.save()).toBe(false); });
  expect(onStart).toHaveBeenCalledTimes(1);
  await act(async () => { answer.resolve(true); });
  expect(report).toHaveBeenLastCalledWith('edit:join-case-name', null);
});
