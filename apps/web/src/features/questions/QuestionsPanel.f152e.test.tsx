// F152E: the question beside a kept paragraph is built in English by grounding.ts, in the words of the catalogue
// (sections.doubtful_amount_one and _many) with the advocate's figures placed in. The panel reads that sentence back in
// the screen's language, so a Hindi screen asks it in Hindi and the figures stay exactly as they were typed. Every
// other question still reads as it was stored, because those words are the advocate's own.
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { QuestionsPanel } from './QuestionsPanel';

const AT = '2026-12-13T10:00:00.000Z';
const ONE = 'This paragraph says 5 lakh. Your facts do not show this figure. Please check it.';
const MANY = 'This paragraph says 5 lakh and 2 crore. Your facts do not show these figures. Please check it.';

const q = (id: string, text: string, status: Question['status'] = 'open', answer: string | null = null): Question =>
  ({ id, origin: 'grounding', sectionId: 'facts', text, factKey: null, status, answer, createdAt: AT,
    answeredAt: answer ? AT : null });

const panel = (questions: Question[]): void => {
  const props: QuestionsPanelProps = { questions, contradictions: [], limit: null, onAnswer: vi.fn(),
    onDismiss: vi.fn() };
  renderHindi(<QuestionsPanel {...props} />);
};

describe('the amount check question on a Hindi screen', () => {
  it('asks one figure in Hindi, with the figure as the advocate wrote it', () => {
    panel([q('q1', ONE)]);
    const open = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    const asked = translate('hi', 'sections.doubtful_amount_one', { figure: '5 lakh' });
    expect(open.getByText(asked)).toBeInTheDocument();
    expect(asked).toContain('5 lakh');
    // The English sentence the question was stored with is not on the screen at all.
    expect(open.queryByText(ONE)).toBeNull();
  });

  it('asks several figures in Hindi, in the plural line of the catalogue', () => {
    panel([q('q2', MANY)]);
    const open = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    const asked = translate('hi', 'sections.doubtful_amount_many', { figures: '5 lakh and 2 crore' });
    expect(open.getByText(asked)).toBeInTheDocument();
    expect(open.queryByText(MANY)).toBeNull();
  });

  it('leaves no English on the screen for either line', () => {
    const { container } = (() => {
      const props: QuestionsPanelProps = { questions: [q('q1', ONE), q('q2', MANY, 'answered', '5 lakh')],
        contradictions: [], limit: null, onAnswer: vi.fn(), onDismiss: vi.fn() };
      return renderHindi(<QuestionsPanel {...props} />);
    })();
    // The figures the advocate wrote are data and stay as typed; nothing else is English.
    expect(englishLeft(container, ['5 lakh', '2 crore'])).toEqual([]);
  });

  it('still reads the advocate\'s own question as it was stored', () => {
    const own = 'When did Zorvan Quillfeather receive the order?';
    panel([q('q3', own)]);
    const open = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    expect(open.getByText(own)).toBeInTheDocument();
  });
});
