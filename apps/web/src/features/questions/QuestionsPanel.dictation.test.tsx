// Dictate in the questions panel: first in each question's own row, before Save answer, with the bar placement and
// a label that numbers the question.
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { QuestionsPanel } from './QuestionsPanel';

vi.mock('../dictation/BoxDictation', () => ({
  BoxDictation: (props: { placement?: string; label?: string; tab?: string; maxLength?: number }) =>
    createElement(
      'div',
      {
        className: props.placement === 'bar' ? 'box-dictation box-dictation--bar' : 'box-dictation',
        'data-placement': props.placement ?? 'under',
        'data-label': props.label ?? '',
        'data-tab': props.tab ?? '',
        'data-max': props.maxLength === undefined ? '' : String(props.maxLength),
      },
      createElement('button', { type: 'button' }, 'Dictate'),
    ),
}));

const noop = vi.fn();
const QUESTIONS: Question[] = [
  { id: 'q1', origin: 'model', sectionId: 'facts', text: 'When was it passed?', factKey: null, status: 'open',
    answer: null, createdAt: '2026-03-01T08:00:00.000Z', answeredAt: null },
  { id: 'q2', origin: 'model', sectionId: 'grounds', text: 'Where was it filed?', factKey: null, status: 'open',
    answer: null, createdAt: '2026-03-01T08:00:00.000Z', answeredAt: null },
];
const props: QuestionsPanelProps = {
  questions: QUESTIONS, contradictions: [], limit: null, onAnswer: noop, onDismiss: noop,
};

const withLang = (lang: 'en' | 'hi' = 'en') =>
  render(
    <UiLangProvider value={lang}>
      <QuestionsPanel {...props} />
    </UiLangProvider>,
  );

describe('QuestionsPanel Dictate placement', () => {
  it('puts Dictate first in each question row, before Save answer, numbered and bar placed', () => {
    withLang();
    const saves = screen.getAllByRole('button', { name: 'Save answer' });
    expect(saves).toHaveLength(2);
    const labels: string[] = [];
    for (const save of saves) {
      const row = save.parentElement!;
      const dictation = row.firstElementChild!;
      expect(dictation).toHaveClass('box-dictation', 'box-dictation--bar');
      expect(dictation).toHaveAttribute('data-placement', 'bar');
      expect(save.previousElementSibling).toBe(dictation);
      labels.push(dictation.getAttribute('data-label')!);
    }
    expect(labels).toEqual(['Answer 1', 'Answer 2']);
    // DDEC 2: the bar shows a box only on the stage it lives on; QuestionsPanel is drawn on the Draft stage.
    for (const dictation of Array.from(document.querySelectorAll('.box-dictation'))) {
      expect(dictation).toHaveAttribute('data-tab', 'draft');
    }
    expect(new Set(labels).size).toBe(labels.length);
    for (const box of screen.getAllByRole('textbox', { name: 'Answer' })) {
      expect(box.nextElementSibling?.classList.contains('box-dictation') ?? false).toBe(false);
    }
  });

  it('numbers the questions in Hindi', () => {
    withLang('hi');
    const labels = Array.from(document.querySelectorAll('.box-dictation')).map((el) => el.getAttribute('data-label'));
    expect(labels).toEqual(['उत्तर 1', 'उत्तर 2']);
  });
});
