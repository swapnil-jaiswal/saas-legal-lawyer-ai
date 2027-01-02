// A section card read in Hindi: the empty card, the stale badge, the basis of a sworn paragraph, the revision picker
// and the three buttons, with the same values sent back as in English.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';

// The reason a section is stale and the draft text are the workspace's, so they stay as they are. A section's title is
// not data: it is a word of the screen and reads in the interface language, so the cards below are found by the Hindi
// name the catalogue gives them.
const DATA = ['Facts changed', 'The order was not complied with.', 'I am the petitioner.'];
const GROUNDS = 'आधार';
const AFFIDAVIT = 'शपथपत्र';

const spec = (id: SectionSpec['id'], title: string, source: SectionSpec['source'] = 'model'): SectionSpec =>
  ({ id, document: 'petition', title, source, requiresFacts: false, contextFrom: [] });
const catalogue: SectionSpec[] = [spec('grounds', 'Grounds'), spec('affidavit', 'Affidavit')];

const at = '2026-02-01T10:00:00.000Z';
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
  revisions: [
    { rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g1', text: 'The notice was served.', factIds: [], basis: null }] },
    { rev: 2, createdAt: at, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g2', text: 'The order was not complied with.', factIds: [], basis: null }] },
  ] };
const affidavit: SectionDraft = { sectionId: 'affidavit', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'a1', text: 'I am the petitioner.', factIds: [], basis: null }] }] };

type ScreenProps = SectionsScreenProps & {
  instructions?: Readonly<Record<string, string>>;
  onInstruction?(id: string, text: string): void;
  documents?: readonly { id: SectionSpec['document']; label: string }[];
};

function props(over: Partial<ScreenProps> = {}): ScreenProps {
  return { catalogue, document: 'petition', onDocument: vi.fn(), sections: { grounds, affidavit }, labels: new Map(),
    render: (text) => text, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over };
}
const card = (name: string) => within(screen.getByRole('region', { name }));

describe('SectionCard in Hindi', () => {
  it('reads the card in Hindi with nothing English left but the data', () => {
    renderHindi(<SectionsScreen {...props()} />);
    const groundsCard = card(GROUNDS);
    expect(groundsCard.getByText('The order was not complied with.')).toBeInTheDocument();
    expect(groundsCard.getByRole('button', { name: /^यह खंड तैयार करें / })).toBeInTheDocument();
    fireEvent.click(groundsCard.getByRole('button', { name: 'पहले के संस्करण' }));
    expect(groundsCard.getByRole('combobox', { name: 'संस्करण' })).toBeInTheDocument();
    expect(groundsCard.getByRole('button', { name: 'फिर से तैयार करें' })).toBeInTheDocument();
    expect(groundsCard.getByRole('button', { name: 'स्वीकृत करें' })).toBeInTheDocument();
    expect(card(AFFIDAVIT).getByRole('combobox', { name: 'सत्यापन का आधार' })).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says a section has no draft yet, and reads the stale badge and its reason', () => {
    renderHindi(<SectionsScreen {...props({ sections: { grounds: { ...grounds, status: 'stale', staleBecause: 'Facts changed' } } })} />);
    expect(card(GROUNDS).getByText('पुराना')).toBeInTheDocument();
    expect(card(GROUNDS).getByText('Facts changed')).toBeInTheDocument();
    expect(card(AFFIDAVIT).getByText('अभी कोई मसौदा नहीं')).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says the basis is not set and offers the three choices in Hindi', () => {
    renderHindi(<SectionsScreen {...props()} />);
    const options = within(card(AFFIDAVIT).getByRole('combobox', { name: 'सत्यापन का आधार' })).getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['चुनें…', 'निजी जानकारी', 'अभिलेख', 'कानूनी सलाह']);
  });

  it('offers the Hindi basis controls on an application card; the sworn-text hint now lives on the next line', () => {
    const applicationSpec: SectionSpec = { id: 'application', document: 'misc_application', title: 'Application',
      source: 'model', requiresFacts: false, contextFrom: [] };
    const application: SectionDraft = { sectionId: 'application', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'One.', factIds: [], basis: null }, { id: 'p2', text: 'Two.', factIds: [], basis: null }] }] };
    renderHindi(<SectionsScreen {...props({ document: 'misc_application',
      documents: [{ id: 'misc_application', label: 'Application' }], catalogue: [applicationSpec],
      sections: { application } })} />);
    const region = card('आवेदन');
    // The sworn-text hint moved to the workspace's one next-step line; the card keeps no duplicate hint.
    expect(region.queryByText('इन अनुच्छेदों पर शपथ ली जाती है: समर्थन में शपथपत्र। उसे तैयार करने से पहले हर अनुच्छेद का आधार चुनें।')).toBeNull();
    expect(region.getByRole('combobox', { name: 'जिन पैराग्राफ़ों का आधार तय नहीं है, उन सबका आधार रखें' })).toBeInTheDocument();
    expect(region.getAllByRole('combobox', { name: 'सत्यापन का आधार' })).toHaveLength(2);
  });

  it('sets the basis of a sworn paragraph with the value the record holds, the same as in English', async () => {
    const hindi = props();
    renderHindi(<SectionsScreen {...hindi} />);
    await userEvent.selectOptions(card(AFFIDAVIT).getByRole('combobox', { name: 'सत्यापन का आधार' }), 'अभिलेख');
    cleanup();

    const english = props();
    render(<SectionsScreen {...english} />);
    await userEvent.selectOptions(card('Affidavit').getByRole('combobox', { name: 'Basis of verification' }), 'Records');
    expect(hindi.onSetBasis).toHaveBeenCalledWith('affidavit', 'a1', 'records');
    expect(english.onSetBasis).toHaveBeenCalledWith('affidavit', 'a1', 'records');
  });

  it('sends the revision number from Hindi as from English', async () => {
    const hindi = props();
    renderHindi(<SectionsScreen {...hindi} />);
    await userEvent.click(card(GROUNDS).getByRole('button', { name: 'पहले के संस्करण' }));
    await userEvent.selectOptions(card(GROUNDS).getByRole('combobox', { name: 'संस्करण' }), 'संस्करण 1');
    expect(hindi.onSelectRevision).toHaveBeenCalledWith('grounds', 1);
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('Revise needs a non-blank instruction in Hindi and then sends it', async () => {
    const p = props();
    renderHindi(<SectionsScreen {...p} />);
    const revise = card(GROUNDS).getByRole('button', { name: 'फिर से तैयार करें' });
    expect(revise).toBeDisabled();
    fireEvent.change(card(GROUNDS).getByRole('textbox', { name: 'बताएँ कि क्या बदलना है' }),
      { target: { value: 'Shorter' } });
    expect(revise).not.toBeDisabled();
    await userEvent.click(revise);
    expect(p.onRevise).toHaveBeenCalledWith('grounds', 'Shorter');
  });

  it('approves in Hindi and then reads approved', async () => {
    const p = props();
    renderHindi(<SectionsScreen {...p} />);
    await userEvent.click(card(GROUNDS).getByRole('button', { name: 'स्वीकृत करें' }));
    expect(p.onApprove).toHaveBeenCalledWith('grounds');
    cleanup();

    renderHindi(<SectionsScreen {...props({ sections: { grounds: { ...grounds, status: 'approved' }, affidavit } })} />);
    expect(card(GROUNDS).getByRole('button', { name: 'स्वीकृत' })).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });
});

// Version 1.5, in Hindi: the one next step of a card, and the sentence a section the model never writes carries.
const FILLED_HI = 'ऐप इसे फ़ाइल बनाते समय सार से भर देता है।';
const CAUSE_TITLE = 'पक्षों का शीर्ष';

describe('SectionCard in Hindi: the one next step', () => {
  it('marks यह खंड तैयार करें while the section has no draft', () => {
    renderHindi(<SectionsScreen {...props({ sections: {} })} />);
    expect((card(GROUNDS).getByRole('button', { name: /^यह खंड तैयार करें / }) as HTMLElement).className).toContain('btn-primary');
  });

  it('marks स्वीकृत करें while the draft is not approved, and nothing once it is', () => {
    renderHindi(<SectionsScreen {...props()} />);
    expect((card(GROUNDS).getByRole('button', { name: 'स्वीकृत करें' }) as HTMLElement).className).toContain('btn-primary');
    cleanup();
    renderHindi(<SectionsScreen {...props({ sections: { grounds: { ...grounds, status: 'approved' }, affidavit } })} />);
    expect(card(GROUNDS).getAllByRole('button').filter((b) => b.className.includes('btn-primary'))).toHaveLength(0);
  });

  it('says in Hindi where a section the model never writes comes from', () => {
    renderHindi(<SectionsScreen {...props({ catalogue: [spec('cause_title', 'Cause title', 'code')], sections: {} })} />);
    expect(card(CAUSE_TITLE).getByText(FILLED_HI)).toBeInTheDocument();
    expect(card(CAUSE_TITLE).queryByText('अभी कोई मसौदा नहीं')).not.toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says in Hindi how many paragraphs fewer the new version has, beside पहले के संस्करण', () => {
    const version = (n: number, count: number) => ({
      rev: n, createdAt: at, instruction: null, model: null, promptVersion: null,
      paragraphs: Array.from({ length: count }, (_, i) => (
        { id: `g${i + 1}`, text: 'The order was not complied with.', factIds: [], basis: null })),
    });
    const fewer: SectionDraft = { ...grounds, currentRev: 2, revisions: [version(1, 6), version(2, 5)] };
    renderHindi(<SectionsScreen {...props({ sections: { grounds: fewer, affidavit } })} />);
    expect(card(GROUNDS).getByText('नए संस्करण में पिछले संस्करण से 1 अनुच्छेद कम है।')).toBeInTheDocument();
    expect(card(GROUNDS).getByRole('button', { name: 'पहले के संस्करण' })).toBeInTheDocument();
    expect(card(GROUNDS).queryByText(/fewer than the one before/)).not.toBeInTheDocument();
    cleanup();
    const muchFewer: SectionDraft = { ...grounds, currentRev: 2, revisions: [version(1, 6), version(2, 1)] };
    renderHindi(<SectionsScreen {...props({ sections: { grounds: muchFewer, affidavit } })} />);
    expect(card(GROUNDS).getByText('नए संस्करण में पिछले संस्करण से 5 अनुच्छेद कम हैं।')).toBeInTheDocument();
  });
});

describe('the reason a section rests on words changed in the case register', () => {
  it('reads the reason in Hindi on the Hindi screen, and keeps the record English', () => {
    const stale: SectionDraft = { ...grounds, status: 'stale', staleBecause: CASE_STALE_REASON };
    renderHindi(<SectionsScreen {...props({ sections: { grounds: stale, affidavit } })} />);
    expect(card(GROUNDS).getByText(UI_CATALOGUE['sections.stale_words_changed']?.hi ?? '')).toBeInTheDocument();
    expect(card(GROUNDS).queryByText(CASE_STALE_REASON)).not.toBeInTheDocument();
    expect(stale.staleBecause).toBe(CASE_STALE_REASON);
    expect(UI_CATALOGUE['sections.stale_words_changed']?.en).toBe(CASE_STALE_REASON);
  });
});
