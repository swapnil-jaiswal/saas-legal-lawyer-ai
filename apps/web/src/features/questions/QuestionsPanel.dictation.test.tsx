// Dictate targets in the questions panel: one per question, naming the question by number, with the Draft stage as
// its tab (DDEC 2).
import type { RefObject } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '@arzi/core/matter';
import type { QuestionsPanelProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { QuestionsPanel } from './QuestionsPanel';

type BoxProps = {
  boxKey: string; label?: string; tab?: string; placement?: string;
  boxRef?: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
};
const boxes = vi.hoisted(() => new Map<string, BoxProps>());

// L1: keyed by mounted instance, not boxKey, so a repeated box (or a repeated key) is never collapsed into one entry.
vi.mock('../dictation/BoxDictation', async () => {
  const { useEffect, useId } = await import('react');
  const BoxDictation = (props: BoxProps) => {
    const id = useId();
    boxes.set(id, props);
    useEffect(() => () => { boxes.delete(id); }, [id]);
    return null;
  };
  return { BoxDictation };
});

const boxList = (): BoxProps[] => [...boxes.values()];
const boxFor = (boxKey: string): BoxProps => {
  const found = boxList().filter((box) => box.boxKey === boxKey);
  expect(found).toHaveLength(1);
  return found[0]!;
};

beforeEach(() => {
  boxes.clear();
});

const noop = vi.fn();
const QUESTIONS: Question[] = [
  { id: 'q1', origin: 'grounding', sectionId: 'facts', text: 'When was it passed?', factKey: null, status: 'open',
    answer: null, createdAt: '2026-03-01T08:00:00.000Z', answeredAt: null },
  { id: 'q2', origin: 'grounding', sectionId: 'grounds', text: 'Where was it filed?', factKey: null, status: 'open',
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
    expect(new Set(all.map((box) => box.boxKey)).size).toBe(all.length);
    expect(all.map((box) => box.label)).toEqual(['Answer 1', 'Answer 2']);
    // L2: Answer 1's label is tied to the first question's textbox, not to another box's.
    const answers = screen.getAllByRole('textbox', { name: 'Answer' });
    expect(answers).toHaveLength(2);
    expect(boxFor('question:q1:answer').boxRef?.current).toBe(answers[0]);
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
    expect(new Set(boxList().map((box) => box.boxKey)).size).toBe(boxList().length);
  });

  it('numbers the folded questions of a section apart from one another', async () => {
    const folded: Question[] = ['When did notice come?', 'Who signed it?', 'Where was it sent?'].map((text, index) => ({
      id: `f${index + 1}`, origin: 'model', sectionId: 'facts', text, factKey: null, status: 'open',
      answer: null, createdAt: '2026-03-01T08:00:00.000Z', answeredAt: null,
    }));
    render(
      <UiLangProvider value="en">
        <QuestionsPanel {...props} questions={folded} />
      </UiLangProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Facts (3)' }));
    const labels = boxList().map((box) => box.label);
    expect(labels).toEqual(['Answer 1', 'Answer 2', 'Answer 3']);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
