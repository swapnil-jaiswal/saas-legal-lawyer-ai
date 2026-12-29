// Review 6 (item 2): an unfinished answer is reported to the workspace's unsaved-edits guard, so a change of stage,
// Close, a switch of draft and closing the tab ask first. Save changes saves the answer into the question; Discard
// changes empties the box and leaves the question open; a blank box is never reported.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Question } from '@arzi/core/matter';
import { QuestionsPanel, resetPendingAnswers } from './QuestionsPanel';
import { UnsavedEditsContext, useUnsavedGuard } from '../../app/unsavedEdits';

const at = '2026-03-01T08:00:00.000Z';
const question: Question = { id: 'q1', origin: 'grounding', sectionId: 'facts', text: 'When did Zorvan Quillfeather receive the order?',
  factKey: null, status: 'open', answer: null, createdAt: at, answeredAt: null };
const questions = [question];
const noContradictions: never[] = [];

interface Spies { action: () => void; onAnswer: (id: string, answer: string) => void; onDismiss: (id: string) => void;
  seen: { pending: readonly string[] } }

function Harness({ spies }: { spies: Spies }) {
  const { edits, guard, choice } = useUnsavedGuard();
  return (
    <UnsavedEditsContext.Provider value={edits}>
      <QuestionsPanel questions={questions} contradictions={noContradictions} limit={null}
        onAnswer={spies.onAnswer} onDismiss={spies.onDismiss} />
      <button type="button" onClick={() => { spies.seen.pending = edits.pending(); guard(spies.action); }}>Leave</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}

const makeSpies = (): Spies => ({ action: vi.fn(), onAnswer: vi.fn(), onDismiss: vi.fn(), seen: { pending: [] } });
const answerBox = () => within(screen.getByRole('list', { name: 'Open questions' })).getByRole('textbox', { name: 'Answer' });

beforeEach(() => {
  resetPendingAnswers();
});

describe('QuestionsPanel and the unsaved-edits guard', () => {
  it('reports nothing while the answer box is blank or holds only spaces', async () => {
    const spies = makeSpies();
    render(<Harness spies={spies} />);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(spies.action).toHaveBeenCalledTimes(1);
    fireEvent.change(answerBox(), { target: { value: '   ' } });
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(spies.seen.pending).toEqual([]);
    expect(spies.action).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).not.toBeInTheDocument();
  });

  it('asks first with an unfinished answer, and Save changes saves it before the action runs', async () => {
    const spies = makeSpies();
    render(<Harness spies={spies} />);
    fireEvent.change(answerBox(), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(spies.seen.pending).toEqual(['question:q1']);
    expect(screen.getByRole('group', { name: 'You have an unfinished edit.' })).toBeInTheDocument();
    expect(spies.action).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(spies.onAnswer).toHaveBeenCalledWith('q1', 'On 3 March');
    expect(spies.action).toHaveBeenCalledTimes(1);
    expect(answerBox()).toHaveValue('');
    // Saved: nothing is pending any more, so the next action runs at once.
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(spies.seen.pending).toEqual([]);
    expect(spies.action).toHaveBeenCalledTimes(2);
  });

  it('Discard changes empties the box, keeps the question open and dismisses nothing', async () => {
    const spies = makeSpies();
    render(<Harness spies={spies} />);
    fireEvent.change(answerBox(), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(spies.onAnswer).not.toHaveBeenCalled();
    expect(spies.onDismiss).not.toHaveBeenCalled();
    expect(spies.action).toHaveBeenCalledTimes(1);
    expect(answerBox()).toHaveValue('');
    expect(screen.getByText(question.text)).toBeInTheDocument();
  });

  it('Keep editing keeps the words and runs nothing', async () => {
    const spies = makeSpies();
    render(<Harness spies={spies} />);
    fireEvent.change(answerBox(), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(spies.action).not.toHaveBeenCalled();
    expect(spies.onAnswer).not.toHaveBeenCalled();
    expect(answerBox()).toHaveValue('On 3 March');
  });

  it('makes the browser ask before the tab is closed while an answer is unfinished', () => {
    const spies = makeSpies();
    render(<Harness spies={spies} />);
    const quiet = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
    fireEvent.change(answerBox(), { target: { value: 'On 3 March' } });
    const asked = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(asked);
    expect(asked.defaultPrevented).toBe(true);
  });

  it('reports the answer no longer once it is saved with Save answer', async () => {
    const spies = makeSpies();
    render(<Harness spies={spies} />);
    fireEvent.change(answerBox(), { target: { value: 'On 3 March' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save answer' }));
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(spies.seen.pending).toEqual([]);
    expect(spies.action).toHaveBeenCalledTimes(1);
  });
});
