// The question about an extracted date row reads in the screen's language, the entry and the date staying as written.
import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { renderHindi } from '../../i18n/testing';
import { QuestionsPanel } from './QuestionsPanel';

const AT = '2026-12-13T10:00:00.000Z';
const ASKED = 'The extracted entry "Order passed" gives the date 20 April 2026, which its quote does not state. Please confirm it or leave it out.';

const panel = (text: string): void => {
  const questions: Question[] = [{ id: 'q1', origin: 'extraction', sectionId: null, text, factKey: null,
    status: 'open', answer: null, createdAt: AT, answeredAt: null }];
  const props: QuestionsPanelProps = { questions, contradictions: [], limit: null, onAnswer: vi.fn(),
    onDismiss: vi.fn() };
  renderHindi(<QuestionsPanel {...props} />);
};

describe('the extracted date question on a Hindi screen', () => {
  it('asks in Hindi with the entry and the date as written in the row', () => {
    panel(ASKED);
    const open = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    const asked = translate('hi', 'sections.extracted_entry_date', { event: 'Order passed', date: '20 April 2026' });
    expect(open.getByText(asked)).toBeInTheDocument();
    expect(asked).toContain('Order passed');
    expect(asked).toContain('20 April 2026');
    expect(open.queryByText(ASKED)).toBeNull();
  });

  it('keeps a hidden name as a stand-in in the Hindi question', () => {
    panel('The extracted entry "Order passed for [[PARTY_2]]" gives the date 21 April 2026, which its quote does not state. Please confirm it or leave it out.');
    const open = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    expect(open.getByText(/\[\[PARTY_2\]\]/)).toBeInTheDocument();
  });
});
