// Repair round: typed source words are never dropped, refusals name their cause, dates are stored in words.
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { factOf, versionOf } from '@arzi/core/caseFixtures';
import type { EntryProblem } from '@arzi/core/caseEntries';
import type { EntryInput } from '@arzi/core/caseEntries';
import { EntryForm } from './EntryForm';
import { t } from './testWords';

const paperInitial = (): EntryInput => {
  const v = versionOf('v1', { source: { kind: 'paper', draftId: 'd1', title: 'Invented petition' } });
  return { content: factOf('Old words.'), standing: 'ours', by: null, source: v.source };
};

it('a version keeps a paragraph typed without a document as a typed source so the core can refuse it', () => {
  const onSave = vi.fn(() => Promise.resolve(true));
  render(<EntryForm t={t} kind="version" initial={paperInitial()} problem={null} namesIn={() => []} onSave={onSave} onCancel={() => {}} />);
  fireEvent.change(screen.getByLabelText('Paragraph'), { target: { value: '4' } });
  fireEvent.change(screen.getByLabelText('Page'), { target: { value: '12' } });
  fireEvent.change(screen.getByLabelText('Reason for the change'), { target: { value: 'corrected' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    source: { kind: 'typed', document: '', paragraph: '4', page: '12', date: null } }), 'corrected', []);
});

it('each refusal shows its own sentence, and the limits show the count', () => {
  const cases: [EntryProblem, RegExp][] = [
    ['no_reason', /Choose a reason for the change\./],
    ['empty', /Write the words of the entry\./],
    ['other_kind', /different kind of entry/],
    ['deleted', /This case was deleted\./],
    ['unknown_entry', /no longer in the register/],
    ['entry_limit', /at most 500 entries\. This one has 500\./],
    ['version_limit', /at most 50 versions\. This one has 50\./],
  ];
  const { rerender } = render(<EntryForm t={t} kind="version" initial={paperInitial()} problem={null} counts={{ entries: 500, versions: 50 }}
    namesIn={() => []} onSave={() => Promise.resolve(false)} onCancel={() => {}} />);
  for (const [problem, words] of cases) {
    rerender(<EntryForm t={t} kind="version" initial={paperInitial()} problem={problem} counts={{ entries: 500, versions: 50 }}
      namesIn={() => []} onSave={() => Promise.resolve(false)} onCancel={() => {}} />);
    expect(screen.getByRole('alert').textContent).toMatch(words);
  }
});

it('the date of an entry is stored in words, not as the raw stored date', () => {
  const onSave = vi.fn(() => Promise.resolve(true));
  render(<EntryForm t={t} kind="new" initial={null} problem={null} namesIn={() => []} onSave={onSave} onCancel={() => {}} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Date' }));
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'Notice served' } });
  fireEvent.change(screen.getByLabelText('Date', { selector: 'input[type="date"]' }), { target: { value: '2031-01-09' } });
  fireEvent.change(screen.getByLabelText('Standing'), { target: { value: 'ours' } });
  fireEvent.change(screen.getByLabelText('Source document'), { target: { value: 'Notice' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
    content: { kind: 'date', text: 'Notice served', date: '2031-01-09', dateText: '9 January 2031', asOn: null } }), null, []);
});
