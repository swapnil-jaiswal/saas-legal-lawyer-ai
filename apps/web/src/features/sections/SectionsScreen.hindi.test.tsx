// The sections screen read in Hindi: its own words in Devanagari, nothing English left but the data it was given, and
// the same values sent back to the workspace as in English. A change of the language keeps what was typed.
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { SectionsScreenProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';

// The draft text comes from the workspace, so it is data and stays as it is. A section's title is a word of the screen
// and reads in the interface language, so the cards below are found by the Hindi name the catalogue gives them.
const TITLES: readonly string[] = [];
const CAUSE_TITLE = 'पक्षों का शीर्ष';
const SYNOPSIS = 'संक्षेप';
const GROUNDS = 'आधार';

const spec = (id: SectionSpec['id'], title: string, source: SectionSpec['source']): SectionSpec =>
  ({ id, document: 'petition', title, source, requiresFacts: false, contextFrom: [] });
const catalogue: SectionSpec[] = [spec('cause_title', 'Cause title', 'code'), spec('synopsis', 'Synopsis', 'model'),
  spec('list_of_dates', 'List of dates', 'code'), spec('grounds', 'Grounds', 'model')];

const at = '2026-02-01T10:00:00.000Z';
const rev = (n: number, text: string) => ({ rev: n, createdAt: at, instruction: null, model: null, promptVersion: null,
  paragraphs: [{ id: `g${String(n)}`, text, factIds: [], basis: null }] });
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
  revisions: [rev(1, 'First ground for Zorvan Quillfeather.'), rev(2, 'The order was not complied with.')] };

type ScreenProps = SectionsScreenProps & {
  instructions?: Readonly<Record<string, string>>;
  onInstruction?(id: string, text: string): void;
};

function props(over: Partial<ScreenProps> = {}): ScreenProps {
  return { catalogue, document: 'petition', onDocument: vi.fn(), sections: {}, labels: new Map(),
    render: (text) => text, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over };
}
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('SectionsScreen in Hindi', () => {
  it('names the tab list, both documents and an empty document in Hindi', () => {
    renderHindi(<SectionsScreen {...props({ document: 'stay', sections: {} })} />);
    expect(screen.getByRole('tablist', { name: 'दस्तावेज़' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'याचिका' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'स्थगन आवेदन' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Stay application' })).not.toBeInTheDocument();
    expect(screen.getByText('इस दस्तावेज़ में कोई खंड नहीं है')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'अंतर्विरोध जाँचें' })).toBeInTheDocument();
    expect(englishLeft(document.body, TITLES)).toEqual([]);
  });

  it('reads a filled card in Hindi with nothing English left but the data', () => {
    const p = props({ sections: { grounds }, instructions: { grounds: '' } });
    renderHindi(<SectionsScreen {...p} />);
    const groundsCard = card(GROUNDS);
    expect(groundsCard.getByText('The order was not complied with.')).toBeInTheDocument();
    expect(groundsCard.getByRole('button', { name: /^यह खंड तैयार करें / })).toBeInTheDocument();
    fireEvent.click(groundsCard.getByRole('button', { name: 'पहले के संस्करण' }));
    expect(groundsCard.getByRole('combobox', { name: 'संस्करण' })).toBeInTheDocument();
    expect(groundsCard.getByRole('textbox', { name: 'बताएँ कि क्या बदलना है' })).toBeInTheDocument();
    expect(groundsCard.getByRole('button', { name: 'फिर से तैयार करें' })).toBeInTheDocument();
    expect(groundsCard.getByRole('button', { name: 'स्वीकृत करें' })).toBeInTheDocument();
    expect(card(CAUSE_TITLE).getByText('ऐप इसे फ़ाइल बनाते समय सार से भर देता है।')).toBeInTheDocument();
    expect(englishLeft(document.body, [...TITLES, 'The order was not complied with.'])).toEqual([]);
  });

  it('shows the workspace error in Hindi, as it came', () => {
    renderHindi(<SectionsScreen {...props({ error: 'The model did not answer' })} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The model did not answer');
    expect(englishLeft(document.body, [...TITLES, 'The model did not answer'])).toEqual([]);
  });

  it('keeps Draft this section disabled in Hindi while that section is busy', () => {
    renderHindi(<SectionsScreen {...props({ busy: 'synopsis' })} />);
    expect(card(SYNOPSIS).getByRole('button', { name: /^यह खंड तैयार करें / })).toBeDisabled();
    expect(card(GROUNDS).getByRole('button', { name: /^यह खंड तैयार करें / })).not.toBeDisabled();
    expect(englishLeft(document.body, TITLES)).toEqual([]);
  });

  it('sends the same section id from Hindi as from English', async () => {
    const hindi = props({ sections: { grounds } });
    renderHindi(<SectionsScreen {...hindi} />);
    await userEvent.click(card(GROUNDS).getByRole('button', { name: /^यह खंड तैयार करें / }));
    cleanup();

    const english = props({ sections: { grounds } });
    render(<SectionsScreen {...english} />);
    await userEvent.click(card('Grounds').getByRole('button', { name: /^Draft this section / }));
    expect(hindi.onGenerate).toHaveBeenCalledWith('grounds');
    expect(english.onGenerate).toHaveBeenCalledWith('grounds');
  });

  it('asks for the contradiction check in Hindi', async () => {
    const p = props();
    renderHindi(<SectionsScreen {...p} />);
    await userEvent.click(screen.getByRole('button', { name: 'अंतर्विरोध जाँचें' }));
    expect(p.onAnalyzeContradictions).toHaveBeenCalledTimes(1);
  });
});

// The language is the workspace's, and a change of it redraws the same screen. What was typed in the revision box is
// the screen's own when the workspace holds none, so it must still be there afterwards.
const Harness = ({ p }: { p: ScreenProps }) => {
  const [lang, setLang] = useState<UiLang>('hi');
  return (
    <UiLangProvider value={lang}>
      <button type="button" onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}>
        switch
      </button>
      <div data-testid="screen">
        <SectionsScreen {...p} />
      </div>
    </UiLangProvider>
  );
};

describe('a change of the language', () => {
  it('keeps what was typed in the revision box', async () => {
    render(<Harness p={props({ sections: { grounds } })} />);
    const typed = () => within(screen.getByTestId('screen'));
    fireEvent.change(typed().getByRole('textbox', { name: 'बताएँ कि क्या बदलना है' }),
      { target: { value: 'Say the notice was posted' } });
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(within(screen.getByTestId('screen')).getByRole('textbox', { name: 'Tell Arzi what to change' }))
      .toHaveValue('Say the notice was posted');
    expect(within(screen.getByTestId('screen')).getByRole('tab', { name: 'Stay application' })).toBeInTheDocument();
  });
});
