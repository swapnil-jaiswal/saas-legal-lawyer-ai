// Marking a topic "Not applicable" moves on to the next topic, on the wide screen and on the phone, and puts the
// focus on the new topic's heading so the move is announced. An already answered topic stays where it is, and
// Previous still goes back. Invented data only.
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InterviewAnswer } from '@arzi/core/matter';
import { translate } from '@arzi/core/i18n';
import { Interview } from './Interview';

const LISTS = new Map<string, MediaQueryList>();
const media = (matches: boolean) => (query: string): MediaQueryList => {
  const key = `${matches}:${query}`;
  const seen = LISTS.get(key);
  if (seen !== undefined) return seen;
  const list = {
    matches, media: query, onchange: null, addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  LISTS.set(key, list);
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

const WIDE = translate('en', 'stagesix_questions.question.territorial_jurisdiction');
const WIDE_NEXT = translate('en', 'stagesix_questions.question.maintainability_alternative_remedy');
const PHONE = 'Where did the events in this case take place?';
const PHONE_NEXT = 'Is any other remedy open to the petitioner, and why is this petition proper?';

const Harness = ({ held = [] }: { held?: InterviewAnswer[] }) => {
  const [answers, setAnswers] = useState(held);
  return <Interview answers={answers} mode="interview" onModeChange={() => {}}
    onAnswer={(next) => setAnswers((all) => [...all.filter((a) => a.key !== next.key), next])}
    stay={{ sought: false, interimRelief: '' }} onStayChange={() => {}} />;
};

describe('Not applicable moves on', () => {
  it('advances the wide screen to the next question and focuses its heading', async () => {
    setViewport(true);
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: WIDE_NEXT })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: WIDE })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Maintainability and alternative remedy' })).toHaveFocus();
  });

  it('advances the phone to the next question and focuses its heading', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: PHONE_NEXT })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: PHONE })).not.toBeInTheDocument();
    expect(screen.getByText('Maintainability and alternative remedy')).toHaveFocus();
  });

  it('stays on a topic that already holds an answer on the wide screen', async () => {
    const held: InterviewAnswer[] = [{ key: 'territorial_jurisdiction', answer: 'In Lucknow.',
      notApplicable: false, answeredAt: '2026-01-02T10:00:00.000Z' }];
    setViewport(true);
    render(<Harness held={held} />);
    await userEvent.click(screen.getByRole('button', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: WIDE })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: WIDE_NEXT })).not.toBeInTheDocument();
  });

  it('stays on a topic that already holds an answer on the phone', async () => {
    const held: InterviewAnswer[] = [{ key: 'territorial_jurisdiction', answer: 'In Lucknow.',
      notApplicable: false, answeredAt: '2026-01-02T10:00:00.000Z' }];
    render(<Harness held={held} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: PHONE })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: PHONE_NEXT })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Not applicable' })).toBeChecked();
  });

  it('stays on the last topic when it is marked not applicable on the wide screen', async () => {
    setViewport(true);
    render(<Harness />);
    const lastTopic = translate('en', 'interview.topic.deponent_authority');
    await userEvent.click(screen.getByRole('button', { name: lastTopic }));
    const lastQuestion = translate('en', 'stagesix_questions.question.deponent_authority');
    await userEvent.click(screen.getByRole('button', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: lastQuestion })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not applicable' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('stays on the last topic when it is marked not applicable on the phone', async () => {
    render(<Harness />);
    const next = screen.getByRole('button', { name: translate('en', 'interview.next') });
    for (let step = 0; step < 6; step += 1) await userEvent.click(next);
    const lastQuestion = translate('en', 'stagesix_questions.question.deponent_authority');
    expect(screen.getByRole('textbox', { name: lastQuestion })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: lastQuestion })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Not applicable' })).toBeChecked();
  });

  it('keeps Previous usable after the move on the wide screen', async () => {
    setViewport(true);
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Not applicable' }));
    const previous = screen.getByRole('button', { name: translate('en', 'stagesix_questions.previous_topic') });
    expect(previous).toBeEnabled();
    await userEvent.click(previous);
    expect(screen.getByRole('textbox', { name: WIDE })).toBeInTheDocument();
  });

  it('stays when a marked topic is cleared and marked again on the wide screen', async () => {
    const held: InterviewAnswer[] = [{ key: 'territorial_jurisdiction', answer: '',
      notApplicable: true, answeredAt: '2026-01-02T10:00:00.000Z' }];
    setViewport(true);
    render(<Harness held={held} />);
    await userEvent.click(screen.getByRole('button', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: WIDE })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: WIDE })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: WIDE_NEXT })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not applicable' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('stays when a marked topic is cleared and marked again on the phone', async () => {
    const held: InterviewAnswer[] = [{ key: 'territorial_jurisdiction', answer: '',
      notApplicable: true, answeredAt: '2026-01-02T10:00:00.000Z' }];
    render(<Harness held={held} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: PHONE })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: PHONE })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: PHONE_NEXT })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Not applicable' })).toBeChecked();
  });

  it('advances when the box was typed in and emptied on the wide screen', async () => {
    setViewport(true);
    render(<Harness />);
    const box = screen.getByRole('textbox', { name: WIDE });
    await userEvent.type(box, 'a');
    await userEvent.clear(box);
    await userEvent.click(screen.getByRole('button', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: WIDE_NEXT })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: WIDE })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Maintainability and alternative remedy' })).toHaveFocus();
  });

  it('advances when the box was typed in and emptied on the phone', async () => {
    render(<Harness />);
    const box = screen.getByRole('textbox', { name: PHONE });
    await userEvent.type(box, 'a');
    await userEvent.clear(box);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Not applicable' }));
    expect(screen.getByRole('textbox', { name: PHONE_NEXT })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: PHONE })).not.toBeInTheDocument();
    expect(screen.getByText('Maintainability and alternative remedy')).toHaveFocus();
  });

  it('keeps Previous usable after the move on the phone', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Not applicable' }));
    const previous = screen.getByRole('button', { name: translate('en', 'interview.previous') });
    expect(previous).toBeEnabled();
    await userEvent.click(previous);
    expect(screen.getByRole('textbox', { name: PHONE })).toBeInTheDocument();
  });
});
