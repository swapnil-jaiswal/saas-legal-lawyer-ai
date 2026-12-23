// Words typed in an open entry form stay on the screen when a sync or the delete button takes the case away.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { caseRecordOf, entryOf, matterOf, paperOf, versionOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import { closedCase } from '@arzi/core/caseHostOps';
import { entryState } from '@arzi/core/caseState';
import { CasePanel } from './CasePanel';
import { world } from './testHost';

afterEach(cleanup);
const make = () => world({ records: [caseRecordOf({ entries: [entryOf('e1', versionOf('v1'))] })],
  drafts: [paperOf('d1', linkPaper(matterOf(), 'd1', 'd1'))], matter: linkPaper(matterOf(), 'd1', 'd1') });
const show = (w: ReturnType<typeof world>) => {
  const guard = vi.fn((a: () => void) => { a(); });
  const view = () => <CasePanel host={w.host()} paper={w.paper()} open guard={guard} onOpen={() => {}} onClose={() => {}} />;
  const r = render(view());
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'Typed and not saved.' } });
  return { again: () => r.rerender(view()) };
};
it('a sync that brings a deleted record keeps the typed words', () => {
  const w = make();
  const { again } = show(w);
  w.rows.set('d1', closedCase(w.rows.get('d1')!, { at: '2031-03-02T10:00:00.000Z', device: 'dev-b', newId: () => 'x' }));
  again();
  expect(screen.queryByDisplayValue('Typed and not saved.')).toBeTruthy();
});
it('an unread record keeps the typed words', () => {
  const w = make();
  const { again } = show(w);
  w.rows.delete('d1');
  again();
  expect(screen.queryByDisplayValue('Typed and not saved.')).toBeTruthy();
});
it('does not offer to delete the case while an entry form is open', () => {
  const w = make();
  show(w);
  expect(screen.queryByRole('button', { name: 'Delete this case' })).toBeNull();
});

const flush = () => act(async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); });
const fill = (words: string): void => {
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: words } });
  fireEvent.change(screen.getByLabelText(/Standing/i), { target: { value: 'ours' } });
  fireEvent.change(screen.getByLabelText(/Document/i), { target: { value: 'the invented deed' } });
};
const press = (): void => { fireEvent.submit(screen.getByLabelText('Words').closest('form')!); };

it('never writes the words of a form into another case the paper has moved to', async () => {
  const w = make();
  w.rows.set('other', { ...caseRecordOf({ entries: [] }), id: 'other' });
  const { again } = show(w);
  fill('Words for the first case.');
  w.caseId = 'other';
  again();
  press();
  await flush();
  expect(w.rows.get('other')?.entries).toHaveLength(0);
  expect(screen.getByLabelText('Words')).toHaveValue('Words for the first case.');
  expect(screen.getByRole('alert')).toBeInTheDocument();
});
it('keys a new entry form apart from an earlier form with a save in flight, so the second entry is saved', async () => {
  const w = make();
  const host = w.host();
  const real = host.state.change;
  let release: () => void = () => undefined;
  let calls = 0;
  host.state.change = (next) => {
    calls += 1;
    if (calls === 1) return new Promise<boolean>((resolve) => { release = () => resolve(real(next)); });
    return real(next);
  };
  render(<CasePanel host={host} paper={w.paper()} open guard={(a) => { a(); }} onOpen={() => {}} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
  fill('Words of the first form.');
  press();
  await flush();
  // The form is locked while its save waits: Cancel cannot close it and open a second form in its place.
  expect(screen.getByLabelText('Words')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByLabelText('Words')).toHaveValue('Words of the first form.');
  release();
  await flush();
  await waitFor(() => expect(screen.queryByLabelText('Words')).toBeNull());
  expect(w.rows.get('d1')?.entries).toHaveLength(2);
  // The second new form saves its own entry, never the earlier form's answer.
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
  fill('Words of the second form.');
  press();
  await flush();
  await waitFor(() => expect(screen.queryByLabelText('Words')).toBeNull());
  const entries = w.rows.get('d1')?.entries ?? [];
  expect(entries).toHaveLength(3);
  const texts = entries.flatMap((entry) => {
    const state = entryState(entry);
    return state.kind === 'usable' ? [state.version.content.text] : [];
  });
  expect(texts).toEqual(expect.arrayContaining(['Words of the first form.', 'Words of the second form.']));
});
it('locks the form while its save is with the store, and gives it back when the store refuses', async () => {
  const w = make();
  let answer: (ok: boolean) => void = () => undefined;
  const host = w.host();
  host.state.change = () => new Promise((resolve) => { answer = resolve; });
  render(<CasePanel host={host} paper={w.paper()} open guard={(a) => { a(); }} onOpen={() => {}} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
  fill('Words with the store.');
  screen.getByLabelText('Words').focus();
  press();
  await flush();
  expect(screen.getByLabelText('Words')).toBeDisabled();
  answer(false);
  await flush();
  expect(screen.getByLabelText('Words')).toBeEnabled();
  expect(screen.getByLabelText('Words')).toHaveValue('Words with the store.');
  expect(screen.getByLabelText('Words')).toHaveFocus();
});
