// Hindi: the case-details form reads in Devanagari, every box is found by its Hindi label, the value it sends back is
// the same in either language, and a change of the interface language keeps what was typed.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CaseDetails as CaseDetailsValue } from '@arzi/core/matter';
import type { UiLang } from '@arzi/core/signaturesNext';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { CaseDetails } from './CaseDetails';

// What the advocate typed: names and places this test invented, which stay as written in every language.
const TYPED = ['Zq Invented Advocate', 'Made-up Court Line', 'Invented Town'] as const;
// The brand word "Word" in the Hindi heading is a product name, not an English sentence left behind.
const ALLOWED = [...TYPED, 'Word'] as const;

const LABELS_HI = [
  'न्यायालय',
  'न्यायपीठ',
  'वाद संख्या',
  'स्थगन प्रार्थना-पत्र संख्या',
  'अधिवक्ता का नाम',
  'अधिवक्ता का नामांकन',
  'किसकी ओर से',
  'शपथकर्ता',
  'स्थान',
  'दिनांक',
] as const;

describe('CaseDetails in Hindi', () => {
  it('shows the heading, the intro and every label in Hindi over empty boxes, with no English left', () => {
    const { container } = renderHindi(<CaseDetails details={{}} onChange={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'मुकदमे का विवरण' })).toBeInTheDocument();
    for (const label of LABELS_HI) expect(screen.getByRole('textbox', { name: label })).toHaveValue('');
    expect(screen.getAllByRole('textbox')).toHaveLength(LABELS_HI.length);
    // Design stage 6, item 14: the two group headings over the empty fields read in Hindi.
    expect(screen.getByRole('heading', { name: 'फ़ाइल के लिए ज़रूरी' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Word में खाली छपेगा' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((radio) => radio.closest('div')?.textContent)).toEqual(
      ['अभी उत्तर नहीं दिया', 'पहले कोई याचिका दाख़िल नहीं हुई', 'पहले एक याचिका दाख़िल हुई थी']);
    expect(englishLeft(container, ALLOWED)).toEqual([]);
  });

  it('gives every box a Hindi hint that explains the field', () => {
    const { container } = renderHindi(<CaseDetails details={{}} onChange={vi.fn()} />);
    for (const label of LABELS_HI) {
      const box = screen.getByRole('textbox', { name: label });
      const described = box.getAttribute('aria-describedby');
      expect(described, label).not.toBeNull();
      const hint = document.getElementById(described!);
      expect(hint, label).not.toBeNull();
      expect(hint!.textContent!.trim().length, label).toBeGreaterThan(10);
      // Every hint is a Hindi sentence, not an English one kept beside the label.
      expect(hint!.textContent, label).toMatch(/[\u0900-\u097F]/);
    }
    expect(englishLeft(container, ALLOWED)).toEqual([]);
  });

  it('shows the values it was given in Hindi, and leaves no English but what was typed', () => {
    const { container } = renderHindi(
      <CaseDetails details={{ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate', place: 'Invented Town' }} onChange={vi.fn()} />,
    );
    // Design stage 6, item 14: a filled detail is a read-only line "Label: value" in Hindi, not a box.
    expect(screen.getByText('न्यायालय: Made-up Court Line')).toBeInTheDocument();
    expect(screen.getByText('अधिवक्ता का नाम: Zq Invented Advocate')).toBeInTheDocument();
    expect(screen.getByText('स्थान: Invented Town')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'न्यायालय' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'न्यायपीठ' })).toHaveValue('');
    expect(englishLeft(container, ALLOWED)).toEqual([]);
  });

  it('sends back exactly the values it sends in English when a Hindi box is typed into', async () => {
    const send = (lang: UiLang, label: string, value: string): CaseDetailsValue => {
      const onChange = vi.fn<(details: CaseDetailsValue) => void>();
      const view = render(
        <UiLangProvider value={lang}>
          <CaseDetails details={{ court: 'Made-up Court Line' }} onChange={onChange} />
        </UiLangProvider>,
      );
      fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });
      const sent = onChange.mock.calls.at(-1)![0];
      view.unmount();
      return sent;
    };

    const hindi = send('hi', 'अधिवक्ता का नाम', 'Zq Invented Advocate');
    const english = send('en', 'Advocate name', 'Zq Invented Advocate');
    expect(hindi).toEqual(english);
    expect(hindi).toEqual({ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate' });
  });

  it('sends an empty string back when a Hindi box is cleared, as it does in English', async () => {
    const onChange = vi.fn<(details: CaseDetailsValue) => void>();
    renderHindi(<CaseDetails details={{ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate' }} onChange={onChange} />);
    const line = screen.getByText('अधिवक्ता का नाम: Zq Invented Advocate').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'बदलें' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'अधिवक्ता का नाम' }), { target: { value: '' } });
    expect(onChange.mock.calls.at(-1)![0]).toEqual({ court: 'Made-up Court Line', advocateName: '' });
  });

  it('keeps every label on a wrapping rule and every box full width, so longer Hindi labels cannot overflow at 375 px', () => {
    renderHindi(<CaseDetails details={{}} onChange={vi.fn()} />);
    for (const label of LABELS_HI) {
      const box = screen.getByRole('textbox', { name: label });
      const labelElement = document.querySelector(`label[for="${box.id}"]`) as HTMLElement;
      expect(labelElement.style.overflowWrap, label).toBe('anywhere');
      expect(box.style.width, label).toBe('100%');
    }
  });

  it('keeps the text typed when the language changes while the form is open', async () => {
    const Harness = () => {
      const [lang, setLang] = useState<UiLang>('en');
      const [details, setDetails] = useState<CaseDetailsValue>({});
      return (
        <UiLangProvider value={lang}>
          <button type="button" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>
            भाषा
          </button>
          <CaseDetails details={details} onChange={setDetails} />
        </UiLangProvider>
      );
    };

    render(<Harness />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Court' }), { target: { value: 'Made-up Court Line' } });
    const placeBox = screen.getByRole('textbox', { name: 'Place' })
    fireEvent.change(placeBox, { target: { value: 'Invented Town' } })
    fireEvent.blur(placeBox)
    // The detail left behind is a read-only line, and the one that lost focus is a line too.
    expect(screen.getByText('Court: Made-up Court Line')).toBeInTheDocument();
    expect(screen.getByText('Place: Invented Town')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'भाषा' }));

    expect(screen.getByRole('heading', { name: 'मुकदमे का विवरण' })).toBeInTheDocument();
    // Both details are kept, and both now read as Hindi lines.
    expect(screen.getByText('न्यायालय: Made-up Court Line')).toBeInTheDocument();
    expect(screen.getByText('स्थान: Invented Town')).toBeInTheDocument();
  });

  // Design stage 6, item 14: in Hindi, Change opens that one field with the focus in it and the value intact.
  it('opens a filled line on बदलें with the focus in the box, in Hindi', async () => {
    const onChange = vi.fn<(details: CaseDetailsValue) => void>();
    renderHindi(<CaseDetails details={{ court: 'Made-up Court Line' }} onChange={onChange} />);
    const line = screen.getByText('न्यायालय: Made-up Court Line').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'बदलें' }));
    const box = screen.getByRole('textbox', { name: 'न्यायालय' });
    expect(box).toHaveValue('Made-up Court Line');
    expect(box).toHaveFocus();
    fireEvent.change(box, { target: { value: 'दूसरा न्यायालय' } });
    expect(onChange.mock.calls.at(-1)![0]).toEqual({ court: 'दूसरा न्यायालय' });
  });
});


// Hindi, temporary injunction application: the court, the bench and the case number come from the document type's
// own questions, so the three boxes are not asked here; a stored value stays visible and editable.
describe('CaseDetails in Hindi: case details by document type', () => {
  it('hides the three cause-title fields for the injunction application and keeps the rest in Hindi', () => {
    const { container } = renderHindi(<CaseDetails docType="injunction_application" details={{}} onChange={vi.fn()} />);
    for (const label of ['न्यायालय', 'न्यायपीठ', 'वाद संख्या']) {
      expect(screen.queryByRole('textbox', { name: label }), label).not.toBeInTheDocument();
    }
    const needed = screen.getByRole('group', { name: 'फ़ाइल के लिए ज़रूरी' });
    expect(within(needed).getByRole('textbox', { name: 'अधिवक्ता का नाम' })).toBeInTheDocument();
    expect(within(needed).getAllByRole('textbox')).toHaveLength(1);
    const later = screen.getByRole('group', { name: 'Word में खाली छपेगा' });
    expect(within(later).getByRole('textbox', { name: 'स्थान' })).toBeInTheDocument();
    expect(within(later).getAllByRole('textbox')).toHaveLength(6);
    expect(englishLeft(container, ALLOWED)).toEqual([]);
  });

  it('keeps a stored Bench visible and editable in Hindi for the injunction application', async () => {
    const onChange = vi.fn<(details: CaseDetailsValue) => void>();
    const { container } = renderHindi(
      <CaseDetails docType="injunction_application" details={{ bench: 'Invented Bench' }} onChange={onChange} />,
    );
    expect(screen.getByText('न्यायपीठ: Invented Bench')).toBeInTheDocument();
    const line = screen.getByText('न्यायपीठ: Invented Bench').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'बदलें' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'न्यायपीठ' }), { target: { value: 'Other Invented Bench' } });
    expect(onChange.mock.calls.at(-1)![0]).toEqual({ bench: 'Other Invented Bench' });
    expect(screen.queryByRole('textbox', { name: 'न्यायालय' })).not.toBeInTheDocument();
    expect(englishLeft(container, [...ALLOWED, 'Invented Bench'])).toEqual([]);
  });
});
