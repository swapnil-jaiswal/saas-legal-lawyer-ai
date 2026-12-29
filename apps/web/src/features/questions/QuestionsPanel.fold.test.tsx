import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { QuestionsPanel, resetPendingAnswers, resetQuestionFolds } from './QuestionsPanel';

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, over: Partial<Question> = {}): Question =>
  ({ id, origin: 'model', sectionId: 'facts', text, factKey: null, status: 'open', answer: null, createdAt: at,
    answeredAt: null, ...over });
const leftOut = q('g1', 'A drafted paragraph was left out: "The notice was served." It gave no fact to stand on.',
  { origin: 'grounding', leftOutReason: 'no_fact' });

const setup = (questions: Question[]) => {
  const onAnswer = vi.fn();
  const onDismiss = vi.fn();
  const props: QuestionsPanelProps = { questions, contradictions: [], limit: null, onAnswer, onDismiss };
  const view = render(<QuestionsPanel {...props} />);
  return { props, onAnswer, onDismiss, unmount: view.unmount };
};

beforeEach(() => { resetPendingAnswers(); resetQuestionFolds(); });

describe('QuestionsPanel: the first questions, then the rest folded', () => {
  it('shows first only what stops the paper, the others under a closed More questions (n)', () => {
    setup([q('q1', 'When did the notice come?'), leftOut, q('q2', 'Who signed the receipt?', { sectionId: 'grounds' })]);
    const open = within(screen.getByRole('list', { name: 'Open questions' }));
    expect(open.getAllByRole('listitem')).toHaveLength(1);
    expect(open.getByText(leftOut.text)).toBeInTheDocument();
    expect(screen.queryByText('When did the notice come?')).toBeNull();
    const more = screen.getByRole('button', { name: 'More questions (2)' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the folded questions and answers all of a group at once', async () => {
    const { onAnswer } = setup([leftOut, q('q1', 'When did the notice come?'),
      q('q2', 'When did the notice come?', { sectionId: 'grounds' })]);
    await userEvent.click(screen.getByRole('button', { name: 'More questions (1)' }));
    const more = within(screen.getByRole('list', { name: 'More questions' }));
    expect(more.getAllByRole('listitem')).toHaveLength(1);
    expect(more.getByText('Needed in: Facts, Grounds')).toBeInTheDocument();
    await userEvent.type(more.getByRole('textbox', { name: 'Answer' }), 'On 3 March');
    await userEvent.click(more.getByRole('button', { name: 'Save answer' }));
    expect(onAnswer.mock.calls).toEqual([['q1', 'On 3 March'], ['q2', 'On 3 March']]);
  });

  it('remembers the fold while the paper is open', async () => {
    const questions = [leftOut, q('q1', 'When did the notice come?')];
    const first = setup(questions);
    await userEvent.click(screen.getByRole('button', { name: 'More questions (1)' }));
    first.unmount();
    setup(questions);
    expect(screen.getByRole('list', { name: 'More questions' })).toBeInTheDocument();
  });

  it('leaves the rest with one button, can be undone, and dismisses nothing', async () => {
    const { onDismiss } = setup([leftOut, q('q1', 'When did the notice come?')]);
    await userEvent.click(screen.getByRole('button', { name: 'More questions (1)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Leave the rest' }));
    expect(screen.queryByRole('button', { name: 'More questions (1)' })).toBeNull();
    expect(screen.queryByText('When did the notice come?')).toBeNull();
    expect(onDismiss).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('list', { name: 'More questions' })).toBeInTheDocument();
    expect(screen.getByText('When did the notice come?')).toBeInTheDocument();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('still says no open questions when there are none at all', () => {
    setup([]);
    expect(screen.getByText('No open questions')).toBeInTheDocument();
  });
});
