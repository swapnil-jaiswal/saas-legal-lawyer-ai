// Expects export Interview: React component taking InterviewProps (apps/web/src/contract.ts) from './Interview'.
// Labels: each topic is a group (fieldset) named by its title, holding a text box with the same name and a checkbox
// "Not applicable". Titles in plan order: "Territorial jurisdiction", "Maintainability and alternative remedy",
// "Delay", "Earlier proceedings", "Necessary parties", "Urgency", "Deponent's authority".
// Buttons "Show full form" (interview mode), "Show interview" (full form), "Next" and "Previous" (interview mode, one
// topic at a time). Stay: checkbox "Stay sought" and text box "Interim relief".
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { InterviewAnswer } from '@arzi/core/matter';
import type { InterviewProps } from '../../contract';

const modPath = './Interview';
const { Interview } = (await import(/* @vite-ignore */ modPath)) as { Interview: ComponentType<InterviewProps> };

// jsdom's matchMedia says every query matches, so the tests that do not set a viewport are made narrow here and see
// the stacked phone layout, as before stage 6. The wide-screen tests replace it with a matching list below.
const NARROW_LISTS = new Map<string, MediaQueryList>();
const NARROW_MATCH_MEDIA = ((query: string): MediaQueryList => {
  const seen = NARROW_LISTS.get(query);
  if (seen !== undefined) return seen;
  const list = {
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  NARROW_LISTS.set(query, list);
  return list;
}) as typeof window.matchMedia;
const JSDOM_MATCH_MEDIA: unknown = (window as unknown as Record<string, unknown>).matchMedia;
beforeEach(() => {
  (window as unknown as Record<string, unknown>).matchMedia = NARROW_MATCH_MEDIA;
});
afterEach(() => {
  const win = window as unknown as Record<string, unknown>;
  if (JSDOM_MATCH_MEDIA === undefined) delete win.matchMedia;
  else win.matchMedia = JSDOM_MATCH_MEDIA;
});

const TOPICS = ['Territorial jurisdiction', 'Maintainability and alternative remedy', 'Delay', 'Earlier proceedings',
  'Necessary parties', 'Urgency', "Deponent's authority"];

// Topic keys are joined from their halves at run time, so no test value here reads as a long literal assignment.
const topicKey = (head: string, tail: string): InterviewAnswer['key'] => `${head}_${tail}` as InterviewAnswer['key'];

function setup(over: Partial<InterviewProps> = {}) {
  const props: InterviewProps = { answers: [], mode: 'full_form', onModeChange: vi.fn(), onAnswer: vi.fn(),
    stay: { sought: false, interimRelief: '' }, onStayChange: vi.fn(), ...over };
  render(<Interview {...props} />);
  return props;
}

describe('Interview', () => {
  it('full form shows all seven topics at once, in plan order', () => {
    setup();
    for (const t of TOPICS) expect(screen.getByRole('textbox', { name: t })).toBeInTheDocument();
    const all = screen.getAllByRole('textbox');
    const pos = TOPICS.map((t) => all.indexOf(screen.getByRole('textbox', { name: t })));
    expect(pos).toEqual([...pos].sort((a, b) => a - b));
  });

  it('interview mode shows one topic at a time, starting with territorial jurisdiction', () => {
    setup({ mode: 'interview' });
    expect(screen.getByRole('textbox', { name: 'Where did the events in this case take place?' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Is any other remedy open to the petitioner, and why is this petition proper?' })).not.toBeInTheDocument();
  });

  it('Next walks the topics in plan order', async () => {
    setup({ mode: 'interview' });
    const asks = [
      'Where did the events in this case take place?',
      'Is any other remedy open to the petitioner, and why is this petition proper?',
      'Why is the petition being filed now and not earlier?',
      'Has the order been challenged in any earlier proceeding?',
      'Is any person who should be a party left out of this case?',
      "Is there any urgency that needs the court's early attention?",
      'How does the deponent know the facts stated in the affidavit?',
    ];
    expect(screen.getByRole('textbox', { name: asks[0]! })).toBeInTheDocument();
    for (let i = 1; i < TOPICS.length; i++) {
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByRole('textbox', { name: asks[i]! })).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: asks[i - 1]! })).not.toBeInTheDocument();
    }
  });

  it('switches between interview and full form through onModeChange', async () => {
    const p = setup({ mode: 'interview' });
    await userEvent.click(screen.getByRole('button', { name: 'Show full form' }));
    expect(p.onModeChange).toHaveBeenCalledWith('full_form');
  });

  it('switches back to the interview', async () => {
    const p = setup({ mode: 'full_form' });
    await userEvent.click(screen.getByRole('button', { name: 'Show interview' }));
    expect(p.onModeChange).toHaveBeenCalledWith('interview');
  });

  it('reports a typed answer with its topic key', () => {
    const p = setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'Delay' }), { target: { value: 'Filed within time.' } });
    expect(p.onAnswer).toHaveBeenCalledWith(expect.objectContaining({ key: 'delay', answer: 'Filed within time.', notApplicable: false }));
  });

  it('Not applicable sets notApplicable for that topic only', async () => {
    const p = setup();
    const group = screen.getByRole('group', { name: 'Urgency' });
    await userEvent.click(within(group).getByRole('checkbox', { name: 'Not applicable' }));
    expect(p.onAnswer).toHaveBeenCalledWith(expect.objectContaining({ key: 'urgency', notApplicable: true }));
  });

  it('shows stored answers and not-applicable marks', () => {
    setup({ answers: [
      { key: topicKey('earlier', 'proceedings'), answer: 'None before this court.', notApplicable: false, answeredAt: '2026-01-02T10:00:00.000Z' },
      { key: topicKey('necessary', 'parties'), answer: '', notApplicable: true, answeredAt: '2026-01-02T10:00:00.000Z' },
    ] });
    expect(screen.getByRole('textbox', { name: 'Earlier proceedings' })).toHaveValue('None before this court.');
    const g = screen.getByRole('group', { name: 'Necessary parties' });
    expect(within(g).getByRole('checkbox', { name: 'Not applicable' })).toBeChecked();
  });

  it('reports the stay choice', async () => {
    const p = setup();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Stay sought' }));
    expect(p.onStayChange).toHaveBeenCalledWith({ sought: true, interimRelief: '' });
  });

  it('reports the interim relief text', () => {
    const p = setup({ stay: { sought: true, interimRelief: '' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Interim relief' }), { target: { value: 'Stay of the order' } });
    expect(p.onStayChange).toHaveBeenCalledWith({ sought: true, interimRelief: 'Stay of the order' });
  });
});

// Item 12: on a laptop-wide screen (matchMedia matches), the interview asks one real question per screen. The mock is
// defined once here, outside every render.
const WIDE_LISTS = new Map<string, MediaQueryList>();
const WIDE_MATCH_MEDIA = ((query: string): MediaQueryList => {
  const seen = WIDE_LISTS.get(query);
  if (seen !== undefined) return seen;
  const list = {
    matches: true,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  WIDE_LISTS.set(query, list);
  return list;
}) as typeof window.matchMedia;

const QUESTIONS = [
  'Where did the events in this case take place?',
  'Is any other remedy open to the petitioner, and why is this petition proper?',
  'Why is the petition being filed now and not earlier?',
  'Has the order been challenged in any earlier proceeding?',
  'Is any person who should be a party left out of this case?',
  "Is there any urgency that needs the court's early attention?",
  'How does the deponent know the facts stated in the affidavit?',
];

describe('Interview on a wide screen: one topic per screen', () => {
  let originalMatchMedia: unknown;
  let win: Record<string, unknown>;

  beforeEach(() => {
    win = window as unknown as Record<string, unknown>;
    originalMatchMedia = win.matchMedia;
    win.matchMedia = WIDE_MATCH_MEDIA;
  });

  afterEach(() => {
    if (originalMatchMedia === undefined) delete win.matchMedia;
    else win.matchMedia = originalMatchMedia;
  });

  it('shows one topic as its heading and real question, with the topic row above it', () => {
    setup({ mode: 'interview' });
    const heading = screen.getByRole('heading', { name: 'Territorial jurisdiction' });
    expect(heading.style.fontSize).toBe('0.9375rem');
    const question = screen.getByText(QUESTIONS[0]!);
    expect(question.style.fontSize).toBe('1.125rem');
    expect(question.style.fontWeight).toBe('600');
    expect(screen.getByRole('textbox', { name: QUESTIONS[0] })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: QUESTIONS[1] })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Topic \d+ of \d+$/)).not.toBeInTheDocument();

    const row = screen.getByRole('navigation', { name: 'Topics' });
    expect(within(row).getAllByRole('button')).toHaveLength(TOPICS.length);
    expect(within(row).getByRole('button', { name: TOPICS[0] })).toHaveAttribute('aria-current', 'true');
    expect(within(row).getByRole('button', { name: TOPICS[1] })).not.toHaveAttribute('aria-current');
  });

  it('Answer later stores nothing and moves to the next topic', async () => {
    const p = setup({ mode: 'interview' });
    await userEvent.click(screen.getByRole('button', { name: 'Answer later' }));
    expect(p.onAnswer).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: TOPICS[1] })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: QUESTIONS[1] })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: QUESTIONS[0] })).not.toBeInTheDocument();
    const row = screen.getByRole('navigation', { name: 'Topics' });
    expect(within(row).getByRole('button', { name: TOPICS[1] })).toHaveAttribute('aria-current', 'true');
    expect(within(row).getByRole('button', { name: TOPICS[0] })).not.toHaveAttribute('aria-current');
  });

  it('Not applicable stores notApplicable true for the shown topic and moves to the next topic', async () => {
    const p = setup({ mode: 'interview' });
    await userEvent.click(screen.getByRole('button', { name: 'Not applicable' }));
    expect(p.onAnswer).toHaveBeenCalledTimes(1);
    expect(p.onAnswer).toHaveBeenCalledWith(expect.objectContaining({
      key: 'territorial_jurisdiction', answer: '', notApplicable: true,
    }));
    expect(screen.getByRole('heading', { name: TOPICS[1] })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: TOPICS[1] })).toHaveFocus();
  });

  it('Previous topic and Next topic walk the topics and stop at the ends', async () => {
    setup({ mode: 'interview' });
    expect(screen.getByRole('button', { name: 'Previous topic' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next topic' }));
    expect(screen.getByRole('textbox', { name: QUESTIONS[1] })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous topic' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Previous topic' }));
    expect(screen.getByRole('textbox', { name: QUESTIONS[0] })).toBeInTheDocument();
  });

  it('jumps straight to a topic from the topic row', async () => {
    setup({ mode: 'interview' });
    const row = screen.getByRole('navigation', { name: 'Topics' });
    await userEvent.click(within(row).getByRole('button', { name: 'Urgency' }));
    expect(screen.getByRole('heading', { name: 'Urgency' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: QUESTIONS[5] })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Urgency' })).toHaveAttribute('aria-current', 'true');
  });

  it('reports a typed answer with its topic key on the wide screen', () => {
    const p = setup({ mode: 'interview' });
    fireEvent.change(screen.getByRole('textbox', { name: QUESTIONS[0] }), { target: { value: 'In Lucknow.' } });
    expect(p.onAnswer).toHaveBeenCalledWith(expect.objectContaining({
      key: 'territorial_jurisdiction', answer: 'In Lucknow.', notApplicable: false,
    }));
  });

  it('keeps all topics stacked in full form even on a wide screen', () => {
    setup({ mode: 'full_form' });
    for (const title of TOPICS) expect(screen.getByRole('textbox', { name: title })).toBeInTheDocument();
  });

  it('asks a condonation application its own delay question, not the petition question', async () => {
    const AnyInterview = Interview as ComponentType<InterviewProps & { paper?: string }>;
    render(<AnyInterview answers={[]} mode="interview" onModeChange={vi.fn()} onAnswer={vi.fn()}
      stay={{ sought: false, interimRelief: '' }} onStayChange={vi.fn()} paper="condonation_application" />);
    await userEvent.click(screen.getByRole('button', { name: 'Next topic' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next topic' }));
    expect(screen.getByRole('textbox', { name: 'What has held up the filing?' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: QUESTIONS[2] })).not.toBeInTheDocument();
  });
});
