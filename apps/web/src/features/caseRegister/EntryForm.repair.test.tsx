// C3b repair: the checkers' cases for the form's save. Words typed while a save runs are held, a running save blocks
// a second send, each mounted form has its own guard id, and the guard's save of a closed form with names goes through.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import type { EntryProblem } from '@arzi/core/caseEntries';
import type { EntryFormProps } from '../../contractCaseRegister';
import { EntryForm } from './EntryForm';
import { t } from './testWords';

const mk = (h: Map<string, UnsavedEntry>): UnsavedEdits => ({
  report: (id, e) => { if (e === null) h.delete(id); else h.set(id, e); }, pending: () => [...h.keys()] });
const none = (): string[] => [];
const words = (v: string) => fireEvent.change(screen.getByLabelText('Words'), { target: { value: v } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
const form = (h: Map<string, UnsavedEntry>, onSave: EntryFormProps['onSave'], problem: EntryProblem | null = null,
  namesIn = none, key = 'a') => (
  <UnsavedEditsContext.Provider value={mk(h)}>
    <EntryForm key={key} t={t} kind="new" initial={null} problem={problem} namesIn={namesIn} onSave={onSave} onCancel={() => {}} />
  </UnsavedEditsContext.Provider>);
const slow = () => { const a: ((ok: boolean) => void)[] = [];
  return { a, onSave: vi.fn(() => new Promise<boolean>(r => { a.push(r); })) }; };

it('keeps words typed while a save runs held after it is stored', async () => {
  const h = new Map<string, UnsavedEntry>(); const { a, onSave } = slow();
  render(form(h, onSave));
  words('first'); save(); words('first and more');
  await act(async () => a[0]!(true));
  expect(h.size).toBe(1);
});
it('sends nothing while the first save runs, after an edit', () => {
  const h = new Map<string, UnsavedEntry>(); const { onSave } = slow();
  render(form(h, onSave));
  words('first'); save(); words('first.'); save();
  expect(onSave).toHaveBeenCalledTimes(1);
});
it('a parent clearing the old problem allows no second save', () => {
  const h = new Map<string, UnsavedEntry>(); const { onSave } = slow();
  const v = render(form(h, onSave, 'no_standing'));
  words('first'); save(); v.rerender(form(h, onSave, null)); save();
  expect(onSave).toHaveBeenCalledTimes(1);
});
it('a closed form answering does not release a newer form words', async () => {
  const h = new Map<string, UnsavedEntry>(); const { a, onSave } = slow();
  const v = render(form(h, onSave, null, none, 'a'));
  words('first'); save();
  v.rerender(form(h, onSave, null, none, 'b'));
  words('second entry');
  await act(async () => a[0]!(true));
  expect(h.size).toBe(1);
});
it('the guard can still save a closed form that has names', () => {
  const h = new Map<string, UnsavedEntry>(); const { onSave } = slow();
  const v = render(form(h, onSave, null, () => ['Kestrin Vayalor']));
  words('first'); v.unmount();
  const e = [...h.values()][0]!;
  act(() => { e.save(); }); act(() => { e.save(); });
  expect(onSave).toHaveBeenCalledTimes(1);
});
