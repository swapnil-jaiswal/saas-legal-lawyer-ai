import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { renderHindi } from '../../i18n/testing';
import { QuestionsPanel } from './QuestionsPanel';

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, sectionId: Question['sectionId'] = 'facts'): Question =>
  ({ id, origin: 'grounding', sectionId, text, factKey: null, status: 'open', answer: null, createdAt: at,
    answeredAt: null });

const setup = (questions: Question[]) => {
  const onAnswer = vi.fn();
  const onDismiss = vi.fn();
  const props: QuestionsPanelProps = { questions, contradictions: [], limit: null, onAnswer, onDismiss };
  render(<QuestionsPanel {...props} />);
  return { onAnswer, onDismiss, open: within(screen.getByRole('list', { name: 'Open questions' })) };
};

describe('QuestionsPanel groups one question asked for several sections', () => {
  it('shows the same question once with the sections that need it', () => {
    const { open } = setup([
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'When did the notice come?', 'grounds'),
    ]);
    expect(open.getAllByRole('listitem')).toHaveLength(1);
    expect(open.getAllByText('When did the notice come?')).toHaveLength(1);
    expect(open.getByText('Needed in: Facts, Grounds')).toBeInTheDocument();
  });

  it('puts near-identical questions together and answering the shown one answers all of them', async () => {
    const { open, onAnswer } = setup([
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'when did the notice come', 'grounds'),
    ]);
    expect(open.getAllByRole('listitem')).toHaveLength(1);
    expect(open.getByText('Needed in: Facts, Grounds')).toBeInTheDocument();
    await userEvent.type(open.getByRole('textbox', { name: 'Answer' }), 'On 3 March');
    await userEvent.click(open.getByRole('button', { name: 'Save answer' }));
    expect(onAnswer.mock.calls).toEqual([['q1', 'On 3 March'], ['q2', 'On 3 March']]);
  });

  it('never puts different questions together', () => {
    const { open } = setup([
      q('q1', 'When did the notice come?', 'facts'),
      q('q2', 'When did the order come?', 'grounds'),
    ]);
    expect(open.getAllByRole('listitem')).toHaveLength(2);
    expect(open.getByText('When did the notice come?')).toBeInTheDocument();
    expect(open.getByText('When did the order come?')).toBeInTheDocument();
  });

  it('names a replication reply section in the replication’s own words', () => {
    const { open } = setup([q('q1', 'Which reply this answers', 'reply')]);
    expect(open.getByText('Needed in: Reply to the written statement')).toBeInTheDocument();
  });

  it('reads the sections line in Hindi too', () => {
    const questions = [q('q1', 'When did the notice come?', 'facts'), q('q2', 'When did the notice come?', 'grounds')];
    const props: QuestionsPanelProps = { questions, contradictions: [], limit: null, onAnswer: vi.fn(),
      onDismiss: vi.fn() };
    renderHindi(<QuestionsPanel {...props} />);
    const open = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    expect(open.getByText(translate('hi', 'interview.needed_in', { sections: 'तथ्य, आधार' }))).toBeInTheDocument();
  });
});
