// The question about a dated blank kept for the advocate reads in the screen's language, the typed date staying as
// written.
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { renderHindi } from '../../i18n/testing';
import { QuestionsPanel } from './QuestionsPanel';

const AT = '2026-12-30T10:00:00.000Z';
const ASKED = 'You entered 1 October 2026 as the date on the cheque. If this blank means that cheque, write it in.';

const panel = (text: string): void => {
  const questions: Question[] = [{ id: 'q1', origin: 'grounding', sectionId: 'notice_body', text, factKey: null,
    status: 'open', answer: null, createdAt: AT, answeredAt: null }];
  const props: QuestionsPanelProps = { questions, contradictions: [], limit: null, onAnswer: vi.fn(),
    onDismiss: vi.fn() };
  renderHindi(<QuestionsPanel {...props} />);
};

describe('the dated blank question on a Hindi screen', () => {
  it('asks in Hindi with the typed date as written', () => {
    panel(ASKED);
    const open = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    const asked = translate('hi', 'sections.dated_blank_typed_cheque', { date: '1 October 2026' });
    expect(open.getByText(asked)).toBeInTheDocument();
    expect(asked).toContain('1 October 2026');
    expect(open.queryByText(ASKED)).toBeNull();
  });

  it('asks in Hindi about the return memo with its typed date', () => {
    panel('You entered 5 November 2026 as the date on the return memo. If this blank means that return memo, write it in.');
    const open = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    const asked = translate('hi', 'sections.dated_blank_typed_return_memo', { date: '5 November 2026' });
    expect(open.getByText(asked)).toBeInTheDocument();
  });
});
