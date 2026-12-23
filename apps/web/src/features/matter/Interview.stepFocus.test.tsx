// A step from one interview topic to another keeps the keyboard in the interview: a Next or Previous that stays
// usable keeps its focus, a button drawn disabled at either end hands the focus to the other one, and "Answer later"
// (whose button goes with its topic) puts the keyboard on the next question's answer box. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import { Interview } from './Interview';

const LIST = new Map<string, MediaQueryList>();
const media = (matches: boolean) => (query: string): MediaQueryList => {
  const key = `${matches}:${query}`;
  const seen = LIST.get(key);
  if (seen !== undefined) return seen;
  const list = {
    matches, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  LIST.set(key, list);
  return list;
};
const JSDOM_MATCH_MEDIA: unknown = (window as unknown as Record<string, unknown>).matchMedia;
const setViewport = (matches: boolean): void => {
  (window as unknown as Record<string, unknown>).matchMedia = media(matches);
};
beforeEach(() => { setViewport(false); });
afterEach(() => {
  const win = window as unknown as Record<string, unknown>;
  if (JSDOM_MATCH_MEDIA === undefined) delete win.matchMedia;
  else win.matchMedia = JSDOM_MATCH_MEDIA;
});

const mount = (mode: 'interview' | 'full_form') => render(
  <Interview answers={[]} mode={mode} onModeChange={vi.fn()} onAnswer={vi.fn()}
    stay={{ sought: false, interimRelief: '' }} onStayChange={vi.fn()} />,
);

describe('Interview keyboard across topics', () => {
  it('keeps the keyboard on Next while Next can still move on', async () => {
    mount('interview');
    const next = screen.getByRole('button', { name: 'Next' });
    await userEvent.click(next);
    expect(next).toBeEnabled();
    expect(next).toHaveFocus();
  });

  it('hands the keyboard to Previous when Next is drawn disabled at the last topic', async () => {
    mount('interview');
    for (let step = 0; step < 6; step += 1) {
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    }
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toHaveFocus();
  });

  it('hands the keyboard back to Next when Previous is drawn disabled at the first topic', async () => {
    mount('interview');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
  });

  it('puts the keyboard on the next question after Answer later on the wide view', async () => {
    setViewport(true);
    mount('interview');
    await userEvent.click(screen.getByRole('button', { name: translate('en', 'stagesix_questions.answer_later') }));
    expect(screen.getByRole('textbox', {
      name: translate('en', 'stagesix_questions.question.maintainability_alternative_remedy'),
    })).toHaveFocus();
  });

  it('hands the keyboard to Previous topic when Next topic is drawn disabled at the last topic', async () => {
    setViewport(true);
    mount('interview');
    const nextTopic = screen.getByRole('button', { name: translate('en', 'stagesix_questions.next_topic') });
    for (let step = 0; step < 6; step += 1) {
      await userEvent.click(nextTopic);
    }
    expect(nextTopic).toBeDisabled();
    expect(screen.getByRole('button', { name: translate('en', 'stagesix_questions.previous_topic') })).toHaveFocus();
  });
});
