import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Question } from '@arzi/core/matter';
import { QuestionsPanel, resetPendingAnswers } from './QuestionsPanel';
import { UnsavedEditsContext, useUnsavedGuard } from '../../app/unsavedEdits';

const at = '2026-03-01T08:00:00.000Z';
const question: Question = { id: 'q1', origin: 'grounding', sectionId: 'facts', text: 'When was the order received?',
  factKey: null, status: 'open', answer: null, createdAt: at, answeredAt: null };
const action = vi.fn();
const answered = vi.fn();

function Harness() {
  const { edits, guard, choice } = useUnsavedGuard();
  const [questions, setQuestions] = useState<Question[]>([question]);
  return (
    <UnsavedEditsContext.Provider value={edits}>
      <QuestionsPanel questions={questions} contradictions={[]} limit={null}
        onAnswer={(id, answer) => { answered(id, answer); setQuestions((q) => q.map((x) => x.id === id ? { ...x, status: 'answered', answer } : x)); }}
        onDismiss={(id) => setQuestions((q) => q.map((x) => x.id === id ? { ...x, status: 'dismissed' } : x))} />
      <button type="button" onClick={() => guard(action)}>Leave</button>
      {choice}
    </UnsavedEditsContext.Provider>
  );
}
const box = () => within(screen.getByRole('list', { name: 'Open questions' })).getByRole('textbox', { name: 'Answer' });

beforeEach(() => { resetPendingAnswers(); action.mockClear(); answered.mockClear(); });

describe.each(['Save answer', 'Dismiss'])('after %s removes the question', (name) => {
  it('leaving does not ask about an unfinished edit', async () => {
    render(<Harness />);
    await userEvent.type(box(), 'On 3 March');
    await userEvent.click(screen.getByRole('button', { name }));
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect.soft(unload.defaultPrevented).toBe(false);
    expect.soft(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).toBeNull();
    expect.soft(action).toHaveBeenCalledTimes(1);
  });
});
