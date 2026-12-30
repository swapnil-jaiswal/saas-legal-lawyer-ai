import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import type { MatterBodyV1, Question } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { QuestionsPanel, resetPendingAnswers, resetQuestionFolds } from './QuestionsPanel';
import { QuestionsInDraft } from './QuestionsInDraft';
import { firstGroups, restGroups, visibleOpenGroups } from './questionGroups';

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, over: Partial<Question> = {}): Question =>
  ({ id, origin: 'model', sectionId: 'facts', text, factKey: null, status: 'open', answer: null, createdAt: at,
    answeredAt: null, ...over });
const needed = (id: string, text: string): Question => q(id, text, { origin: 'grounding' });

const setup = (questions: Question[], extra: Partial<ComponentProps<typeof QuestionsPanel>> = {}) => {
  const onAnswer = vi.fn();
  const onDismiss = vi.fn();
  const onRestore = vi.fn();
  const matter: MatterBodyV1 | undefined = extra.matter;
  const props: ComponentProps<typeof QuestionsPanel> = { questions, contradictions: [], limit: null, onAnswer,
    onDismiss, onRestore, matter, ...extra };
  const view = render(<QuestionsPanel {...props} />);
  return { props, onAnswer, onDismiss, onRestore, unmount: view.unmount, rerender: view.rerender };
};

beforeEach(() => { resetPendingAnswers(); resetQuestionFolds(); });

describe('QuestionsPanel head: optional questions look small', () => {
  it('reads Questions (n), optional when none stop the download', () => {
    setup([q('q1', 'When did notice come?'), q('q2', 'Who signed it?'), q('q3', 'Where was it sent?')]);
    expect(screen.getByRole('heading', { name: 'Questions (3), optional' })).toBeInTheDocument();
  });

  it('splits needed and optional when some stop the download', () => {
    setup([needed('g1', 'A paragraph was left out and gave no fact.'), q('q1', 'When did notice come?'),
      q('q2', 'Who signed it?'), q('q3', 'Where was it sent?')]);
    expect(screen.getByRole('heading', { name: 'Questions (4): 1 needed, 3 optional' })).toBeInTheDocument();
  });
});

describe('QuestionsPanel: the rest folded by section of the paper', () => {
  it('folds each section with its number and opens to its questions and Dismiss all in this section', async () => {
    setup([q('q1', 'When did notice come?'), q('q2', 'Who signed it?', { sectionId: 'facts' }),
      q('q3', 'Which order is challenged?', { sectionId: 'grounds' })]);
    const facts = screen.getByRole('button', { name: 'Facts (2)' });
    expect(facts).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Grounds (1)' })).toBeInTheDocument();
    await userEvent.click(facts);
    const list = within(screen.getByRole('list', { name: 'Facts' }));
    expect(list.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Dismiss all in this section' })).toBeInTheDocument();
  });

  it('dismisses all in the section and Undo brings back exactly those', async () => {
    const { onDismiss, onRestore } = setup([q('q1', 'When did notice come?'), q('q2', 'Who signed it?'),
      q('q3', 'Which order is challenged?', { sectionId: 'grounds' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Facts (2)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(onDismiss.mock.calls).toEqual([['q1'], ['q2']]);
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onRestore.mock.calls).toEqual([['q1'], ['q2']]);
  });

  it('keeps the keyboard on the Undo after Dismiss all and back on the section after Undo', async () => {
    setup([q('q1', 'When did notice come?'), q('q2', 'Who signed it?'),
      q('q3', 'Which order is challenged?', { sectionId: 'grounds' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Facts (2)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toHaveFocus();
    await userEvent.click(undo);
    expect(screen.getByRole('button', { name: 'Facts (2)' })).toHaveFocus();
  });

  it('leaves the Undo button and the section button in the tab order after focus is handed on', async () => {
    setup([q('q1', 'When did notice come?'), q('q2', 'Who signed it?'),
      q('q3', 'Which order is challenged?', { sectionId: 'grounds' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Facts (2)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toHaveFocus();
    expect(undo.tabIndex).toBe(0);
    await userEvent.click(undo);
    const facts = screen.getByRole('button', { name: 'Facts (2)' });
    expect(facts).toHaveFocus();
    expect(facts.tabIndex).toBe(0);
  });

  it('keeps dismissed questions reachable under Dismissed (n)', async () => {
    const dismissed = q('d1', 'An old question was set aside.', { status: 'dismissed' });
    const questions = [q('q1', 'When did notice come?'), dismissed];
    const { rerender } = setup(questions);
    rerender(<QuestionsPanel questions={questions} contradictions={[]} limit={null} onAnswer={vi.fn()} onDismiss={vi.fn()} />);
    const fold = screen.getByRole('button', { name: 'Dismissed (1)' });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(fold);
    expect(screen.getByText('An old question was set aside.')).toBeInTheDocument();
  });

  it('opens a folded group when a link leads to one of its questions and focuses it', () => {
    setup([q('q1', 'When did notice come?'), q('q2', 'Who signed it?', { sectionId: 'grounds' })],
      { revealQuestionId: 'q2' });
    expect(screen.getByRole('button', { name: 'Grounds (1)' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Who signed it?').closest('li')).toHaveFocus();
  });

  it('collapses a section opened by a link and opens it again with the next click', async () => {
    setup([q('q1', 'When did notice come?'), q('q2', 'Who signed it?', { sectionId: 'grounds' })],
      { revealQuestionId: 'q2' });
    const grounds = screen.getByRole('button', { name: 'Grounds (1)' });
    expect(grounds).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(grounds);
    expect(grounds).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(grounds);
    expect(grounds).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps the focus on the section button when a link-opened section is closed and opened again', async () => {
    setup([q('q1', 'When did notice come?'), q('q2', 'Who signed it?', { sectionId: 'grounds' })],
      { revealQuestionId: 'q2', revealQuestionNonce: 1 });
    const grounds = screen.getByRole('button', { name: 'Grounds (1)' });
    await userEvent.click(grounds);
    await userEvent.click(grounds);
    expect(grounds).toHaveFocus();
    expect(screen.getByText('Who signed it?').closest('li')).not.toHaveFocus();
  });
});

describe('QuestionsPanel: a link-opened section stays open after its question is answered or dismissed', () => {
  const Revealed = ({ initial, revealQuestionId }: { initial: Question[]; revealQuestionId: string }) => {
    const [questions, setQuestions] = useState<Question[]>(initial);
    return (
      <QuestionsPanel questions={questions} contradictions={[]} limit={null}
        onAnswer={(id, answer) => setQuestions((all) => all.map((one) => (one.id === id
          ? { ...one, status: 'answered', answer, answeredAt: at } : one)))}
        onDismiss={(id) => setQuestions((all) => all.map((one) => (one.id === id ? { ...one, status: 'dismissed' } : one)))}
        revealQuestionId={revealQuestionId} />
    );
  };

  it('keeps the Facts section open with its other folded question after the revealed one is answered', async () => {
    render(<Revealed revealQuestionId="q2" initial={[
      q('q1', 'When did notice come?', { sectionId: 'facts' }),
      q('q2', 'Who signed it?', { sectionId: 'facts' }),
    ]} />);
    const facts = screen.getByRole('button', { name: 'Facts (2)' });
    expect(facts).toHaveAttribute('aria-expanded', 'true');
    await userEvent.type(within(screen.getByText('Who signed it?').closest('li') as HTMLElement)
      .getByRole('textbox', { name: 'Answer' }), 'A clerk signed it.');
    await userEvent.click(within(screen.getByText('Who signed it?').closest('li') as HTMLElement)
      .getByRole('button', { name: 'Save answer' }));
    expect(facts).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('When did notice come?')).toBeInTheDocument();
  });

  it('keeps the Facts section open with its other folded question after the revealed one is dismissed', async () => {
    render(<Revealed revealQuestionId="q2" initial={[
      q('q1', 'When did notice come?', { sectionId: 'facts' }),
      q('q2', 'Who signed it?', { sectionId: 'facts' }),
    ]} />);
    const facts = screen.getByRole('button', { name: 'Facts (2)' });
    await userEvent.click(within(screen.getByText('Who signed it?').closest('li') as HTMLElement)
      .getByRole('button', { name: 'Dismiss' }));
    expect(facts).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('When did notice come?')).toBeInTheDocument();
  });
});

describe('QuestionsInDraft with QuestionsPanel: Undo and Dismissed stay reachable', () => {
  const Live = ({ initial }: { initial: Question[] }) => {
    const [questions, setQuestions] = useState<Question[]>(initial);
    const matter = { ...emptyMatter(), questions };
    const groups = visibleOpenGroups(questions, matter);
    const setStatus = (id: string, status: Question['status']) =>
      setQuestions((all) => all.map((one) => (one.id === id ? { ...one, status } : one)));
    return (
      <QuestionsInDraft count={firstGroups(groups).length} folded={restGroups(groups).length}
        answered={questions.filter((one) => one.status === 'answered').length}
        dismissed={questions.filter((one) => one.status === 'dismissed').length}
        open onToggle={() => {}}>
        <QuestionsPanel questions={questions} matter={matter} contradictions={[]} limit={null}
          onAnswer={(id) => setStatus(id, 'answered')} onDismiss={(id) => setStatus(id, 'dismissed')}
          onRestore={(id) => setStatus(id, 'open')} />
      </QuestionsInDraft>
    );
  };

  it('keeps the Dismissed fold reachable after dismissing the only open question', async () => {
    render(<Live initial={[q('q1', 'When did notice come?', { origin: 'grounding' })]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByRole('button', { name: 'Dismissed (1)' })).toBeVisible();
  });

  it('keeps Undo reachable after Dismiss all in the only section', async () => {
    render(<Live initial={[q('q1', 'When did notice come?')]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Facts (1)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss all in this section' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
  });
});
