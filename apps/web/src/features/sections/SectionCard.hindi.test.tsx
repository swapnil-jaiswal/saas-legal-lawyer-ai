// A section card read in Hindi: the empty card, the stale badge, the basis of a sworn paragraph, the revision picker
// and the three buttons, with the same values sent back as in English.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';

// The reason a section is stale and the draft text are the workspace's, so they stay as they are. A section's title is
// not data: it is a word of the screen and reads in the interface language, so the cards below are found by the Hindi
// name the catalogue gives them.
const DATA = ['Facts changed', 'The order was not complied with.', 'I am the petitioner.'];
const GROUNDS = 'आधार';
const AFFIDAVIT = 'शपथपत्र';

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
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
    expect(groundsCard.getByRole('button', { name: 'तैयार करें' })).toBeInTheDocument();
    expect(groundsCard.getByRole('combobox', { name: 'संस्करण' })).toBeInTheDocument();
    expect(groundsCard.getByRole('button', { name: 'संशोधित करें' })).toBeInTheDocument();
    expect(groundsCard.getByRole('button', { name: 'स्वीकृत करें' })).toBeInTheDocument();
    expect(card(AFFIDAVIT).getByRole('combobox', { name: 'आधार' })).toBeInTheDocument();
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
    const options = within(card(AFFIDAVIT).getByRole('combobox', { name: 'आधार' })).getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['तय नहीं', 'निजी जानकारी', 'अभिलेख', 'कानूनी सलाह']);
  });

  it('sets the basis of a sworn paragraph with the value the record holds, the same as in English', async () => {
    const hindi = props();
    renderHindi(<SectionsScreen {...hindi} />);
    await userEvent.selectOptions(card(AFFIDAVIT).getByRole('combobox', { name: 'आधार' }), 'अभिलेख');
    cleanup();

    const english = props();
    render(<SectionsScreen {...english} />);
    await userEvent.selectOptions(card('Affidavit').getByRole('combobox', { name: 'Basis' }), 'Records');
    expect(hindi.onSetBasis).toHaveBeenCalledWith('affidavit', 'a1', 'records');
    expect(english.onSetBasis).toHaveBeenCalledWith('affidavit', 'a1', 'records');
  });

  it('sends the revision number from Hindi as from English', async () => {
    const hindi = props();
    renderHindi(<SectionsScreen {...hindi} />);
    await userEvent.selectOptions(card(GROUNDS).getByRole('combobox', { name: 'संस्करण' }), 'संस्करण 1');
    expect(hindi.onSelectRevision).toHaveBeenCalledWith('grounds', 1);
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('Revise needs a non-blank instruction in Hindi and then sends it', async () => {
    const p = props();
    renderHindi(<SectionsScreen {...p} />);
    const revise = card(GROUNDS).getByRole('button', { name: 'संशोधित करें' });
    expect(revise).toBeDisabled();
    fireEvent.change(card(GROUNDS).getByRole('textbox', { name: 'संस्करण के लिए निर्देश' }),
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
