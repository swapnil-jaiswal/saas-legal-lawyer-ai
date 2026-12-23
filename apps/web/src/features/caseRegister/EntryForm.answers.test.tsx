// Answers of the parent to the form's save, seen as the advocate sees them: the words are kept or released, the not-saved
// line comes and goes, the guard's Save and Discard act on the words, focus stays in the form and a date entry or a
// changed entry goes out with its date, as-on date, paper source and reason.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UnsavedEditsContext } from '../../app/unsavedEdits';
import type { UnsavedEdits, UnsavedEntry } from '../../app/unsavedEdits';
import type { EntryInput } from '@arzi/core/caseEntries';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { EntryForm } from './EntryForm';
import { t } from './testWords';

const hi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
const NOT_SAVED = t('case_register.error.not_saved');
const WORDS = 'The shop was sealed.';

const makeEdits = (held: Map<string, UnsavedEntry>): UnsavedEdits => ({
  report: (id, entry) => { if (entry === null) held.delete(id); else held.set(id, entry); },
  pending: () => [...held.keys()],
});
const noNames = (): string[] => [];
const typeWords = (value: string) => fireEvent.change(screen.getByLabelText(t('case_register.field.text')), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
// The date input of a row; the kind radio of a new entry shares the word "Date" with it.
const dateInput = (label: string): HTMLInputElement =>
  screen.getAllByLabelText(label).find(el => el.getAttribute('type') === 'date') as HTMLInputElement;

// A save that is still with the parent until the test answers it.
const pendingAnswer = () => {
  const answer: { settle: (ok: boolean) => void } = { settle: () => {} };
  const onSave = vi.fn((..._args: unknown[]) => new Promise<boolean>(resolve => { answer.settle = resolve; }));
  return { onSave, answer };
};

const fill = () => {
  typeWords(WORDS);
  fireEvent.change(screen.getByLabelText(t('case_register.field.document')), { target: { value: 'Counter-affidavit' } });
  fireEvent.change(screen.getByLabelText(t('case_register.field.standing')), { target: { value: 'ours' } });
};

const formIn = (held: Map<string, UnsavedEntry>, onSave: () => Promise<boolean>) => (
  <UnsavedEditsContext.Provider value={makeEdits(held)}>
    <EntryForm t={t} kind="new" initial={null} problem={null} namesIn={noNames} onSave={onSave} onCancel={() => {}} />
  </UnsavedEditsContext.Provider>
);

const heldEntry = (held: Map<string, UnsavedEntry>): UnsavedEntry => {
  const entry = [...held.values()][0];
  if (entry === undefined) throw new Error('the words are not held');
  return entry;
};

it('a refused save and then a stored one clear the not-saved line and let the words go, with the same words sent', async () => {
  const held = new Map<string, UnsavedEntry>();
  const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(formIn(held, onSave));
  fill();
  press('Save');
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect(held.size).toBe(1);
  press('Save');
  await act(async () => {});
  expect(screen.queryByRole('alert')).toBeNull();
  expect(held.size).toBe(0);
  expect(onSave.mock.calls[1]?.[0]).toMatchObject({ content: { kind: 'fact', text: WORDS } });
  expect((screen.getByLabelText(t('case_register.field.text')) as HTMLTextAreaElement).value).toBe(WORDS);
});

it('the guard\'s Save after a refusal sends the words again and releases them once they are stored', async () => {
  const held = new Map<string, UnsavedEntry>();
  const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(formIn(held, onSave));
  fill();
  press('Save');
  await act(async () => {});
  const entry = heldEntry(held);
  // The guard's own press: it is answered false while the new send is out, then the words are released.
  expect(entry.save()).toBe(false);
  await act(async () => {});
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(held.size).toBe(0);
  expect(entry.save()).toBe(true);
  expect(onSave).toHaveBeenCalledTimes(2);
});

it('the guard\'s Discard after a refusal empties the form, drops the not-saved line and takes the words off the guard', async () => {
  const held = new Map<string, UnsavedEntry>();
  const onSave = vi.fn().mockResolvedValue(false);
  render(formIn(held, onSave));
  fill();
  press('Save');
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  act(() => heldEntry(held).discard());
  expect((screen.getByLabelText(t('case_register.field.text')) as HTMLTextAreaElement).value).toBe('');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(held.size).toBe(0);
});

it('a Discard while a save is out leaves no words behind when the late answer is false and the next press sends', async () => {
  const held = new Map<string, UnsavedEntry>();
  const { onSave, answer } = pendingAnswer();
  render(formIn(held, onSave));
  fill();
  press('Save');
  act(() => heldEntry(held).discard());
  await act(async () => answer.settle(false));
  expect((screen.getByLabelText(t('case_register.field.text')) as HTMLTextAreaElement).value).toBe('');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(held.size).toBe(0);
  typeWords('A new sentence.');
  press('Save');
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(onSave.mock.calls[1]?.[0]).toMatchObject({ content: { text: 'A new sentence.' } });
});

it('words typed while a save is out stay in the form after a refusal and the guard sends those words next', async () => {
  const held = new Map<string, UnsavedEntry>();
  const { onSave, answer } = pendingAnswer();
  render(formIn(held, onSave));
  fill();
  press('Save');
  const later = 'The shop was sealed; the lock changed.';
  typeWords(later);
  await act(async () => answer.settle(false));
  expect((screen.getByLabelText(t('case_register.field.text')) as HTMLTextAreaElement).value).toBe(later);
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  heldEntry(held).save();
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(onSave.mock.calls[1]?.[0]).toMatchObject({ content: { text: later } });
});

it('a form closed while its save is out keeps the words typed after that send, held for the guard and sent', async () => {
  const held = new Map<string, UnsavedEntry>();
  const { onSave, answer } = pendingAnswer();
  const view = render(formIn(held, onSave));
  fill();
  press('Save');
  const later = 'Typed after the save went out.';
  typeWords(later);
  view.unmount();
  await act(async () => answer.settle(true));
  // The stored words are let go; the words typed after them are not stored and stay held.
  expect(held.size).toBe(1);
  heldEntry(held).save();
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(onSave.mock.calls[1]?.[0]).toMatchObject({ content: { text: later } });
});

it('a new date entry goes out with its date, its as-on date and its standing', async () => {
  const onSave = vi.fn(async () => true);
  render(<EntryForm t={t} kind="new" initial={null} problem={null} namesIn={noNames} onSave={onSave} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('radio', { name: t('case_register.kind.date') }));
  fill();
  fireEvent.change(dateInput(t('case_register.field.date')), { target: { value: '2031-01-09' } });
  fireEvent.change(dateInput(t('case_register.field.as_on')), { target: { value: '2031-02-01' } });
  press('Save');
  await act(async () => {});
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ kind: 'date', text: WORDS, date: '2031-01-09', asOn: '2031-02-01' }),
    standing: 'ours',
    source: expect.objectContaining({ kind: 'typed', document: 'Counter-affidavit' }),
  }), null, []);
});

it('changing a date entry keeps its date, as-on date and paper source and sends the reason chosen', async () => {
  const onSave = vi.fn(async () => true);
  const initial: EntryInput = {
    content: { kind: 'date', text: 'Notice served.', date: '2031-01-09', dateText: '9 January 2031', asOn: '2031-02-01' },
    standing: 'ours', by: null, source: { kind: 'paper', draftId: 'd1', title: 'Invented petition' },
  };
  render(<EntryForm t={t} kind="version" initial={initial} problem={null} namesIn={noNames} onSave={onSave} onCancel={() => {}} />);
  expect(dateInput(t('case_register.field.date')).value).toBe('2031-01-09');
  expect(dateInput(t('case_register.field.as_on')).value).toBe('2031-02-01');
  typeWords('Notice served on the tenth.');
  fireEvent.change(screen.getByLabelText(t('case_register.field.reason')), { target: { value: 'corrected' } });
  press('Save');
  await act(async () => {});
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ kind: 'date', text: 'Notice served on the tenth.', date: '2031-01-09', asOn: '2031-02-01' }),
    source: { kind: 'paper', draftId: 'd1', title: 'Invented petition' },
  }), 'corrected', []);
});

it('a refused save keeps the keyboard focus on Save, so the advocate can press it again from the keyboard', async () => {
  const held = new Map<string, UnsavedEntry>();
  const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(formIn(held, onSave));
  fill();
  const save = screen.getByRole('button', { name: 'Save' });
  save.focus();
  fireEvent.click(save);
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect(document.activeElement).toBe(save);
  expect(save).toBeEnabled();
  fireEvent.click(save);
  expect(onSave).toHaveBeenCalledTimes(2);
});

it('shows the labels of an order entry in Hindi from the catalogue, with the not-saved line when refused', async () => {
  const onSave = vi.fn(async () => false);
  render(<EntryForm t={hi} kind="new" initial={null} problem={null} namesIn={noNames} onSave={onSave} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('radio', { name: hi('case_register.kind.order') }));
  expect(screen.getByLabelText(hi('case_register.field.text'))).toBeVisible();
  expect(dateInput(hi('case_register.field.date'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.court'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.reference'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.finality'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.order_state'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.standing'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.document'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.paragraph'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.page'))).toBeVisible();
  expect(screen.getByLabelText(hi('case_register.field.source_date'))).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: hi('case_register.save') }));
  expect(await screen.findByRole('alert')).toHaveTextContent(hi('case_register.error.not_saved'));
  expect(screen.getByRole('button', { name: hi('case_register.cancel') })).toBeVisible();
});

it('shows the reason for a change in Hindi and its not-saved line when refused', async () => {
  const onSave = vi.fn(async () => false);
  const initial: EntryInput = {
    content: { kind: 'fact', text: 'The shop was sealed.', asOn: null },
    standing: 'ours', by: null, source: { kind: 'paper', draftId: 'd1', title: 'Invented petition' },
  };
  render(<EntryForm t={hi} kind="version" initial={initial} problem={null} namesIn={noNames} onSave={onSave} onCancel={() => {}} />);
  const reason = screen.getByLabelText(hi('case_register.field.reason'));
  expect(within(reason).getByRole('option', { name: hi('case_register.reason.later') })).toBeVisible();
  fireEvent.change(reason, { target: { value: 'later' } });
  fireEvent.click(screen.getByRole('button', { name: hi('case_register.save') }));
  expect(await screen.findByRole('alert')).toHaveTextContent(hi('case_register.error.not_saved'));
  expect(onSave).toHaveBeenCalledWith(expect.anything(), 'later', []);
});

it('keeps the date as the paper wrote it while only the words change, and drops it when the date changes', async () => {
  const onSave = vi.fn((_input: EntryInput) => Promise.resolve(true));
  const initial: EntryInput = {
    content: { kind: 'date', text: 'Notice served.', date: null, dateText: 'early January 2031', asOn: null },
    standing: 'ours', by: null, source: { kind: 'paper', draftId: 'd1', title: 'Invented petition' },
  };
  render(<EntryForm t={t} kind="version" initial={initial} problem={null} namesIn={noNames} onSave={onSave} onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText(t('case_register.field.reason')), { target: { value: 'corrected' } });
  typeWords('Notice served by post.');
  press('Save');
  await act(async () => {});
  expect(onSave.mock.calls[0]![0].content).toMatchObject({ date: null, dateText: 'early January 2031' });
  fireEvent.change(dateInput(t('case_register.field.date')), { target: { value: '2031-01-09' } });
  press('Save');
  await act(async () => {});
  expect(onSave.mock.calls[1]![0].content).toMatchObject({ date: '2031-01-09', dateText: '9 January 2031' });
});

it('a save the parent throws at once shows the not-saved line and lets the next press send again', async () => {
  const held = new Map<string, UnsavedEntry>();
  const onSave = vi.fn().mockImplementationOnce(() => { throw new Error('made-up fault'); }).mockResolvedValueOnce(true);
  render(formIn(held, onSave));
  fill();
  press('Save');
  await act(async () => {});
  expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  expect((screen.getByLabelText(t('case_register.field.text')) as HTMLTextAreaElement).value).toBe(WORDS);
  press('Save');
  await act(async () => {});
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(held.size).toBe(0);
});
