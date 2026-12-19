// Dictate targets in the questions panel: one per question, naming the question by number, with the Draft stage as
// its tab (DDEC 2).
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { QuestionsPanel } from './QuestionsPanel';

type BoxProps = { boxKey: string; label?: string; tab?: string; placement?: string };
const boxes = vi.hoisted(() => new Map<string, BoxProps>());

vi.mock('../dictation/BoxDictation', () => ({
  BoxDictation: (props: BoxProps) => {
    boxes.set(props.boxKey, props);
    return null;
  },
}));

const boxList = (): BoxProps[] => [...boxes.values()];

beforeEach(() => {
  boxes.clear();
});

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

describe('QuestionsPanel Dictate targets', () => {
  it('gives each question a numbered target on the Draft stage', () => {
    withLang();
    expect(screen.getAllByRole('button', { name: 'Save answer' })).toHaveLength(2);
    const all = boxList();
    expect(all.map((box) => box.boxKey)).toEqual(['question:q1:answer', 'question:q2:answer']);
    expect(all.map((box) => box.label)).toEqual(['Answer 1', 'Answer 2']);
    for (const box of all) {
      // DDEC 2: the bar shows a box only on the stage it lives on; QuestionsPanel is drawn on the Draft stage.
      expect(box.tab).toBe('draft');
      expect(box.placement).toBeUndefined();
    }
    expect(new Set(all.map((box) => box.label)).size).toBe(all.length);
    // No per-box Dictate strip is drawn any more; the single bar owns the button.
    expect(document.querySelector('.box-dictation, .dictate__button')).toBeNull();
  });

  it('numbers the questions in Hindi', () => {
    withLang('hi');
    expect(boxList().map((box) => box.label)).toEqual(['उत्तर 1', 'उत्तर 2']);
  });
});
