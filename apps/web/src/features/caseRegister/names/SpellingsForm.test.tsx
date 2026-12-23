// The spellings of one person: what is shown, what is handed over and what stays when a save is refused.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../../contractNext';
import { UnsavedEditsContext } from '../../../app/unsavedEdits';
import type { UnsavedEntry } from '../../../app/unsavedEdits';
import { englishLeft, renderHindi } from '../../../i18n/testing';
import { t } from '../testWords';
import type { NamePerson, NameWords, SpellingsAnswer } from './contract';
import { SpellingsForm } from './SpellingsForm';

const person = (over: Partial<NamePerson> = {}): NamePerson => ({
  id: 'p1', name: 'Mirel Tandakar', spellings: ['मिरेल टंडाकर'], proposed: ['मीरेल टंडाकर', 'Mirel Tandekar'],
  choices: {}, checked: false, ...over });
// Made-up rule for the tests: every word counts, "Shri" is never looked for alone.
const wordsOf = (spellings: readonly string[]): NameWords => {
  const all = [...new Set(spellings.flatMap((one) => one.split(/\s+/)))].filter((w) => w !== '');
  return { words: all.filter((w) => w !== 'Shri').map((w) => ({ key: w.toLowerCase(), shown: w })),
    notLookedForAlone: all.filter((w) => w === 'Shri') };
};
const setup = (over: Partial<NamePerson> = {}, save: (a: SpellingsAnswer) => Promise<boolean> = () => Promise.resolve(true)) => {
  const onSave = vi.fn(save);
  const onCancel = vi.fn();
  const view = render(<SpellingsForm t={t} person={person(over)} wordsOf={wordsOf} onSave={onSave} onCancel={onCancel} />);
  return { onSave, onCancel, ...view };
};
const type = (value: string) => {
  fireEvent.change(screen.getByLabelText('Another spelling'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
};
const group = (word: string) => screen.getByRole('group', { name: `When ${word} stands alone` });
const radio = (word: string, name: string) => within(group(word)).getByRole('radio', { name }) as HTMLInputElement;
const HIDE = 'Hide this word wherever it stands alone';
const ASK = 'Ask me in each paper';
const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'Confirm the spellings' }));

it('says that a spelling that is not listed is not found and shows the saved ones without a way to take them off', () => {
  setup();
  expect(screen.getByRole('heading', { name: 'Spellings of Mirel Tandakar' })).toBeInTheDocument();
  expect(screen.getByText(/A spelling that is not listed here is not found/)).toBeInTheDocument();
  const saved = screen.getByRole('list', { name: 'Spellings already saved' });
  expect(within(saved).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Mirel Tandakar', 'मिरेल टंडाकर']);
  expect(within(saved).queryByRole('button')).toBeNull();
});
it('ticks no proposal by itself and hands over only the ticked ones, in the order shown', async () => {
  const { onSave } = setup();
  for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mirel Tandekar' }));
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ personId: 'p1', added: ['Mirel Tandekar'], choices: {} }));
});
it('shows no proposal part when there is nothing to propose, or only what is already saved', () => {
  setup({ proposed: ['मिरेल टंडाकर', 'Mirel Tandakar', '  '] });
  expect(screen.queryByText('Is the name also written like this?')).toBeNull();
});
it('adds typed spellings with outer and repeated spaces taken off, by the button or by Enter', async () => {
  const { onSave } = setup();
  type('  M.   Tandakar ');
  const box = screen.getByLabelText('Another spelling') as HTMLInputElement;
  expect(box.value).toBe('');
  fireEvent.change(box, { target: { value: 'Meerel Tandakar' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(onSave).not.toHaveBeenCalled();
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ personId: 'p1', added: ['M. Tandakar', 'Meerel Tandakar'], choices: {} }));
});
it('does not take Enter for "add" while a Hindi letter is still being composed', () => {
  setup();
  const box = screen.getByLabelText('Another spelling') as HTMLInputElement;
  fireEvent.change(box, { target: { value: 'मिरे' } });
  fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
  expect(box.value).toBe('मिरे');
});
it('refuses a spelling that is there already, keeps it in the box and says so', () => {
  setup();
  type('Mirel  Tandakar');
  expect(screen.getByRole('alert')).toHaveTextContent('This spelling is already in the list.');
  expect((screen.getByLabelText('Another spelling') as HTMLInputElement).value).toBe('Mirel  Tandakar');
  fireEvent.change(screen.getByLabelText('Another spelling'), { target: { value: 'Mirela' } });
  expect(screen.queryByRole('alert')).toBeNull();
});
it('ticks the proposal when the same spelling is typed, so it is handed over once', async () => {
  const { onSave } = setup();
  type('Mirel Tandekar');
  expect(screen.getByRole('checkbox', { name: 'Mirel Tandekar' })).toBeChecked();
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ personId: 'p1', added: ['Mirel Tandekar'], choices: {} }));
});
it('takes an unsaved spelling off again, with its words', () => {
  setup();
  type('Zorvane Tandakar');
  expect(group('Zorvane')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Zorvane Tandakar' }));
  expect(screen.queryByRole('group', { name: 'When Zorvane stands alone' })).toBeNull();
});
it('confirms a spelling that was typed and not added yet, so it is never lost', async () => {
  const { onSave } = setup();
  fireEvent.change(screen.getByLabelText('Another spelling'), { target: { value: 'Mirelle Tandakar' } });
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ personId: 'p1', added: ['Mirelle Tandakar'], choices: {} }));
});
it('shows Ask for every word without a choice, shows a stored choice and hands over only what was pressed', async () => {
  const { onSave } = setup({ choices: { tandakar: 'hide' } });
  expect(radio('Mirel', ASK).checked).toBe(true);
  expect(radio('Tandakar', HIDE).checked).toBe(true);
  fireEvent.click(radio('Mirel', HIDE));
  expect(radio('Mirel', HIDE).checked).toBe(true);
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ personId: 'p1', added: [], choices: { mirel: 'hide' } }));
});
it('does not hand over a choice for a word that is no longer on the form', async () => {
  const { onSave } = setup();
  type('Zorvane Tandakar');
  fireEvent.click(radio('Zorvane', HIDE));
  fireEvent.click(screen.getByRole('button', { name: 'Remove Zorvane Tandakar' }));
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ personId: 'p1', added: [], choices: {} }));
});
it('names the words that are not looked for alone, and says when no word is', () => {
  const { unmount } = setup({ spellings: ['Shri Mirel Tandakar'] });
  expect(screen.getByText('Not looked for alone: Shri')).toBeInTheDocument();
  unmount();
  render(<SpellingsForm t={t} person={person()} wordsOf={() => ({ words: [], notLookedForAlone: [] })}
    onSave={() => Promise.resolve(true)} onCancel={() => {}} />);
  expect(screen.getByText('No single word of this name is looked for alone.')).toBeInTheDocument();
});
it('keeps everything and says so when the save is refused, rejected or thrown, then lets the next press send again', async () => {
  const answers: (() => Promise<boolean>)[] = [() => Promise.resolve(false), () => Promise.reject(new Error('no')),
    () => { throw new Error('at once'); }, () => Promise.resolve(true)];
  const { onSave } = setup({}, () => (answers.shift() as () => Promise<boolean>)());
  type('Zorvane Tandakar');
  fireEvent.click(radio('Zorvane', HIDE));
  for (let turn = 1; turn <= 3; turn += 1) {
    confirm();
    expect(await screen.findByRole('alert')).toHaveTextContent('The spellings are not saved.');
    expect(onSave).toHaveBeenCalledTimes(turn);
    expect(radio('Zorvane', HIDE).checked).toBe(true);
  }
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenLastCalledWith({ personId: 'p1', added: ['Zorvane Tandakar'], choices: { zorvane: 'hide' } }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});
it('sends once while a save is running and changes nothing meanwhile', async () => {
  let answer: (ok: boolean) => void = () => {};
  const { onSave } = setup({}, () => new Promise((resolve) => { answer = resolve; }));
  confirm();
  const button = screen.getByRole('button', { name: 'Saving…' });
  fireEvent.click(button);
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Another spelling')).toBeDisabled();
  await act(async () => { answer(false); });
  expect(screen.getByLabelText('Another spelling')).toBeEnabled();
});
it('hands Cancel to the host', () => {
  const { onCancel } = setup();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
});
it('holds unsaved work for the unsaved-words guard and lets go of it when it is discarded or saved', async () => {
  const held = new Map<string, UnsavedEntry>();
  const Guard = ({ children }: { children: ReactNode }) => {
    const store = useRef(held);
    const value = useMemo(() => ({
      report: (id: string, entry: UnsavedEntry | null) => { if (entry === null) store.current.delete(id); else store.current.set(id, entry); },
      pending: () => [...store.current.keys()] }), []);
    return <UnsavedEditsContext.Provider value={value}>{children}</UnsavedEditsContext.Provider>;
  };
  render(<Guard><SpellingsForm t={t} person={person()} wordsOf={wordsOf} onSave={() => Promise.resolve(true)} onCancel={() => {}} /></Guard>);
  expect(held.size).toBe(0);
  fireEvent.change(screen.getByLabelText('Another spelling'), { target: { value: 'Mir' } });
  expect(held.size).toBe(1);
  act(() => { [...held.values()][0]?.discard(); });
  expect((screen.getByLabelText('Another spelling') as HTMLInputElement).value).toBe('');
  expect(held.size).toBe(0);
  fireEvent.click(radio('Mirel', HIDE));
  expect(held.size).toBe(1);
  confirm();
  await waitFor(() => expect(held.size).toBe(0));
});
it('leaves no English on the Hindi screen', () => {
  const hi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
  const { container } = renderHindi(<SpellingsForm t={hi} person={person({ name: 'मिरेल टंडाकर', spellings: [], proposed: ['मीरेल टंडाकर'] })}
    wordsOf={wordsOf} onSave={() => Promise.resolve(true)} onCancel={() => {}} />);
  expect(englishLeft(container)).toEqual([]);
});

it('confirms only by its own button: Enter on a tick box or a radio, which submits a form, saves nothing', () => {
  const { onSave, container } = setup();
  fireEvent.submit(container.querySelector('form') as HTMLFormElement);
  expect(onSave).not.toHaveBeenCalled();
});
const formFor = (p: NamePerson, onSave: (a: SpellingsAnswer) => Promise<boolean>) =>
  <SpellingsForm t={t} person={p} wordsOf={wordsOf} onSave={onSave} onCancel={() => {}} />;
it('never carries words or choices over to another person', async () => {
  const onSave = vi.fn(() => Promise.resolve(true));
  const { rerender } = render(formFor(person(), onSave));
  type('Zorvane Tandakar');
  fireEvent.click(radio('Mirel', HIDE));
  fireEvent.change(screen.getByLabelText('Another spelling'), { target: { value: 'half' } });
  rerender(formFor(person({ id: 'p2', name: 'Mirel Pellith' }), onSave));
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ personId: 'p2', added: [], choices: {} }));
});
it('keeps a ticked spelling that is no longer proposed, and it can be taken off', async () => {
  const onSave = vi.fn(() => Promise.resolve(false));
  const { rerender } = render(formFor(person(), onSave));
  type('Mirel Tandekar');
  rerender(formFor(person({ proposed: [] }), onSave));
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenLastCalledWith({ personId: 'p1', added: ['Mirel Tandekar'], choices: {} }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Remove Mirel Tandekar' }));
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenLastCalledWith({ personId: 'p1', added: [], choices: {} }));
});
it('drops an added spelling once it is stored by another device, so it is shown and handed over once', async () => {
  const onSave = vi.fn(() => Promise.resolve(true));
  const { rerender } = render(formFor(person(), onSave));
  type('Zorvane Tandakar');
  rerender(formFor(person({ spellings: ['मिरेल टंडाकर', 'Zorvane Tandakar'] }), onSave));
  expect(screen.getAllByText('Zorvane Tandakar')).toHaveLength(1);
  confirm();
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ personId: 'p1', added: [], choices: {} }));
});
it('has nothing unsaved when a choice belonged only to a spelling that was taken off again', () => {
  const held = new Map<string, UnsavedEntry>();
  const edits = { report: (id: string, entry: UnsavedEntry | null) => { if (entry === null) held.delete(id); else held.set(id, entry); },
    pending: () => [...held.keys()] };
  render(<UnsavedEditsContext.Provider value={edits}>{formFor(person(), () => Promise.resolve(true))}</UnsavedEditsContext.Provider>);
  type('Zorvane Tandakar');
  fireEvent.click(radio('Zorvane', HIDE));
  expect(held.size).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'Remove Zorvane Tandakar' }));
  expect(held.size).toBe(0);
});
it('takes the focus on opening, gives it back on closing and never drops it after Remove', () => {
  const opener = document.createElement('button');
  document.body.append(opener);
  opener.focus();
  const { unmount } = setup();
  expect(screen.getByRole('heading', { name: 'Spellings of Mirel Tandakar' })).toHaveFocus();
  type('Zorvane Tandakar');
  fireEvent.click(screen.getByRole('button', { name: 'Remove Zorvane Tandakar' }));
  expect(screen.getByLabelText('Another spelling')).toHaveFocus();
  unmount();
  expect(opener).toHaveFocus();
  opener.remove();
});
it('does not take the Enter of an input method that reports it only by its key code', () => {
  setup();
  const box = screen.getByLabelText('Another spelling') as HTMLInputElement;
  fireEvent.change(box, { target: { value: 'मिरे' } });
  fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 });
  expect(box.value).toBe('मिरे');
});
