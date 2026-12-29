import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import type { MatterBodyV1, Question } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { QuestionsPanel, resetPendingAnswers, resetQuestionFolds } from './QuestionsPanel';

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, over: Partial<Question> = {}): Question =>
  ({ id, origin: 'model', sectionId: 'facts', text, factKey: null, status: 'open', answer: null, createdAt: at,
    answeredAt: null, ...over });
const leftOut = q('g1', 'A drafted paragraph was left out: "The notice was served." It gave no fact to stand on.',
  { origin: 'grounding', leftOutReason: 'no_fact' });

const setup = (questions: Question[], matter?: MatterBodyV1) => {
  const onAnswer = vi.fn();
  const onDismiss = vi.fn();
  const props: ComponentProps<typeof QuestionsPanel> = { questions, contradictions: [], limit: null, onAnswer, onDismiss, matter };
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

  it('folds a question that seems answered, names the place, and does not count it as open', async () => {
    const matter = {
      ...emptyMatter(),
      parties: [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Ram Kumar', aliases: [], description: '' }],
    };
    setup([q('q1', 'Who is Ram Kumar?')], matter);
    expect(within(screen.getByRole('list', { name: 'Open questions' })).queryAllByRole('listitem')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'More questions (1)' }));
    const more = within(screen.getByRole('list', { name: 'More questions' }));
    expect(more.getByText('Who is Ram Kumar?')).toBeInTheDocument();
    expect(more.getByText('Seems answered in: Parties')).toBeInTheDocument();
  });

  it('shows a question that stops the paper first and unfolded whatever the party sheet holds', () => {
    const matter = {
      ...emptyMatter(),
      parties: [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Ram Kumar', aliases: [], description: '' }],
    };
    setup([q('q1', 'Who is Ram Kumar?', { factKey: 'clientName' })], matter);
    const open = within(screen.getByRole('list', { name: 'Open questions' }));
    expect(open.getAllByRole('listitem')).toHaveLength(1);
    expect(open.getByText('Who is Ram Kumar?')).toBeInTheDocument();
    expect(screen.queryByText('Seems answered in: Parties')).toBeNull();
    expect(screen.queryByRole('button', { name: /More questions/ })).toBeNull();
  });

  it('folds an open question whose text was answered, dates the answer and offers it again', async () => {
    const matter = {
      ...emptyMatter(),
      questions: [
        q('a1', 'Was the notice served?', { status: 'answered', answer: 'On 3 March', answeredAt: at }),
        q('o1', 'Was the notice served?', { origin: 'citation' }),
      ],
    };
    const { onAnswer } = setup(matter.questions, matter);
    expect(within(screen.getByRole('list', { name: 'Open questions' })).queryAllByRole('listitem')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'More questions (1)' }));
    const more = within(screen.getByRole('list', { name: 'More questions' }));
    expect(more.getByText('Was the notice served?')).toBeInTheDocument();
    expect(more.getByText('You answered this on 1 March 2026')).toBeInTheDocument();
    await userEvent.click(more.getByRole('button', { name: 'Use the same answer' }));
    expect(onAnswer.mock.calls).toEqual([['o1', 'On 3 March']]);
  });

  it('still says no open questions when there are none at all', () => {
    setup([]);
    expect(screen.getByText('No open questions')).toBeInTheDocument();
  });
});
