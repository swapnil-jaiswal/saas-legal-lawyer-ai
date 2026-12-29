// The annexure list read in Hindi: every word the screen owns is Devanagari, only the advocate's data stays as it is,
// the same values leave through onChange as in English, and a language change keeps what was typed.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Annexure } from '@arzi/core/matter';
import type { CourtTemplate } from '@arzi/core/template';
import type { AnnexureReference } from '@arzi/core/annexures';
import type { UiLang } from '@arzi/core/signaturesNext';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { AnnexureList } from './AnnexureList';

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const a1: Annexure = { id: 'a1', label: 'Exhibit Q-1', description: 'Notice to Zorvan Quillfeather', date: '2025-03-01', attached: true, scanned: false };
const a2: Annexure = { id: 'a2', label: 'Exhibit Q-2', description: 'Reply of Mirel Tandakar', date: null, attached: false, scanned: false };

const named = (label: string, paragraphId: string, place: string, sectionId: AnnexureReference['sectionId'] = 'facts'):
  AnnexureReference => ({ label, place, sectionId, paragraphId });
const bothNames = [named('Exhibit Q-1', 'f1', 'Facts, paragraph 1'), named('Exhibit Q-2', 'f2', 'Grounds, paragraph 3')];

// What the test itself put on the screen: labels, descriptions and the places a text names. Never a word of the screen.
const DATA = ['Exhibit Q-1', 'Exhibit Q-2', 'Exhibit Q-3', 'Exhibit Q-5', 'Exhibit Q-6', 'Notice to Zorvan Quillfeather',
  'Reply of Mirel Tandakar', 'Zorvan Quillfeather', 'Mirel Tandakar', 'Facts, paragraph 1', 'Grounds, paragraph 3',
  'Facts, paragraph 9', 'List of dates, row 2', '2025-03-01'];
const items = () => screen.getAllByRole('listitem');
const allowed = () => englishLeft(document.body, DATA);

describe('AnnexureList in Hindi', () => {
  it('says an empty list is empty and offers the one action, with no English left', () => {
    renderHindi(<AnnexureList annexures={[]} onChange={vi.fn()} template={template} />);
    expect(screen.getByText('अभी कोई अनुलग्नक नहीं है')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'अनुलग्नक जोड़ें' })).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('names every field and button of a filled list in Hindi, and leaves only the data in English', () => {
    renderHindi(<AnnexureList annexures={[a1, a2]} onChange={vi.fn()} template={template} references={bothNames} />);
    const first = items()[0]!;
    expect(within(first).getByText('Exhibit Q-1')).toBeInTheDocument();
    expect(within(first).getByRole('textbox', { name: 'विवरण' })).toHaveValue('Notice to Zorvan Quillfeather');
    expect(within(first).getByLabelText('दिनांक')).toBeInTheDocument();
    expect(within(first).getByRole('checkbox', { name: 'संलग्न' })).toBeChecked();
    expect(within(first).getByRole('checkbox', { name: 'स्कैन किया गया' })).not.toBeChecked();
    expect(within(first).getByRole('button', { name: 'ऊपर ले जाएँ' })).toBeDisabled();
    expect(within(first).getByRole('button', { name: 'नीचे ले जाएँ' })).toBeEnabled();
    expect(within(first).getByRole('button', { name: 'हटाएँ' })).toBeInTheDocument();
    expect(screen.getByText('अंक वैसे ही रहेंगे, क्योंकि पाठ में उनका ज़िक्र है।')).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('offers the second numbering only when the order differs, in Hindi', () => {
    renderHindi(<AnnexureList annexures={[a2, a1]} onChange={vi.fn()} template={template} />);
    expect(screen.getByRole('button', { name: 'इसी क्रम में फिर से अंक दें' })).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('says in Hindi that the Word index and the joined PDF follow the saved filing order', () => {
    renderHindi(<AnnexureList annexures={[a1, a2]} onChange={vi.fn()} template={template} filingOrder />);
    expect(screen.getByText('वर्ड इंडेक्स और जुड़ी हुई पीडीएफ़, पीडीएफ़ पैनल में सहेजे गए फ़ाइलिंग क्रम का अनुसरण करते हैं, यहाँ दिखाए गए क्रम का नहीं।')).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('asks the advocate to read the draft first, in Hindi, when no text names an annexure', async () => {
    const onChange = vi.fn();
    renderHindi(<AnnexureList annexures={[a2, a1]} onChange={onChange} template={template} />);
    await userEvent.click(screen.getByRole('button', { name: 'इसी क्रम में फिर से अंक दें' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText('ऐसा कोई पाठ नहीं मिला जिसमें किसी अनुलग्नक का नाम हो। पहले मसौदा खुद पढ़कर देखें।')).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('shows the places a text names in Hindi and names each place as the workspace did', async () => {
    const onChange = vi.fn();
    renderHindi(<AnnexureList annexures={[a2, a1]} onChange={onChange} template={template} references={bothNames} />);
    await userEvent.click(screen.getByRole('button', { name: 'इसी क्रम में फिर से अंक दें' }));
    expect(screen.getByText('Exhibit Q-1 का ज़िक्र Facts, paragraph 1 में है')).toBeInTheDocument();
    expect(screen.getByText('Exhibit Q-2 का ज़िक्र Grounds, paragraph 3 में है')).toBeInTheDocument();
    expect(screen.getByText(/पहले वे वाक्य खुद ठीक करें/)).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('speaks of an annexure whose number could not be read without inventing one, in Hindi', async () => {
    const refs = [named('', 'f9', 'Facts, paragraph 9')];
    renderHindi(<AnnexureList annexures={[a2, a1]} onChange={vi.fn()} template={template} references={refs} />);
    await userEvent.click(screen.getByRole('button', { name: 'इसी क्रम में फिर से अंक दें' }));
    expect(screen.getByText('Facts, paragraph 9 में एक अनुलग्नक का ज़िक्र है')).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('marks the places to check after the second press, in Hindi', async () => {
    const receipt: Annexure = { ...a1, id: 'r1', label: 'Exhibit Q-2' };
    const order: Annexure = { ...a2, id: 'o1', label: 'Exhibit Q-1' };
    renderHindi(<AnnexureList annexures={[receipt, order]} onChange={vi.fn()} template={template} references={bothNames} />);
    await userEvent.click(screen.getByRole('button', { name: 'इसी क्रम में फिर से अंक दें' }));
    expect(screen.queryByText(/जाँची जानी चाहिए/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'इसी क्रम में फिर से अंक दें' }));
    expect(screen.getByText(/ये जगहें जाँची जानी चाहिए/)).toBeInTheDocument();
    expect(screen.getByText(/मसौदे में अब भी पुराने शब्द छपेंगे/)).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('add, move and remove report exactly the values they report in English', async () => {
    const values = (list: readonly Annexure[]) => list.map((a) => [a.label, a.description, a.date, a.attached, a.scanned]);

    const hindi = vi.fn();
    renderHindi(<AnnexureList annexures={[a1, a2]} onChange={hindi} template={template} />);
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक जोड़ें' }));
    await userEvent.click(within(items()[1]!).getByRole('button', { name: 'नीचे ले जाएँ' }));
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'हटाएँ' }));
    const inHindi = values(hindi.mock.calls.map((call) => call[0] as Annexure[]).at(-1)!);
    const callsInHindi = hindi.mock.calls.length;
    cleanup();

    const english = vi.fn();
    render(<AnnexureList annexures={[a1, a2]} onChange={english} template={template} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add annexure' }));
    await userEvent.click(within(items()[1]!).getByRole('button', { name: 'Move down' }));
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'Remove' }));
    const inEnglish = values(english.mock.calls.map((call) => call[0] as Annexure[]).at(-1)!);

    expect(callsInHindi).toBe(english.mock.calls.length);
    expect(inHindi).toEqual(inEnglish);
  });

  it('reports a change of the language while the screen is open and keeps the typed description', async () => {
    const onChange = vi.fn();
    const Screen = ({ children }: { children: ReactNode }) => {
      const [lang, setLang] = useState<UiLang>('hi');
      return (
        <UiLangProvider value={lang}>
          {children}
          <button type="button" onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}>toggle-language</button>
        </UiLangProvider>
      );
    };
    const Held = () => {
      const [list, setList] = useState<Annexure[]>([{ ...a1, description: '' }]);
      return (
        <AnnexureList annexures={list} template={template}
          onChange={(next) => { setList(next); onChange(next); }} />
      );
    };
    render(<Screen><Held /></Screen>);

    await userEvent.type(within(items()[0]!).getByRole('textbox', { name: 'विवरण' }), 'Typed by the advocate');
    expect(within(items()[0]!).getByRole('textbox', { name: 'विवरण' })).toHaveValue('Typed by the advocate');

    await userEvent.click(screen.getByRole('button', { name: 'toggle-language' }));
    const box = within(items()[0]!).getByRole('textbox', { name: 'Description' });
    expect(box).toHaveValue('Typed by the advocate');
    expect(onChange.mock.calls.at(-1)![0][0].description).toBe('Typed by the advocate');
  });
});
