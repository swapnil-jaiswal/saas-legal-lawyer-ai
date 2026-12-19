// Hindi: the party register reads in Devanagari, its controls are found by their Hindi names, what it sends back is
// the same in either language, and a change of the interface language while the form is open keeps what was typed.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Party } from '@arzi/core/matter';
import type { UiLang } from '@arzi/core/signaturesNext';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { PartyRegister } from './PartyRegister';

const zorvan: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'], description: 'teacher' };
const mirel: Party = { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' };

// The mask label code gives each party is a fixed sign, not a word, and the aliases are what the advocate typed:
// neither is translated, so the test lets both through.
const DATA = ['[[PARTY_1]]', '[[PARTY_2]]', 'Z. Quillfeather'] as const;

const inLang = (lang: UiLang, parties: Party[], onChange: (p: Party[]) => void) =>
  render(
    <UiLangProvider value={lang}>
      <PartyRegister parties={parties} onChange={onChange} />
    </UiLangProvider>,
  );

const items = (): HTMLElement[] => screen.getAllByRole('listitem');

// What one click of the main action sends, with the id (made fresh each time) kept apart from the rest.
const addedParties = async (lang: UiLang, label: string): Promise<{ idsAreFresh: boolean; rest: unknown[] }> => {
  const onChange = vi.fn<(p: Party[]) => void>();
  const view = inLang(lang, [zorvan, mirel], onChange);
  await userEvent.click(screen.getByRole('button', { name: label }));
  const sent = onChange.mock.calls.at(-1)![0];
  view.unmount();
  return {
    idsAreFresh: sent.length === 3 && sent.slice(2).every((party) => /^party-/.test(party.id)),
    rest: sent.map(({ id: _id, ...rest }) => rest),
  };
};

describe('PartyRegister in Hindi', () => {
  it('says what an empty register says in Hindi, and nothing in English', () => {
    const onChange = vi.fn();
    const { container } = renderHindi(<PartyRegister parties={[]} onChange={onChange} />);

    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByRole('heading', { level: 3, name: 'पक्षकार रजिस्टर' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'पक्षकार जोड़ें' })).toHaveAttribute('id', 'party-register-add');
    expect(screen.getByText('अभी कोई पक्षकार नहीं है')).toBeInTheDocument();
    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('names every field, button and role of a filled register in Hindi, and leaves no English', async () => {
    const onChange = vi.fn();
    const { container } = renderHindi(<PartyRegister parties={[zorvan, mirel]} onChange={onChange} />);

    const first = within(items()[0]!);
    expect(first.getByRole('textbox', { name: 'नाम' })).toHaveValue('Zorvan Quillfeather');
    expect(first.getByRole('textbox', { name: 'अन्य नाम' })).toHaveValue('Z. Quillfeather');
    expect(first.getByRole('textbox', { name: 'विवरण' })).toHaveValue('teacher');
    expect(first.getByRole('combobox', { name: 'भूमिका' })).toHaveValue('petitioner');
    expect(first.getByRole('button', { name: 'ऊपर ले जाएँ' })).toBeDisabled();
    expect(first.getByRole('button', { name: 'नीचे ले जाएँ' })).toBeEnabled();
    expect(first.getByRole('button', { name: 'हटाएँ' })).toBeEnabled();

    // The stored role is still the code's own value: only the words shown change.
    const options = within(items()[1]!).getAllByRole('option') as HTMLOptionElement[];
    expect(options.map((option) => option.value)).toEqual([
      'petitioner',
      'respondent',
      'proforma_respondent',
      'deponent',
      'other_person',
    ]);
    expect(options.map((option) => option.textContent)).toEqual([
      'याचिकाकर्ता',
      'प्रतिवादी',
      'प्रपत्र प्रतिवादी',
      'शपथकर्ता',
      'अन्य व्यक्ति',
    ]);

    expect(englishLeft(container, DATA)).toEqual([]);
  });

  it('adds a party in Hindi with exactly the values it adds in English', async () => {
    const hindi = await addedParties('hi', 'पक्षकार जोड़ें');
    const english = await addedParties('en', 'Add party');
    expect(hindi.idsAreFresh).toBe(true);
    expect(hindi.rest).toEqual(english.rest);
    expect(hindi.rest).toEqual([
      { role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'], description: 'teacher' },
      { role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
      { role: 'other_person', order: 3, name: '', aliases: [], description: '' },
    ]);
  });

  it('changes a role in Hindi with the same values it sends in English', async () => {
    const changeRole = async (lang: UiLang, roleLabel: string): Promise<Party[]> => {
      const onChange = vi.fn<(p: Party[]) => void>();
      const view = inLang(lang, [zorvan, mirel], onChange);
      const role = lang === 'hi' ? 'भूमिका' : 'Role';
      await userEvent.selectOptions(within(items()[1]!).getByRole('combobox', { name: role }), roleLabel);
      const sent = onChange.mock.calls.at(-1)![0];
      view.unmount();
      return sent;
    };

    const hindi = await changeRole('hi', 'प्रपत्र प्रतिवादी');
    const english = await changeRole('en', 'Proforma respondent');
    expect(hindi).toEqual(english);
    expect(hindi.find((party) => party.id === 'p2')?.role).toBe('proforma_respondent');
  });

  it('moves a party in Hindi with the same result as in English', async () => {
    const moveDown = async (lang: UiLang, label: string): Promise<Party[]> => {
      const onChange = vi.fn<(p: Party[]) => void>();
      const view = inLang(lang, [zorvan, mirel], onChange);
      await userEvent.click(within(items()[0]!).getByRole('button', { name: label }));
      const sent = onChange.mock.calls.at(-1)![0];
      view.unmount();
      return sent;
    };

    const hindi = await moveDown('hi', 'नीचे ले जाएँ');
    const english = await moveDown('en', 'Move down');
    expect(hindi).toEqual(english);
    expect(hindi.map((party) => party.id)).toEqual(['p2', 'p1']);
    expect(hindi.map((party) => party.role)).toEqual(['respondent', 'petitioner']);
  });

  it('removes a party in Hindi with the same ids left as in English', async () => {
    const onChange = vi.fn<(p: Party[]) => void>();
    renderHindi(<PartyRegister parties={[zorvan, mirel]} onChange={onChange} />);
    await userEvent.click(within(items()[0]!).getByRole('button', { name: 'हटाएँ' }));
    expect(onChange.mock.calls.at(-1)![0].map((party) => party.id)).toEqual(['p2']);
  });

  it('keeps every field full width and the button row wrapping, so longer Hindi words cannot overflow at 375 px', () => {
    renderHindi(<PartyRegister parties={[zorvan, mirel]} onChange={vi.fn()} />);
    const first = within(items()[0]!);
    expect(first.getByRole('textbox', { name: 'नाम' }).style.width).toBe('100%');
    expect(first.getByRole('textbox', { name: 'अन्य नाम' }).style.width).toBe('100%');
    for (const button of first.getAllByRole('button')) expect(button.parentElement!.style.flexWrap).toBe('wrap');
  });

  it('keeps the name and the aliases typed when the language changes while the form is open', async () => {
    const Harness = () => {
      const [lang, setLang] = useState<UiLang>('en');
      const [parties, setParties] = useState<Party[]>([{ ...zorvan, name: '', aliases: [] }]);
      return (
        <UiLangProvider value={lang}>
          <button type="button" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>
            भाषा
          </button>
          <PartyRegister parties={parties} onChange={setParties} />
        </UiLangProvider>
      );
    };

    render(<Harness />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Zorvan Quillfeather' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Aliases' }), { target: { value: 'Z. Quillfeather\nZorvan Q.' } });
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Zorvan Quillfeather');

    await userEvent.click(screen.getByRole('button', { name: 'भाषा' }));

    expect(screen.getByRole('textbox', { name: 'नाम' })).toHaveValue('Zorvan Quillfeather');
    expect(screen.getByRole('textbox', { name: 'अन्य नाम' })).toHaveValue('Z. Quillfeather\nZorvan Q.');
  });
});
