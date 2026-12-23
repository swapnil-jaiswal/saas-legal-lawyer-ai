// The question for a paper: one row for each word, every sentence shown and nothing goes on while a row is open.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../../contractNext';
import { englishLeft, renderHindi } from '../../../i18n/testing';
import { t } from '../testWords';
import type { AskRow, HideOrLeaveCardProps } from './contract';
import { HideOrLeaveCard } from './HideOrLeaveCard';

const row = (over: Partial<AskRow> = {}): AskRow => ({ id: 'r1', word: 'Mirel', joined: [], people: ['Mirel Tandakar'], alsoVisible: null,
  sentences: [{ text: 'Mirel came home.', marks: [[0, 5]] }], answer: null, askedAgain: false, ...over });
const second = row({ id: 'r2', word: 'Vayalor', people: ['Kestrin Vayalor'], sentences: [{ text: 'The Vayalor road.', marks: [[4, 11]] }] });
const setup = (over: Partial<Pick<HideOrLeaveCardProps, 'rows' | 'busy'>> = {}) => {
  const spies = { onAnswer: vi.fn(), onContinue: vi.fn(), onCancel: vi.fn() };
  return { ...spies, ...render(<HideOrLeaveCard t={t} rows={[row(), second]} busy={false} {...spies} {...over} />) };
};
const group = (word: string) => screen.getByRole('group', { name: `Hide or leave ${word}?` });
const press = (word: string, name: string) => fireEvent.click(within(group(word)).getByRole('radio', { name }));
const go = () => screen.getByRole('button', { name: 'Continue' });

it('asks once for each word, with nothing chosen, and hands over the row and the answer', () => {
  const { onAnswer } = setup();
  for (const one of screen.getAllByRole('radio')) expect(one).not.toBeChecked();
  press('Mirel', 'Hide in this paper');
  press('Vayalor', 'Leave in these sentences');
  expect(onAnswer.mock.calls).toEqual([['r1', 'hide'], ['r2', 'leave']]);
});
it('shows every sentence of a word whole, with the word marked', () => {
  const sentences = Array.from({ length: 14 }, (_, i) => ({ text: `Mirel spoke on day ${i + 1}.`, marks: [[0, 5]] as [number, number][] }));
  const { container } = setup({ rows: [row({ sentences })] });
  for (const one of sentences) expect(container.textContent).toContain(one.text);
  expect(container.querySelectorAll('mark')).toHaveLength(14);
  expect(screen.getByText('In 14 sentences')).toBeInTheDocument();
});
it('does not go on while a row is open: it says how many are left and moves to the first of them', () => {
  const { onContinue } = setup({ rows: [row({ answer: 'hide' }), second] });
  expect(screen.getByText('One answer is still needed.')).toBeInTheDocument();
  fireEvent.click(go());
  expect(onContinue).not.toHaveBeenCalled();
  expect(group('Vayalor')).toContainElement(document.activeElement as HTMLElement);
});
it('goes on once every row is answered, and an answer can still be changed', () => {
  const onContinue = vi.fn();
  const Host = () => {
    const [rows, setRows] = useState<AskRow[]>([row(), second]);
    return <HideOrLeaveCard t={t} rows={rows} busy={false} onContinue={onContinue} onCancel={() => {}}
      onAnswer={(id, answer) => setRows((all) => all.map((one) => (one.id === id ? { ...one, answer } : one)))} />;
  };
  render(<Host />);
  expect(screen.getByText('2 answers are still needed.')).toBeInTheDocument();
  press('Mirel', 'Leave in these sentences');
  press('Vayalor', 'Hide in this paper');
  press('Mirel', 'Hide in this paper');
  expect(within(group('Mirel')).getByRole('radio', { name: 'Hide in this paper' })).toBeChecked();
  expect(screen.getByText('Every question is answered.')).toBeInTheDocument();
  fireEvent.click(go());
  expect(onContinue).toHaveBeenCalledTimes(1);
});
it('says whose word it is, when names share it, when an open party uses it, which longer words it covers and why it is asked again', () => {
  setup({ rows: [row(), row({ id: 'r2', word: 'Vayalor', people: ['Kestrin Vayalor', 'Orlen Vayalor'], alsoVisible: 'Vayalor Traders',
    joined: ['Vayalorpur', 'Vayalorwala'], askedAgain: true })] });
  expect(screen.getByText('May stand for Mirel Tandakar')).toBeInTheDocument();
  expect(screen.getByText('More than one name has this word: Kestrin Vayalor and Orlen Vayalor')).toBeInTheDocument();
  expect(screen.getByText('Vayalor Traders, whose name is shown openly, also uses this word.')).toBeInTheDocument();
  expect(screen.getByText('This begins with Vayalor, which is already hidden.')).toBeInTheDocument();
  expect(group('Vayalorpur, Vayalorwala')).toBeInTheDocument();
  expect(screen.getAllByText(/^You answered this before/)).toHaveLength(1);
});
it('takes no answer and does not go on while the host works, but can always be left', () => {
  const { onAnswer, onContinue, onCancel } = setup({ busy: true, rows: [row({ answer: 'hide' })] });
  for (const one of screen.getAllByRole('radio')) expect(one).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Working…' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onAnswer).not.toHaveBeenCalled();
  expect(onContinue).not.toHaveBeenCalled();
  expect(onCancel).toHaveBeenCalledTimes(1);
});
it('has an empty state that can go on', () => {
  const { onContinue } = setup({ rows: [] });
  expect(screen.getByText('No word needs your answer.')).toBeInTheDocument();
  expect(screen.queryByText('Every question is answered.')).toBeNull();
  fireEvent.click(go());
  expect(onContinue).toHaveBeenCalledTimes(1);
});
it('takes the focus when it opens and Escape cancels it', () => {
  const { onCancel } = setup();
  const card = screen.getByRole('region', { name: 'Hide or leave these words?' });
  expect(card).toHaveFocus();
  fireEvent.keyDown(card, { key: 'Escape' });
  expect(onCancel).toHaveBeenCalledTimes(1);
});
it('leaves no English on the Hindi screen', () => {
  const hi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
  const { container } = renderHindi(<HideOrLeaveCard t={hi} busy={false} onAnswer={() => {}} onContinue={() => {}} onCancel={() => {}}
    rows={[row({ word: 'मिरेल', people: ['मिरेल टंडाकर', 'मिरेल पेलिथ'], alsoVisible: 'मिरेल ट्रेडर्स', joined: ['मिरेलपुर'], askedAgain: true,
      sentences: [{ text: 'मिरेल आया।', marks: [[0, 5]] }, { text: 'मिरेल गया।', marks: [] }] })]} />);
  expect(englishLeft(container)).toEqual([]);
});
it('ties the text to its question for a screen reader', () => {
  setup();
  expect(group('Mirel')).toHaveAccessibleDescription(expect.stringContaining('Mirel came home.'));
});
