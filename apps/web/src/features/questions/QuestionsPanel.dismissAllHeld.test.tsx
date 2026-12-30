// Dismiss all in this section asks nothing: a question holding typed, unsaved words stays open with its words, every
// other question of the section is dismissed, the note says how many of each, and Undo brings back the dismissed ones.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { MatterBodyV1, Question } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { QuestionsPanel, resetPendingAnswers, resetQuestionFolds } from './QuestionsPanel';
import { answerQuestionGroup, dismissQuestionGroup, restoreQuestions } from './questionGroups';
import { UnsavedEditsContext, useUnsavedGuard } from '../../app/unsavedEdits';

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, over: Partial<Question> = {}): Question =>
  ({ id, origin: 'model', sectionId: 'facts', text, factKey: null, status: 'open', answer: null, createdAt: at,
    answeredAt: null, ...over });
let seq = 0;
const newId = (): string => `inv-${(seq += 1)}`;

interface Probe { edits: { pending(): readonly string[] } | null; guard: ((action: () => void) => boolean) | null;
  left: number; dismissed: string[]; restored: string[] }

const Live = ({ initial, probe }: { initial: Question[]; probe: Probe }) => {
  const [matter, setMatter] = useState<MatterBodyV1>(() => ({ ...emptyMatter(), questions: initial }));
  const { edits, guard, choice } = useUnsavedGuard();
  probe.edits = edits;
  probe.guard = guard;
  return (
    <UnsavedEditsContext.Provider value={edits}>
      <QuestionsPanel questions={matter.questions} matter={matter} contradictions={[]} limit={null}
        onAnswer={(id, answer) => setMatter((m) => answerQuestionGroup(m, id, answer, at, newId))}
        onDismiss={(id) => { probe.dismissed.push(id); setMatter((m) => dismissQuestionGroup(m, id)); }}
        onRestore={(id) => { probe.restored.push(id); setMatter((m) => restoreQuestions(m, [id])); }} />
      <button type="button" onClick={() => { guard(() => { probe.left += 1; }); }}>Leave</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
};

const probeOf = (): Probe => ({ edits: null, guard: null, left: 0, dismissed: [], restored: [] });
const answerBox = (text: string): HTMLElement =>
  within(screen.getByText(text).closest('li') as HTMLElement).getByRole('textbox', { name: 'Answer' });
const openFacts = async (): Promise<void> => { await userEvent.click(screen.getByRole('button', { name: /^Facts \(/ })); };
const unfinished = (): HTMLElement | null => screen.queryByRole('group', { name: 'You have an unfinished edit.' });
const statusText = (): string => screen.getByRole('status').textContent ?? '';

beforeEach(() => { resetPendingAnswers(); resetQuestionFolds(); seq = 0; });

describe('QuestionsPanel: Dismiss all in this section and typed words', () => {
  const qs = [q('q1', 'When did the notice come?'), q('q2', 'Who signed the receipt?'),
    q('q3', 'Where was it sent?'), q('q4', 'Who received it?')];

  it('asks nothing, leaves the question with typed words open with its words, dismisses the rest and says so', async () => {
    const probe = probeOf();
    render(<Live initial={qs} probe={probe} />);
    await openFacts();
    fireEvent.change(answerBox('When did the notice come?'), { target: { value: 'On 3 March' } });
    expect(probe.edits?.pending()).toEqual(['question:q1']);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(unfinished()).not.toBeInTheDocument();
    expect(answerBox('When did the notice come?')).toHaveValue('On 3 March');
    expect(probe.edits?.pending()).toEqual(['question:q1']);
    expect(statusText()).toBe('Dismissed 3 in Facts. 1 with unsaved words stays open. Undo');
    expect(screen.getByRole('button', { name: 'Dismissed (3)' })).toBeInTheDocument();
    expect(screen.queryByText('Who signed the receipt?')).not.toBeInTheDocument();
    expect(probe.dismissed).toEqual(['q2', 'q3', 'q4']);
    // Undo brings back the dismissed questions only; the one holding words never left.
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(probe.restored).toEqual(['q2', 'q3', 'q4']);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(answerBox('When did the notice come?')).toHaveValue('On 3 March');
    expect(answerBox('Who signed the receipt?')).toHaveValue('');
    // Leaving still asks about the words kept in the open question.
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(unfinished()).toBeInTheDocument();
    expect(probe.left).toBe(0);
  });

  it('says two questions with unsaved words stay open, in the plural', async () => {
    const probe = probeOf();
    render(<Live initial={qs.slice(0, 3)} probe={probe} />);
    await openFacts();
    fireEvent.change(answerBox('When did the notice come?'), { target: { value: 'On 3 March' } });
    fireEvent.change(answerBox('Who signed the receipt?'), { target: { value: 'Ramesh' } });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(statusText()).toBe('Dismissed 1 in Facts. 2 with unsaved words stay open. Undo');
    expect(answerBox('When did the notice come?')).toHaveValue('On 3 March');
    expect(answerBox('Who signed the receipt?')).toHaveValue('Ramesh');
    expect(probe.edits?.pending()).toEqual(['question:q1', 'question:q2']);
    expect(probe.dismissed).toEqual(['q3']);
  });

  it('dismisses all at once when no typed words are held and says just the count', async () => {
    const probe = probeOf();
    render(<Live initial={qs} probe={probe} />);
    await openFacts();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(unfinished()).not.toBeInTheDocument();
    expect(statusText()).toBe('Dismissed 4 in Facts. Undo');
    expect(probe.edits?.pending()).toEqual([]);
    expect(probe.dismissed).toEqual(['q1', 'q2', 'q3', 'q4']);
  });

  it('does not count spaces only as words and dismisses that question', async () => {
    const probe = probeOf();
    render(<Live initial={qs} probe={probe} />);
    await openFacts();
    fireEvent.change(answerBox('Who signed the receipt?'), { target: { value: '   ' } });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(statusText()).toBe('Dismissed 4 in Facts. Undo');
    expect(probe.edits?.pending()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Dismissed (4)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await openFacts();
    expect(answerBox('Who signed the receipt?')).toHaveValue('');
  });

  it('keeps a same-text question asked in two sections open whole, and a press that dismisses nothing says nothing', async () => {
    const probe = probeOf();
    const twice = [q('g1', 'When did the notice come?'), q('g2', 'When did the notice come?', { sectionId: 'grounds' })];
    render(<Live initial={twice} probe={probe} />);
    await openFacts();
    fireEvent.change(answerBox('When did the notice come?'), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(probe.dismissed).toEqual([]);
    expect(answerBox('When did the notice come?')).toHaveValue('On 3 March');
  });

  it('keeps the earlier note and Undo when a second press dismisses nothing', async () => {
    const probe = probeOf();
    render(<Live initial={qs} probe={probe} />);
    await openFacts();
    fireEvent.change(answerBox('When did the notice come?'), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(statusText()).toBe('Dismissed 3 in Facts. 1 with unsaved words stays open. Undo');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(statusText()).toBe('Dismissed 3 in Facts. 1 with unsaved words stays open. Undo');
    expect(probe.dismissed).toEqual(['q2', 'q3', 'q4']);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(probe.restored).toEqual(['q2', 'q3', 'q4']);
  });

  it('counts questions, not rows, in the note for both numbers', async () => {
    const probe = probeOf();
    const dup = [q('d1', 'When did the notice come?'), q('d2', 'When did the notice come?'),
      q('o1', 'Who signed the receipt?')];
    const first = render(<Live initial={dup} probe={probe} />);
    await openFacts();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(statusText()).toBe('Dismissed 3 in Facts. Undo');
    expect(probe.dismissed).toEqual(['d1', 'd2', 'o1']);
    first.unmount();

    const probe2 = probeOf();
    render(<Live initial={dup} probe={probe2} />);
    await openFacts();
    fireEvent.change(answerBox('When did the notice come?'), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(statusText()).toBe('Dismissed 1 in Facts. 2 with unsaved words stay open. Undo');
    expect(probe2.dismissed).toEqual(['o1']);
  });

  it('drops the unsaved-words part of the note once the held question saves or is dismissed on its row', async () => {
    const probe = probeOf();
    const first = render(<Live initial={qs} probe={probe} />);
    await openFacts();
    fireEvent.change(answerBox('When did the notice come?'), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save answer' }));
    expect(statusText()).toBe('Dismissed 3 in Facts. Undo');
    expect(probe.dismissed).toEqual(['q2', 'q3', 'q4']);
    first.unmount();
    resetQuestionFolds();

    const probe2 = probeOf();
    render(<Live initial={qs} probe={probe2} />);
    await openFacts();
    fireEvent.change(answerBox('When did the notice come?'), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    await userEvent.click(within(screen.getByText('When did the notice come?').closest('li') as HTMLElement)
      .getByRole('button', { name: 'Dismiss' }));
    expect(statusText()).toBe('Dismissed 3 in Facts. Undo');
    expect(probe2.dismissed).toEqual(['q2', 'q3', 'q4', 'q1']);
  });

  it('says the note in Hindi with the plural', async () => {
    const questions = [q('h1', 'When did the notice come?'), q('h2', 'Who signed the receipt?'),
      q('h3', 'Where was it sent?'), q('h4', 'Who received it?')];
    const onDismiss = vi.fn();
    const { container } = renderHindi(
      <QuestionsPanel questions={questions} contradictions={[]} limit={null} onAnswer={vi.fn()} onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole('button', { name: 'तथ्य के प्रश्न (4)' }));
    const box = (text: string): HTMLElement =>
      within(screen.getByText(text).closest('li') as HTMLElement).getByRole('textbox', { name: 'उत्तर' });
    fireEvent.change(box('When did the notice come?'), { target: { value: 'On 3 March' } });
    fireEvent.change(box('Who signed the receipt?'), { target: { value: 'Ramesh' } });
    await userEvent.click(screen.getByRole('button', { name: 'इस खंड में सभी खारिज करें' }));
    expect(statusText()).toBe('तथ्य में 2 खारिज किए गए। 2 में बिना सहेजे शब्द हैं, वे खुले रहते हैं। वापस लाएँ');
    expect(onDismiss.mock.calls).toEqual([['h3'], ['h4']]);
    expect(englishLeft(container, [...questions.map((one) => one.text), 'On 3 March', 'Ramesh'])).toEqual([]);
  });
});
