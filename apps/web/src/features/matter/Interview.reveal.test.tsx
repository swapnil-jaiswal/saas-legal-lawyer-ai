// Show <label> for an interview answer: both one-at-a-time views mount only the current topic, so Interview
// registers a revealer for its 'interview:' boxKeys. Show switches the view to the topic that holds the box and
// focuses the answer; a topic that is not one of the seven cannot be shown and the revealer returns false.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InterviewAnswer } from '@arzi/core/matter';
import type { InterviewProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { RevealHarness } from '../shared/revealHarness';
import type { RevealHarnessApi } from '../shared/revealHarness';
import { Interview } from './Interview';

const NARROW_LISTS = new Map<string, MediaQueryList>();
const mediaList = (matches: boolean) => (query: string): MediaQueryList => {
  const key = `${matches}:${query}`;
  const seen = NARROW_LISTS.get(key);
  if (seen !== undefined) return seen;
  const list = {
    matches,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  NARROW_LISTS.set(key, list);
  return list;
};
const JSDOM_MATCH_MEDIA: unknown = (window as unknown as Record<string, unknown>).matchMedia;
const setMatchMedia = (matches: boolean): void => {
  (window as unknown as Record<string, unknown>).matchMedia = mediaList(matches);
};

beforeEach(() => {
  setMatchMedia(false);
});
afterEach(() => {
  const win = window as unknown as Record<string, unknown>;
  if (JSDOM_MATCH_MEDIA === undefined) delete win.matchMedia;
  else win.matchMedia = JSDOM_MATCH_MEDIA;
});

const mount = (mode: InterviewProps['mode']) => {
  const apiRef = { current: null } as { current: RevealHarnessApi | null };
  const props: InterviewProps = {
    answers: [
      { key: 'urgency', answer: 'Listing is at risk.', notApplicable: false, answeredAt: '2026-01-02T10:00:00.000Z' } as InterviewAnswer,
    ],
    mode,
    onModeChange: vi.fn(),
    onAnswer: vi.fn(),
    stay: { sought: false, interimRelief: '' },
    onStayChange: vi.fn(),
  };
  render(
    <UiLangProvider value="en">
      <RevealHarness apiRef={apiRef}>
        <Interview {...props} />
      </RevealHarness>
    </UiLangProvider>,
  );
  return { apiRef, props };
};

const PHONE_QUESTIONS = [
  'Where did the events in this case take place?',
  'Is any other remedy open to the petitioner, and why is this petition proper?',
  'Why is the petition being filed now and not earlier?',
  'Has the order been challenged in any earlier proceeding?',
  'Is any person who should be a party left out of this case?',
  "Is there any urgency that needs the court's early attention?",
  'How does the deponent know the facts stated in the affidavit?',
];

const answerBox = (name: string) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement;

// The harness's Show press, not the Interview's own "Show full form" switch.
const revealShowButton = (): HTMLElement => {
  const found = screen.getAllByRole('button').filter((button) => {
    const text = button.textContent ?? '';
    return /^Show /.test(text) && text !== 'Show full form' && text !== 'Show interview';
  });
  expect(found).toHaveLength(1);
  return found[0]!;
};

describe('Interview Show revealer', () => {
  it('switches the one-at-a-time interview back to the topic holding the box and focuses it', () => {
    const { apiRef } = mount('interview');
    expect(screen.queryByRole('textbox', { name: PHONE_QUESTIONS[5] })).toBeNull();
    // Walk to Urgency (the sixth topic, index 5), focus its answer: that box is the dictation target.
    for (let step = 0; step < 5; step += 1) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const urgency = answerBox(PHONE_QUESTIONS[5]!);
    fireEvent.focus(urgency);
    expect(apiRef.current?.targetKey).toBe('interview:urgency:answer');
    expect(urgency).toHaveValue('Listing is at risk.');
    fireEvent.blur(urgency);

    // Switch to another topic: the Urgency box unmounts.
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.queryByRole('textbox', { name: PHONE_QUESTIONS[5] })).toBeNull();
    expect(screen.getByRole('textbox', { name: PHONE_QUESTIONS[4]! })).toBeInTheDocument();

    fireEvent.click(revealShowButton());
    return waitFor(() => {
      expect(answerBox(PHONE_QUESTIONS[5]!)).toBeInTheDocument();
      expect(answerBox(PHONE_QUESTIONS[5]!)).toHaveFocus();
    });
  });

  it('switches the wide one-topic screen to the topic holding the box and focuses its answer', async () => {
    setMatchMedia(true);
    const { apiRef } = mount('interview');
    // Wide one-topic screen: topic names are a row of buttons, one topic's question and answer box are shown.
    fireEvent.click(screen.getByRole('button', { name: 'Urgency' }));
    const urgencyBox = document.querySelector('textarea[id$="-urgency"]') as HTMLTextAreaElement;
    expect(urgencyBox).not.toBeNull();
    fireEvent.focus(urgencyBox);
    expect(apiRef.current?.targetKey).toBe('interview:urgency:answer');
    fireEvent.blur(urgencyBox);

    fireEvent.click(screen.getByRole('button', { name: 'Delay' }));
    expect(document.querySelector('textarea[id$="-urgency"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Delay' })).toHaveAttribute('aria-current', 'true');

    fireEvent.click(revealShowButton());
    await waitFor(() => expect(document.querySelector('textarea[id$="-urgency"]')).not.toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toMatch(/-urgency$/));
    expect(screen.getByRole('button', { name: 'Urgency' })).toHaveAttribute('aria-current', 'true');
  });

  it('returns false for a topic that does not exist, leaving the view where it is', async () => {
    const { apiRef } = mount('interview');
    let shown: boolean | undefined;
    await act(async () => {
      shown = await apiRef.current?.showFor('interview:not_a_topic:answer');
    });
    expect(shown).toBe(false);
    expect(screen.getByRole('textbox', { name: PHONE_QUESTIONS[0]! })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: PHONE_QUESTIONS[5]! })).toBeNull();
  });
});
