// A question hidden from the Questions step keeps any stored answer and still sends it for an old draft.
// Invented words only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerFreeTexts, docAnswerLines } from '@arzi/core/docAnswers';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const notice = definitionFor('notice_ni_138')!;
const withHiddenMode: DocTypeDefinition = {
  ...notice,
  questions: notice.questions.map((question) => question.key === 'notice_mode'
    ? { ...question, hidden: true } : question),
};

describe('a hidden question', () => {
  it('is not shown on the Questions step, even when an old draft holds an answer', () => {
    render(<DocQuestionsPanel definition={withHiddenMode}
      answers={{ notice_mode: 'Invented by registered post' }} onChange={vi.fn()} />);
    expect(screen.queryByLabelText('How the notice is sent')).toBeNull();
  });

  it('keeps the stored answer and still sends it for an old draft', () => {
    const answers = { notice_mode: 'Invented by registered post' };
    expect(docAnswerLines(withHiddenMode, answers)).toContainEqual({
      question: 'How the notice is sent', answer: 'Invented by registered post',
    });
    expect(docAnswerFreeTexts(withHiddenMode, answers)).toContain('Invented by registered post');
  });
});
