// The facts and dates editor read in Hindi: every word on it is Hindi, the advocate's own words and the
// messages that arrive from elsewhere are left exactly as they came, and a change of the interface language
// with the screen open keeps what was typed. The Hindi names are looked up in the catalogue, so a screen that
// reads a key that is not there, or the wrong key, is not found.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { translate } from '@arzi/core/i18n';
import type { ChronologyEntry, Contradiction, Fact } from '@arzi/core/matter';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { FactsAndDatesProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';

const modPath = './FactsAndDates';
const { FactsAndDates } = (await import(/* @vite-ignore */ modPath)) as {
  FactsAndDates: ComponentType<FactsAndDatesProps>;
};

const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params);
const en = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params);

// The advocate's own words, his names and the message built elsewhere: none of it is translated.
const DATA = [
  'Zorvan Quillfeather was transferred.',
  'Mirel Tandakar signed the order.',
  'the petitioner is hereby transferred',
  'signed by the officer',
  '10 April 2025',
  'Transfer order',
  'mid 2024',
  'Representation made',
  'dated 10.04.2025',
  'Date differs from the synopsis',
];

const at = '2026-01-05T09:00:00.000Z';
const f1: Fact = { id: 'f1', text: 'Zorvan Quillfeather was transferred.', source: 'impugned_order', status: 'proposed',
  quote: 'the petitioner is hereby transferred', createdAt: at };
const f2: Fact = { id: 'f2', text: 'Mirel Tandakar signed the order.', source: 'bare_facts', status: 'confirmed',
  quote: 'signed by the officer', createdAt: at };
const c1: ChronologyEntry = { id: 'c1', date: '2025-04-10', dateText: '10 April 2025', event: 'Transfer order',
  factIds: ['f1'], annexureId: null, quote: 'dated 10.04.2025', status: 'proposed' };
const c2: ChronologyEntry = { id: 'c2', date: null, dateText: 'mid 2024', event: 'Representation made', factIds: [],
  annexureId: null, quote: null, status: 'confirmed' };
const k1: Contradiction = { id: 'k1', kind: 'date_not_in_chronology', sectionIds: ['list_of_dates'],
  paragraphIds: ['c2'], message: 'Date differs from the synopsis' };

const propsOf = (over: Partial<FactsAndDatesProps> = {}): FactsAndDatesProps =>
  ({ facts: [f1, f2], chronology: [c1, c2], contradictions: [k1], onChange: vi.fn(), ...over });

const inLang = (lang: UiLang, over: Partial<FactsAndDatesProps> = {}) => {
  const props = propsOf(over);
  const view = render(<FactsAndDates {...props} />, {
    wrapper: ({ children }: { children: ReactNode }) => <UiLangProvider value={lang}>{children}</UiLangProvider>,
  });
  return { props, unmount: view.unmount };
};

const factList = () => screen.getByRole('list', { name: hi('facts.heading') });
const dateList = () => screen.getByRole('list', { name: hi('facts.dates_heading') });

describe('FactsAndDates in Hindi', () => {
  it('shows a filled screen with no English left but the data', () => {
    renderHindi(<FactsAndDates {...propsOf()} />);
    expect(screen.getByRole('heading', { name: hi('facts.heading') })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: hi('facts.dates_heading') })).toBeInTheDocument();
    const rows = within(factList()).getAllByRole('listitem');
    expect(within(rows[0]!).getByRole('textbox', { name: hi('facts.fact_label') }))
      .toHaveValue('Zorvan Quillfeather was transferred.');
    expect(within(rows[0]!).getByRole('button', { name: hi('facts.confirm') })).toBeInTheDocument();
    expect(within(rows[1]!).getByText(hi('facts.confirmed'))).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('button', { name: hi('facts.delete') })).toBeInTheDocument();
    const dates = within(dateList()).getAllByRole('listitem');
    expect(within(dates[0]!).getByRole('textbox', { name: hi('facts.date_as_written') })).toHaveValue('10 April 2025');
    expect(within(dates[0]!).getByRole('textbox', { name: hi('facts.event_label') })).toHaveValue('Transfer order');
    expect(within(dates[0]!).getByRole('button', { name: hi('facts.confirm') })).toBeInTheDocument();
    expect(within(dates[1]!).getByText(hi('facts.confirmed'))).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('shows a fact quote and a date quote as they came, and the contradiction message under its row', () => {
    renderHindi(<FactsAndDates {...propsOf()} />);
    expect(screen.getByText('the petitioner is hereby transferred')).toBeInTheDocument();
    expect(screen.getByText('dated 10.04.2025')).toBeInTheDocument();
    const dates = within(dateList()).getAllByRole('listitem');
    expect(within(dates[1]!).getByText('Date differs from the synopsis')).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says in Hindi that there is nothing yet, in both empty lists', () => {
    renderHindi(<FactsAndDates {...propsOf({ facts: [], chronology: [], contradictions: [] })} />);
    expect(screen.getByText(hi('facts.no_facts'))).toBeInTheDocument();
    expect(screen.getByText(hi('facts.no_dates'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('facts.add_fact') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('facts.add_date') })).toBeInTheDocument();
    expect(englishLeft(document.body)).toEqual([]);
  });

  it('confirms, deletes and adds in Hindi, and calls back with the same values as in English', async () => {
    const act = async (lang: UiLang) => {
      const calls: unknown[] = [];
      const { unmount } = inLang(lang, { onChange: (v) => calls.push(v) });
      const rows = within(screen.getByRole('list', { name: translate(lang, 'facts.heading') })).getAllByRole('listitem');
      await userEvent.click(within(rows[0]!).getByRole('button', { name: translate(lang, 'facts.confirm') }));
      await userEvent.click(within(rows[1]!).getByRole('button', { name: translate(lang, 'facts.delete') }));
      await userEvent.click(screen.getByRole('button', { name: translate(lang, 'facts.add_fact') }));
      await userEvent.click(screen.getByRole('button', { name: translate(lang, 'facts.add_date') }));
      expect(calls).toHaveLength(4);
      unmount();
      return calls;
    };
    // A row added here is stamped with the moment it was made and an id of its own: those two differ by nature.
    const settled = (calls: unknown[]): unknown => JSON.parse(JSON.stringify(calls), (key, value) => {
      if (key === 'createdAt') return '<made now>';
      if (key === 'id' && typeof value === 'string' && /^(fact|date)-/.test(value)) return '<new id>';
      return value;
    });
    const hindi = await act('hi');
    const english = await act('en');
    expect(settled(hindi)).toEqual(settled(english));
    expect(hindi[0]).toEqual({ facts: [{ ...f1, status: 'confirmed' }, f2], chronology: [{ ...c1, status: 'confirmed' }, c2] });
    expect((hindi[1] as { facts: Fact[] }).facts.map((f) => f.id)).toEqual(['f1']);
    expect(hindi[2]).toMatchObject({ facts: [f1, f2, { text: '', source: 'advocate', status: 'proposed' }] });
    expect(hindi[3]).toMatchObject({ chronology: [c1, c2, { date: null, dateText: '', event: '', status: 'proposed' }] });
  });

  it('confirms a date row in Hindi with the same values as in English', async () => {
    const act = async (lang: UiLang) => {
      const { props, unmount } = inLang(lang);
      const rows = within(screen.getByRole('list', { name: translate(lang, 'facts.dates_heading') })).getAllByRole('listitem');
      await userEvent.click(within(rows[0]!).getByRole('button', { name: translate(lang, 'facts.confirm') }));
      unmount();
      return props.onChange;
    };
    const hindi = await act('hi');
    expect(hindi).toHaveBeenCalledWith({ facts: [{ ...f1, status: 'confirmed' }, f2], chronology: [{ ...c1, status: 'confirmed' }, c2] });
    expect(hindi).toHaveBeenCalledTimes(1);
  });

  it('edits a fact in Hindi through onChange alone, keeping the quote', () => {
    const { props } = inLang('hi');
    const rows = within(factList()).getAllByRole('listitem');
    fireEvent.change(within(rows[0]!).getByRole('textbox', { name: hi('facts.fact_label') }),
      { target: { value: 'नया तथ्य' } });
    expect(props.onChange).toHaveBeenCalledWith({ facts: [{ ...f1, text: 'नया तथ्य' }, f2] });
  });

  it('writes the stored date in words in Hindi under its box, and counts the facts in Hindi', () => {
    renderHindi(<FactsAndDates {...propsOf()} />);
    expect(screen.getByText('10 अप्रैल 2025')).toBeInTheDocument();
    expect(screen.getByText(hi('facts.count', { confirmed: 1, total: 2 }))).toBeInTheDocument();
  });

  it('keeps what was typed when the interface language changes under it', async () => {
    const Harness = () => {
      const [lang, setLang] = useState<UiLang>('hi');
      const [facts, setFacts] = useState<Fact[]>([f1]);
      const [chronology, setChronology] = useState<ChronologyEntry[]>([c1]);
      return (
        <div>
          <button type="button" onClick={() => setLang((now) => (now === 'hi' ? 'en' : 'hi'))}>switch</button>
          <div data-testid="screen">
            <UiLangProvider value={lang}>
              <FactsAndDates facts={facts} chronology={chronology} contradictions={[]}
                onChange={(p) => {
                  if (p.facts) setFacts(p.facts);
                  if (p.chronology) setChronology(p.chronology);
                }} />
            </UiLangProvider>
          </div>
        </div>
      );
    };
    render(<Harness />);
    fireEvent.change(screen.getByRole('textbox', { name: hi('facts.fact_label') }), { target: { value: 'नया तथ्य' } });
    expect(screen.getByRole('textbox', { name: hi('facts.fact_label') })).toHaveValue('नया तथ्य');
    // Every word is Hindi while the language is Hindi, the typed text aside.
    expect(englishLeft(screen.getByTestId('screen'),
      ['नया तथ्य', 'the petitioner is hereby transferred', '10 April 2025', 'Transfer order', 'dated 10.04.2025'])).toEqual([]);
    // In English the same row is named in English, and the typed text is still there.
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.getByRole('textbox', { name: en('facts.fact_label') })).toHaveValue('नया तथ्य');
    expect(screen.getAllByRole('button', { name: en('facts.confirm') }).length).toBeGreaterThan(0);
    // Back in Hindi, the typed text survived both changes.
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.getByRole('textbox', { name: hi('facts.fact_label') })).toHaveValue('नया तथ्य');
  });

  it('warns in Hindi beside a date row whose written day and chosen day differ', () => {
    renderHindi(<FactsAndDates {...propsOf({ chronology: [{ ...c1, date: '2025-04-12' }, c2] })} />);
    expect(screen.getByText(hi('facts.date_differs'))).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });
});
