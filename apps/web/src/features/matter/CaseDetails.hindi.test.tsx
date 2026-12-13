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
  it('writes the heading, the intro and every label in Hindi over empty boxes, with no English left', () => {
    const { container } = renderHindi(<CaseDetails details={{}} onChange={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'मुकदमे का विवरण' })).toBeInTheDocument();
    for (const label of LABELS_HI) expect(screen.getByRole('textbox', { name: label })).toHaveValue('');
    expect(screen.getAllByRole('textbox')).toHaveLength(LABELS_HI.length);
    expect(screen.getAllByRole('radio').map((radio) => radio.closest('div')?.textContent)).toEqual(
      ['अभी उत्तर नहीं दिया', 'पहले कोई याचिका दाख़िल नहीं हुई', 'पहले एक याचिका दाख़िल हुई थी']);
    expect(englishLeft(container, TYPED)).toEqual([]);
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
    expect(englishLeft(container, TYPED)).toEqual([]);
  });

  it('shows the values it was given in Hindi, and leaves no English but what was typed', () => {
    const { container } = renderHindi(
      <CaseDetails details={{ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate', place: 'Invented Town' }} onChange={vi.fn()} />,
    );
    expect(screen.getByRole('textbox', { name: 'न्यायालय' })).toHaveValue('Made-up Court Line');
    expect(screen.getByRole('textbox', { name: 'अधिवक्ता का नाम' })).toHaveValue('Zq Invented Advocate');
    expect(screen.getByRole('textbox', { name: 'स्थान' })).toHaveValue('Invented Town');
    expect(screen.getByRole('textbox', { name: 'न्यायपीठ' })).toHaveValue('');
    expect(englishLeft(container, TYPED)).toEqual([]);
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

  it('sends an empty string back when a Hindi box is cleared, as it does in English', () => {
    const onChange = vi.fn<(details: CaseDetailsValue) => void>();
    renderHindi(<CaseDetails details={{ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate' }} onChange={onChange} />);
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
    fireEvent.change(screen.getByRole('textbox', { name: 'Place' }), { target: { value: 'Invented Town' } });
    expect(within(screen.getByRole('region', { name: 'Case details' })).getByRole('textbox', { name: 'Court' })).toHaveValue(
      'Made-up Court Line',
    );

    await userEvent.click(screen.getByRole('button', { name: 'भाषा' }));

    expect(screen.getByRole('heading', { name: 'मुकदमे का विवरण' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'न्यायालय' })).toHaveValue('Made-up Court Line');
    expect(screen.getByRole('textbox', { name: 'स्थान' })).toHaveValue('Invented Town');
  });
});
