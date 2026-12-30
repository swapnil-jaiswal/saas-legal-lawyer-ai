// Expects export QuestionsPanel: React component taking QuestionsPanelProps (apps/web/src/contract.ts) from './QuestionsPanel'.
// Labels: a list "Open questions" (one item per open question, each with a text box "Answer" and buttons "Save answer"
// and "Dismiss"); answered questions sit collapsed under a disclosure "Answered questions" (not visible until opened);
// a separate list "Contradictions" showing each message. With a limit, a counter reads "Questions: <n> of <total>"
// (n = every question in the list) and, once n ≥ total − warnRemaining, a status reads "<total − n> questions left
// before the limit". Nothing is disabled by the limit in stage 2.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentType } from 'react';
import type { QuestionsPanelProps } from '../../contract';
import type { Question } from '@arzi/core/matter';

const modPath = './QuestionsPanel';
const { QuestionsPanel, resetPendingAnswers } = (await import(/* @vite-ignore */ modPath)) as {
  QuestionsPanel: ComponentType<QuestionsPanelProps & { showHeading?: boolean }>; resetPendingAnswers(): void;
};

beforeEach(() => {
  resetPendingAnswers();
});

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, status: Question['status'] = 'open', answer: string | null = null): Question =>
  ({ id, origin: 'grounding', sectionId: 'facts', text, factKey: null, status, answer, createdAt: at, answeredAt: answer ? at : null });
const open1 = q('q1', 'When did Zorvan Quillfeather receive the order?');
const answered = q('q2', 'Who signed for Mirel Tandakar?', 'answered', 'The clerk');
const dismissed = q('q3', 'Was there an appeal?', 'dismissed');
const many = (n: number) => Array.from({ length: n }, (_, i) => q(`m${i}`, `Question number ${i}`));

function setup(over: Partial<QuestionsPanelProps> = {}) {
  const props: QuestionsPanelProps = { questions: [open1, answered, dismissed], contradictions: [], limit: null,
    onAnswer: vi.fn(), onDismiss: vi.fn(), ...over };
  const view = render(<QuestionsPanel {...props} />);
  return { ...props, unmount: view.unmount };
}
const openList = () => within(screen.getByRole('list', { name: 'Open questions' }));

describe('QuestionsPanel', () => {
  it('lists only open questions as open', () => {
    setup();
    expect(openList().getAllByRole('listitem')).toHaveLength(1);
    expect(openList().getByText(open1.text)).toBeInTheDocument();
  });

  it('answers a question', async () => {
    const p = setup();
    fireEvent.change(openList().getByRole('textbox', { name: 'Answer' }), { target: { value: 'On 3 March' } });
    await userEvent.click(openList().getByRole('button', { name: 'Save answer' }));
    expect(p.onAnswer).toHaveBeenCalledWith('q1', 'On 3 March');
  });

  it('keeps an unfinished answer across a tab switch, ready to save', async () => {
    const fresh = (): Question[] => [q('q-unsaved', 'When was the order served?')];
    const first = setup({ questions: fresh() });
    fireEvent.change(openList().getByRole('textbox', { name: 'Answer' }), { target: { value: 'On 5 March' } });
    first.unmount();
    const p = setup({ questions: fresh() });
    expect(openList().getByRole('textbox', { name: 'Answer' })).toHaveValue('On 5 March');
    expect(openList().getByRole('button', { name: 'Save answer' })).toBeInTheDocument();
    expect(openList().getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
    await userEvent.click(openList().getByRole('button', { name: 'Save answer' }));
    expect(p.onAnswer).toHaveBeenCalledWith('q-unsaved', 'On 5 March');
  });

  it('dismisses a question', async () => {
    const p = setup();
    await userEvent.click(openList().getByRole('button', { name: 'Dismiss' }));
    expect(p.onDismiss).toHaveBeenCalledWith('q1');
  });

  it('keeps answered questions collapsed', () => {
    setup();
    const el = screen.queryByText(answered.text);
    if (el) expect(el).not.toBeVisible();
    expect(screen.getByText('Answered questions')).toBeInTheDocument();
  });

  it('says how much of the document the check reads', () => {
    setup({ contradictionCoverage: 'partial' } as Partial<QuestionsPanelProps>);
    expect(screen.getByText(/reads only some sections of this draft/)).toBeInTheDocument();
    expect(screen.queryByText('No contradictions found in the drafted paragraphs')).not.toBeInTheDocument();
  });

  it('says the check reads nothing of a document it does not cover', () => {
    setup({ contradictionCoverage: 'none' } as Partial<QuestionsPanelProps>);
    expect(screen.getByText(/reads none of the sections/)).toBeInTheDocument();
    expect(screen.queryByText('No contradictions found in the drafted paragraphs')).not.toBeInTheDocument();
  });

  it('lists contradictions apart from questions', () => {
    setup({ contradictions: [{ id: 'k1', kind: 'annexure_unknown', sectionIds: ['facts'], paragraphIds: ['p1'], message: 'Annexure not in the list' }] });
    expect(within(screen.getByRole('list', { name: 'Contradictions' })).getByText('Annexure not in the list')).toBeInTheDocument();
    expect(openList().queryByText('Annexure not in the list')).not.toBeInTheDocument();
  });

  it('gives the Questions and Contradictions headings one class, size and icon style', () => {
    setup({ contradictions: [{ id: 'k1', kind: 'annexure_unknown', sectionIds: ['facts'], paragraphIds: ['p1'], message: 'Annexure not in the list' }] });
    const questions = screen.getByRole('heading', { name: /^Questions/ });
    const contradictions = screen.getByRole('heading', { name: 'Contradictions' });
    expect(questions.className).toBe(contradictions.className);
    expect(questions.className).toContain('section-title');
    expect(questions.style.fontSize).toBe(contradictions.style.fontSize);
    for (const heading of [questions, contradictions]) {
      const icon = heading.querySelector('svg');
      expect(icon).not.toBeNull();
      expect(icon?.getAttribute('width')).toBe('18');
      expect(icon?.getAttribute('height')).toBe('18');
    }
  });

  it('hides the counter when there is no limit', () => {
    setup();
    expect(screen.queryByText(/Questions: \d+ of/)).not.toBeInTheDocument();
  });

  it('shows the counter and no warning before total minus warnRemaining', () => {
    setup({ questions: many(7), limit: { total: 10, warnRemaining: 2 } });
    expect(screen.getByText('Questions: 7 of 10')).toBeInTheDocument();
    expect(screen.queryByText(/questions left before the limit/)).not.toBeInTheDocument();
  });

  it('warns at total minus warnRemaining and blocks nothing', () => {
    setup({ questions: many(8), limit: { total: 10, warnRemaining: 2 } });
    expect(screen.getByText('2 questions left before the limit')).toBeInTheDocument();
    for (const b of openList().getAllByRole('button', { name: 'Dismiss' })) expect(b).toBeEnabled();
    for (const t of openList().getAllByRole('textbox', { name: 'Answer' })) expect(t).toBeEnabled();
  });

  it('draws its h2 Questions inside the panel only when showHeading is true', () => {
    const base: QuestionsPanelProps = { questions: [open1], contradictions: [], limit: null,
      onAnswer: vi.fn(), onDismiss: vi.fn() };
    const { rerender } = render(<QuestionsPanel {...base} />);
    expect(screen.queryByRole('heading', { level: 2, name: 'Questions' })).not.toBeInTheDocument();
    rerender(<QuestionsPanel {...base} showHeading />);
    expect(screen.getByRole('heading', { level: 2, name: 'Questions' })).toBeInTheDocument();
  });
});

describe('QuestionsPanel: the keyboard after a question leaves the list', () => {
  const two = [q('q1', 'When was the order received?'), q('q2', 'Was a hearing given?')];
  const Live = () => {
    const [questions, setQuestions] = useState(two);
    const close = (id: string, status: Question['status']) =>
      setQuestions((all) => all.map((one) => (one.id === id ? { ...one, status } : one)));
    return <QuestionsPanel questions={questions} contradictions={[]} limit={null}
      onAnswer={(id) => close(id, 'answered')} onDismiss={(id) => close(id, 'dismissed')} />;
  };

  it.each(['Save answer', 'Dismiss'])('goes to the next question, then to the panel heading (%s)', async (press) => {
    render(<Live />);
    for (const next of ['Was a hearing given?', null]) {
      const item = within(openList().getAllByRole('listitem')[0]!);
      await userEvent.type(item.getByRole('textbox', { name: 'Answer' }), 'Yes');
      await userEvent.click(item.getByRole('button', { name: press }));
      if (next !== null) expect(openList().getByRole('listitem')).toHaveFocus();
      else expect(screen.getByRole('heading', { level: 3, name: /^Questions/ })).toHaveFocus();
    }
  });

  it('tells each box and button which question it belongs to', () => {
    render(<Live />);
    for (const [index, item] of openList().getAllByRole('listitem').entries()) {
      const text = two[index]!.text;
      expect(within(item).getByRole('textbox', { name: 'Answer' })).toHaveAccessibleDescription(text);
      expect(within(item).getByRole('button', { name: 'Save answer' })).toHaveAccessibleDescription(text);
      expect(within(item).getByRole('button', { name: 'Dismiss' })).toHaveAccessibleDescription(text);
    }
  });
});
