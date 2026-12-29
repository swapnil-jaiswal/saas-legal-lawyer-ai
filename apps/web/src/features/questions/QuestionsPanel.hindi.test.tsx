// The same questions panel read in Hindi. Every state is checked for English left behind: open questions, none,
// the counter, the warning with one question left and with many, answered questions collapsed and opened,
// contradictions found and none. An answer reaches the workspace with the same values as in English, and typed text
// stays on the screen when the language changes under it.
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { Question } from '@arzi/core/matter';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { QuestionsPanelProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { QuestionsPanel } from './QuestionsPanel';

const at = '2026-03-01T08:00:00.000Z';
const q = (id: string, text: string, status: Question['status'] = 'open', answer: string | null = null): Question =>
  ({ id, origin: 'grounding', sectionId: 'facts', text, factKey: null, status, answer, createdAt: at, answeredAt: answer ? at : null });

// What the advocate or the app put on the screen is data: it stays exactly as it is in both languages.
const OPEN_TEXT = 'When did Zorvan Quillfeather receive the order?';
const ANSWERED_TEXT = 'Who signed for Mirel Tandakar?';
const ANSWER_TEXT = 'The clerk';
const CONTRADICTION = 'Annexure not in the list';
const TYPED = 'On 3 March';

const open1 = q('q1', OPEN_TEXT);
const answered = q('q2', ANSWERED_TEXT, 'answered', ANSWER_TEXT);
const many = (n: number) => Array.from({ length: n }, (_, i) => q(`m${i}`, `Question number ${i}`));

function setup(over: Partial<QuestionsPanelProps> = {}) {
  const onAnswer = vi.fn<(id: string, answer: string) => void>();
  const onDismiss = vi.fn<(id: string) => void>();
  const props: QuestionsPanelProps = { questions: [open1, answered], contradictions: [], limit: null,
    onAnswer, onDismiss, ...over };
  return { props, onAnswer, onDismiss };
}

const DATA = [OPEN_TEXT, ANSWERED_TEXT, ANSWER_TEXT, CONTRADICTION];

describe('QuestionsPanel in Hindi', () => {
  it('lists open questions in Hindi with no English left', () => {
    const { props } = setup();
    const { container } = renderHindi(<QuestionsPanel {...props} />);
    const list = within(screen.getByRole('list', { name: 'खुले प्रश्न' }));
    expect(list.getAllByRole('listitem')).toHaveLength(1);
    expect(list.getByRole('textbox', { name: 'उत्तर' })).toBeInTheDocument();
    expect(list.getByRole('button', { name: 'उत्तर सहेजें' })).toBeInTheDocument();
    expect(list.getByRole('button', { name: 'खारिज करें' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'उत्तर दिए गए प्रश्न' })).toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('says in Hindi that no question is open and no contradiction was found', () => {
    const { props } = setup({ questions: [] });
    const { container } = renderHindi(<QuestionsPanel {...props} />);
    expect(screen.getByText('कोई खुला प्रश्न नहीं है')).toBeInTheDocument();
    expect(screen.getByText('तैयार किए गए अनुच्छेदों में कोई अंतर्विरोध नहीं मिला')).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });

  it('counts the questions in Hindi without a warning before the limit', () => {
    const questions = many(7);
    const { props } = setup({ questions, limit: { total: 10, warnRemaining: 2 } });
    const { container } = renderHindi(<QuestionsPanel {...props} />);
    expect(screen.getByText('प्रश्न: 7 / 10')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(englishLeft(container, questions.map((question) => question.text))).toEqual([]);
  });

  it('warns in Hindi with the plural for more than one question left', () => {
    const questions = many(8);
    const { props } = setup({ questions, limit: { total: 10, warnRemaining: 2 } });
    const { container } = renderHindi(<QuestionsPanel {...props} />);
    expect(screen.getByRole('status')).toHaveTextContent('सीमा तक 2 प्रश्न बाकी हैं');
    expect(englishLeft(container, questions.map((question) => question.text))).toEqual([]);
  });

  it('warns in Hindi with the singular for one question left', () => {
    const { props } = setup({ questions: many(9), limit: { total: 10, warnRemaining: 1 } });
    renderHindi(<QuestionsPanel {...props} />);
    expect(screen.getByRole('status')).toHaveTextContent('सीमा तक 1 प्रश्न बाकी है');
  });

  it('opens the answered questions in Hindi with no English left', async () => {
    const { props } = setup();
    const { container } = renderHindi(<QuestionsPanel {...props} />);
    expect(screen.queryByText(ANSWERED_TEXT)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'उत्तर दिए गए प्रश्न' }));
    expect(screen.getByText(ANSWERED_TEXT)).toBeVisible();
    expect(screen.getByText(`उत्तर: ${ANSWER_TEXT}`)).toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('shows a contradiction in Hindi and never translates its words', () => {
    const { props } = setup({
      contradictions: [{ id: 'k1', kind: 'annexure_unknown', sectionIds: ['facts'], paragraphIds: ['p1'], message: CONTRADICTION }],
    });
    const { container } = renderHindi(<QuestionsPanel {...props} />);
    expect(within(screen.getByRole('list', { name: 'अंतर्विरोध' })).getByText(CONTRADICTION)).toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('opens the paragraph of a contradiction in Hindi', async () => {
    const onOpenParagraph = vi.fn();
    const { props } = setup({
      contradictions: [{ id: 'k1', kind: 'annexure_unknown', sectionIds: ['facts'], paragraphIds: ['p1'], message: CONTRADICTION }],
    });
    const { container } = renderHindi(<QuestionsPanel {...props} onOpenParagraph={onOpenParagraph} />);
    const row = within(screen.getByRole('list', { name: 'अंतर्विरोध' }));
    await userEvent.click(row.getByRole('button', { name: 'पैराग्राफ खोलें' }));
    expect(onOpenParagraph).toHaveBeenCalledWith('facts', 'p1');
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('saves an answer in Hindi with the same values as in English', async () => {
    const savedIn = async (hindi: boolean) => {
      const { props, onAnswer } = setup();
      if (hindi) renderHindi(<QuestionsPanel {...props} />);
      else render(<QuestionsPanel {...props} />);
      const list = within(screen.getByRole('list', { name: hindi ? 'खुले प्रश्न' : 'Open questions' }));
      fireEvent.change(list.getByRole('textbox', { name: hindi ? 'उत्तर' : 'Answer' }), { target: { value: TYPED } });
      await userEvent.click(list.getByRole('button', { name: hindi ? 'उत्तर सहेजें' : 'Save answer' }));
      const calls = onAnswer.mock.calls.map((call) => [...call]);
      cleanup();
      return calls;
    };
    expect(await savedIn(true)).toEqual(await savedIn(false));
    expect(await savedIn(false)).toEqual([['q1', TYPED]]);
  });

  it('dismisses a question in Hindi with the same values as in English', async () => {
    const hindi = setup();
    renderHindi(<QuestionsPanel {...hindi.props} />);
    await userEvent.click(within(screen.getByRole('list', { name: 'खुले प्रश्न' }))
      .getByRole('button', { name: 'खारिज करें' }));
    expect(hindi.onDismiss).toHaveBeenCalledWith('q1');

    cleanup();
    const english = setup();
    render(<QuestionsPanel {...english.props} />);
    await userEvent.click(within(screen.getByRole('list', { name: 'Open questions' }))
      .getByRole('button', { name: 'Dismiss' }));
    expect(english.onDismiss.mock.calls).toEqual(hindi.onDismiss.mock.calls);
  });

  it('keeps a typed answer when the language changes while the screen is open', () => {
    let changeUiLang: (lang: UiLang) => void = () => {};
    const { props } = setup();
    const Harness = () => {
      const [lang, setLang] = useState<UiLang>('en');
      changeUiLang = setLang;
      return <UiLangProvider value={lang}><QuestionsPanel {...props} /></UiLangProvider>;
    };
    render(<Harness />);
    fireEvent.change(within(screen.getByRole('list', { name: 'Open questions' })).getByRole('textbox', { name: 'Answer' }),
      { target: { value: TYPED } });

    act(() => changeUiLang('hi'));

    expect(within(screen.getByRole('list', { name: 'खुले प्रश्न' })).getByRole('textbox', { name: 'उत्तर' }))
      .toHaveValue(TYPED);
  });
});
