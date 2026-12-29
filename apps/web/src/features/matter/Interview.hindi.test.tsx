// The same interview screen read in Hindi. Every state is checked for English left behind, the two mode buttons and
// the topic names are found by their Hindi names, an answer reaches the workspace with the same values as in English,
// and typed text stays on the screen when the language changes under it.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { InterviewAnswer } from '@arzi/core/matter';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { InterviewProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { Interview } from './Interview';

// jsdom's matchMedia says every query matches, so the tests that do not set a viewport are made narrow here and see
// the stacked phone layout, as before stage 6. The wide-screen tests replace it with a matching list below.
const NARROW_LISTS_HI = new Map<string, MediaQueryList>();
const NARROW_MATCH_MEDIA_HI = ((query: string): MediaQueryList => {
  const seen = NARROW_LISTS_HI.get(query);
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
  NARROW_LISTS_HI.set(query, list);
  return list;
}) as typeof window.matchMedia;
const JSDOM_MATCH_MEDIA_HI: unknown = (window as unknown as Record<string, unknown>).matchMedia;
beforeEach(() => {
  (window as unknown as Record<string, unknown>).matchMedia = NARROW_MATCH_MEDIA_HI;
});
afterEach(() => {
  const win = window as unknown as Record<string, unknown>;
  if (JSDOM_MATCH_MEDIA_HI === undefined) delete win.matchMedia;
  else win.matchMedia = JSDOM_MATCH_MEDIA_HI;
});

// The seven topics in their Hindi names, in plan order.
const TOPICS_HI = ['क्षेत्रीय अधिकारिता', 'ग्राह्यता और वैकल्पिक उपचार', 'देरी', 'पूर्व कार्यवाहियाँ',
  'आवश्यक पक्षकार', 'तात्कालिकता', 'शपथकर्ता का अधिकार'];

// What the advocate typed is data: it stays exactly as typed in both languages.
const TYPED = 'Filed within time.';
const RELIEF = 'Stay of the order';

// The callbacks the screen reports through, held apart from the props so a test can read what they were given.
function setup(over: Partial<InterviewProps> = {}) {
  const onAnswer = vi.fn<(answer: InterviewAnswer) => void>();
  const onModeChange = vi.fn<(mode: 'interview' | 'full_form') => void>();
  const onStayChange = vi.fn<(stay: MatterBodyV1['stay']) => void>();
  const props: InterviewProps = { answers: [], mode: 'full_form', onModeChange, onAnswer,
    stay: { sought: false, interimRelief: '' }, onStayChange, ...over };
  return { props, onAnswer, onModeChange, onStayChange };
}

// What arrived at the workspace, with the timestamp taken out: it is the hour of the click, not a value under test.
const reported = (answers: InterviewAnswer[]) => answers.map(({ answeredAt, ...rest }) => ({ ...rest, at: typeof answeredAt }));

// A provider whose language the test can change, standing in for the settings switch.
let changeUiLang: (lang: UiLang) => void = () => {};

// The smallest workspace this screen needs: it holds the answers and the language, as the real one does, so a change
// of the language re-renders the screen with the answers still in hand.
const Harness = () => {
  const [lang, setLang] = useState<UiLang>('en');
  const [answers, setAnswers] = useState<InterviewAnswer[]>([]);
  changeUiLang = setLang;
  return (
    <UiLangProvider value={lang}>
      <Interview
        answers={answers}
        mode="full_form"
        onModeChange={() => {}}
        onAnswer={(answer: InterviewAnswer) => setAnswers((all) => [...all.filter((a) => a.key !== answer.key), answer])}
        stay={{ sought: false, interimRelief: '' }}
        onStayChange={() => {}}
      />
    </UiLangProvider>
  );
};

describe('Interview in Hindi', () => {
  it('shows the full form in Hindi with no English left', () => {
    const { props } = setup();
    const { container } = renderHindi(<Interview {...props} />);
    for (const title of TOPICS_HI) expect(screen.getByRole('textbox', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'प्रश्नोत्तर दिखाएँ' })).toBeInTheDocument();
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toBeChecked();
    expect(englishLeft(container)).toEqual([]);
  });

  it('keeps the plan order of the topics in Hindi', () => {
    const { props } = setup();
    renderHindi(<Interview {...props} />);
    const all = screen.getAllByRole('textbox');
    const pos = TOPICS_HI.map((title) => all.indexOf(screen.getByRole('textbox', { name: title })));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect(pos).toEqual([...pos].sort((a, b) => a - b));
  });

  it('shows one topic at a time in Hindi, with the Hindi buttons', async () => {
    const { props } = setup({ mode: 'interview' });
    const { container } = renderHindi(<Interview {...props} />);
    expect(screen.getByRole('textbox', { name: 'इस मामले की घटनाएँ कहाँ हुईं?' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'क्या याची के पास कोई दूसरा उपचार खुला है, और यह याचिका क्यों उचित है?' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'पिछला' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'पूरा फ़ॉर्म दिखाएँ' })).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'अगला' }));
    expect(screen.getByRole('textbox', { name: 'क्या याची के पास कोई दूसरा उपचार खुला है, और यह याचिका क्यों उचित है?' })).toBeInTheDocument();
  });

  it('shows stored answers and ticks in Hindi, and leaves the typed words alone', () => {
    const answers: InterviewAnswer[] = [
      { key: 'delay', answer: TYPED, notApplicable: false, answeredAt: '2026-01-02T10:00:00.000Z' },
      { key: 'urgency', answer: '', notApplicable: true, answeredAt: '2026-01-02T10:00:00.000Z' },
    ];
    const { props } = setup({ answers, stay: { sought: true, interimRelief: RELIEF } });
    const { container } = renderHindi(<Interview {...props} />);
    expect(screen.getByRole('textbox', { name: 'देरी' })).toHaveValue(TYPED);
    expect(screen.getByRole('textbox', { name: 'अंतरिम राहत' })).toHaveValue(RELIEF);
    const group = screen.getByRole('group', { name: 'तात्कालिकता' });
    expect(within(group).getByRole('checkbox', { name: 'लागू नहीं' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'स्थगन माँगा गया' })).toBeChecked();
    expect(englishLeft(container, [TYPED, RELIEF])).toEqual([]);
  });

  it('reports an answer with the same values in Hindi as in English', () => {
    const callsIn = (hindi: boolean) => {
      const { props, onAnswer } = setup();
      if (hindi) renderHindi(<Interview {...props} />);
      else render(<Interview {...props} />);
      fireEvent.change(screen.getByRole('textbox', { name: hindi ? 'देरी' : 'Delay' }), { target: { value: TYPED } });
      const calls = reported(onAnswer.mock.calls.map(([answer]) => answer));
      cleanup();
      return calls;
    };
    expect(callsIn(true)).toEqual(callsIn(false));
    expect(callsIn(false)).toEqual([{ key: 'delay', answer: TYPED, notApplicable: false, at: 'string' }]);
  });

  it('marks a topic not applicable in Hindi and sends the same value as in English', async () => {
    const { props, onAnswer } = setup();
    renderHindi(<Interview {...props} />);
    await userEvent.click(within(screen.getByRole('group', { name: 'आवश्यक पक्षकार' }))
      .getByRole('checkbox', { name: 'लागू नहीं' }));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ key: 'necessary_parties', notApplicable: true }));
    const hindi = reported(onAnswer.mock.calls.map(([answer]) => answer));

    cleanup();
    const english = setup();
    render(<Interview {...english.props} />);
    await userEvent.click(within(screen.getByRole('group', { name: 'Necessary parties' }))
      .getByRole('checkbox', { name: 'Not applicable' }));
    expect(reported(english.onAnswer.mock.calls.map(([answer]) => answer))).toEqual(hindi);
  });

  it('switches the mode through the Hindi buttons with the same value as in English', async () => {
    const { props, onModeChange } = setup({ mode: 'interview' });
    renderHindi(<Interview {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'पूरा फ़ॉर्म दिखाएँ' }));
    expect(onModeChange).toHaveBeenCalledWith('full_form');

    cleanup();
    const english = setup({ mode: 'full_form' });
    render(<Interview {...english.props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show interview' }));
    expect(english.onModeChange).toHaveBeenCalledWith('interview');
  });

  it('keeps the typed answer when the language changes while the screen is open', () => {
    render(<Harness />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Delay' }), { target: { value: TYPED } });

    act(() => changeUiLang('hi'));

    expect(screen.getByRole('textbox', { name: 'देरी' })).toHaveValue(TYPED);
    expect(screen.getByRole('button', { name: 'प्रश्नोत्तर दिखाएँ' })).toBeInTheDocument();
  });
});

// Item 12 on a laptop-wide screen, read in Hindi: one real question per topic, the topic row, the two ways out and
// the topic walk, with no English left. The matchMedia mock is defined once, outside every render.
const WIDE_LISTS_HI = new Map<string, MediaQueryList>();
const WIDE_MATCH_MEDIA_HI = ((query: string): MediaQueryList => {
  const seen = WIDE_LISTS_HI.get(query);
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
  WIDE_LISTS_HI.set(query, list);
  return list;
}) as typeof window.matchMedia;

const QUESTIONS_HI = [
  'इस मामले की घटनाएँ कहाँ हुईं?',
  'क्या याची के पास कोई दूसरा उपचार खुला है, और यह याचिका क्यों उचित है?',
  'यह याचिका अभी क्यों दायर की जा रही है, पहले क्यों नहीं?',
  'क्या इस आदेश को किसी पूर्व कार्यवाही में चुनौती दी गई है?',
  'क्या इस मामले में कोई ऐसा व्यक्ति छूट गया है जो पक्षकार होना चाहिए?',
  'क्या कोई ऐसी तात्कालिकता है जिस पर न्यायालय का शीघ्र ध्यान चाहिए?',
  'शपथकर्ता को शपथ-पत्र में दिए तथ्यों का ज्ञान कैसे है?',
];

describe('Interview in Hindi on a wide screen: one topic per screen', () => {
  let originalMatchMedia: unknown;
  let win: Record<string, unknown>;

  beforeEach(() => {
    win = window as unknown as Record<string, unknown>;
    originalMatchMedia = win.matchMedia;
    win.matchMedia = WIDE_MATCH_MEDIA_HI;
  });

  afterEach(() => {
    if (originalMatchMedia === undefined) delete win.matchMedia;
    else win.matchMedia = originalMatchMedia;
  });

  it('asks the first real question in Hindi with the topic row and the two ways out, no English left', async () => {
    const { props } = setup({ mode: 'interview' });
    const { container } = renderHindi(<Interview {...props} />);
    expect(screen.getByRole('heading', { name: TOPICS_HI[0] })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: QUESTIONS_HI[0] })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: QUESTIONS_HI[1] })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'विषय' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'बाद में उत्तर दें' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'लागू नहीं' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'पिछला विषय' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'अगला विषय' })).toBeEnabled();
    expect(screen.queryByText(/^विषय \d+ \/ \d+$/)).not.toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'बाद में उत्तर दें' }));
    expect(screen.getByRole('heading', { name: TOPICS_HI[1] })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: QUESTIONS_HI[1] })).toBeInTheDocument();
  });

  it('keeps a marked topic on screen in Hindi when the mark is cleared and set again', async () => {
    const Harness = () => {
      const [answers, setAnswers] = useState<InterviewAnswer[]>([{ key: 'territorial_jurisdiction',
        answer: '', notApplicable: true, answeredAt: '2026-01-02T10:00:00.000Z' }]);
      return <Interview answers={answers} mode="interview" onModeChange={() => {}}
        onAnswer={(next) => setAnswers((all) => [...all.filter((a) => a.key !== next.key), next])}
        stay={{ sought: false, interimRelief: '' }} onStayChange={() => {}} />;
    };
    renderHindi(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'लागू नहीं' }));
    await userEvent.click(screen.getByRole('button', { name: 'लागू नहीं' }));
    expect(screen.getByRole('button', { name: 'लागू नहीं' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('textbox', { name: QUESTIONS_HI[0] })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: QUESTIONS_HI[1] })).not.toBeInTheDocument();
  });

  it('marks a topic not applicable in Hindi with the same value as in English', async () => {
    const { props, onAnswer } = setup({ mode: 'interview' });
    renderHindi(<Interview {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'लागू नहीं' }));
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({
      key: 'territorial_jurisdiction', answer: '', notApplicable: true,
    }));
  });
});
