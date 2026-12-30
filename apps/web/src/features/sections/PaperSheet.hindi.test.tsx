// The paper sheet and the view switch read in Hindi: nothing English is left but the data and the word "Word".
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { CASE_STALE_REASON } from '@arzi/core/caseTypes';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { PaperSheet, DraftViewSwitch } from './PaperSheet';

const spec = (id: SectionSpec['id'], document: SectionSpec['document'], title: string, source: SectionSpec['source']): SectionSpec =>
  ({ id, document, title, source, requiresFacts: false, contextFrom: [] });
const catalogue: SectionSpec[] = [
  spec('cause_title', 'petition', 'Cause title', 'code'),
  spec('synopsis', 'petition', 'Synopsis', 'model'),
  spec('grounds', 'petition', 'Grounds', 'model'),
];
const at = '2026-02-01T10:00:00.000Z';
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'g1', text: 'The notice was served.', factIds: [], basis: null }] }] };
const synopsis: SectionDraft = { sectionId: 'synopsis', status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 's1', text: 'The petitioner seeks relief.', factIds: [], basis: null }] }] };
const DATA = ['Word', 'The notice was served.', 'The petitioner seeks relief.', '1'];

function setup(over: Partial<Parameters<typeof PaperSheet>[0]> = {}) {
  const props = { catalogue, document: 'petition' as const, sections: { grounds, synopsis },
    labels: new Map([['g1', '1']]), render: (text: string) => text, wide: true,
    onOpenParagraph: vi.fn(), onOpenSection: vi.fn(), ...over };
  renderHindi(<PaperSheet {...props} />);
  return props;
}

describe('PaperSheet in Hindi', () => {
  it('reads the label, the headings, the statuses and the empty section in Hindi', () => {
    setup();
    expect(screen.getByText('पढ़ने का रूप, अंतिम Word प्रारूप नहीं')).toBeInTheDocument();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['पक्षों का शीर्ष', 'संक्षेप', 'आधार']);
    const outline = screen.getByRole('navigation', { name: 'रूपरेखा' });
    expect(within(outline).getAllByRole('listitem').map((li) => li.textContent))
      // A part the app builds itself is filled from the Brief, never Not drafted (5cbe5344, as in the English test).
      .toEqual(['पक्षों का शीर्षसार से भरा जाता है', 'संक्षेपस्वीकृत', 'आधारतैयार']);
    const empty = screen.getByRole('region', { name: 'पक्षों का शीर्ष' });
    // Cause title is built by code: it says it is filled from the Brief, in Hindi, with no draft action (5cbe5344).
    expect(within(empty).getByText('सार से भरा जाता है')).toBeInTheDocument();
    expect(within(empty).queryByRole('button')).not.toBeInTheDocument();
    const grounds = screen.getByRole('region', { name: 'आधार' });
    expect(within(grounds).getByRole('button', { name: 'अनुच्छेद 1 संपादित करें' })).toBeInTheDocument();
    expect(within(grounds).getByText('The notice was served.').closest('button')).toBeNull();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('opens the section from the Hindi button and the paragraph with its ids', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: 'अनुच्छेद 1 संपादित करें' }));
    expect(p.onOpenParagraph).toHaveBeenCalledWith('grounds', 'g1');
  });

  it('shows the Hindi draft button on an empty model section', () => {
    const p = setup({ sections: { grounds, synopsis: undefined } as unknown as Record<string, SectionDraft> });
    const synopsis = screen.getByRole('region', { name: 'संक्षेप' });
    expect(within(synopsis).getByText('संक्षेप: अभी तैयार नहीं')).toBeInTheDocument();
    fireEvent.click(within(synopsis).getByRole('button', { name: 'संक्षेप तैयार करें' }));
    expect(p.onOpenSection).toHaveBeenCalledWith('synopsis');
    expect(screen.getByRole('button', { name: 'अगला खंड तैयार करें: संक्षेप' })).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says in Hindi that the List of dates has no row and offers to add dates', () => {
    setup({ catalogue: [{ id: 'list_of_dates', document: 'petition', title: 'List of dates', source: 'code', requiresFacts: false, contextFrom: [] }],
      chronology: [], onAddDates: vi.fn() });
    expect(screen.getByText('शामिल करने के लिए कोई तारीख नहीं')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'तारीखें जोड़ें' })).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('folds the outline in Hindi', () => {
    setup({ wide: false });
    expect(screen.getByRole('button', { name: 'रूपरेखा' })).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('reads Basis of verification, Choose…, Change this section and the waiting dates in Hindi', () => {
    const facts: SectionDraft = { ...grounds, sectionId: 'facts' };
    setup({
      catalogue: [{ id: 'list_of_dates', document: 'petition', title: 'List of dates', source: 'code', requiresFacts: false, contextFrom: [] },
        spec('facts', 'petition', 'Facts', 'model')],
      sections: { facts }, onSetBasis: vi.fn(), onApprove: vi.fn(), onAddDates: vi.fn(),
      listOfDates: { prints: true, title: null, columns: [], rows: [], waiting: 3 },
    });
    const select = screen.getByRole('combobox', { name: 'सत्यापन का आधार' });
    expect(within(select).getAllByRole('option')[0]?.textContent).toBe('चुनें…');
    expect(screen.getByRole('button', { name: 'यह खंड बदलें' })).toBeInTheDocument();
    expect(screen.getByText('3 तारीखें आपकी जाँच की प्रतीक्षा में हैं')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'तारीखें जाँचें' })).toBeInTheDocument();
    expect(englishLeft(document.body, [...DATA, '3'])).toEqual([]);
  });
});

describe('DraftViewSwitch in Hindi', () => {
  it('names both choices in Hindi and keeps aria-pressed', () => {
    const onView = vi.fn();
    renderHindi(<DraftViewSwitch view="sheet" onView={onView} />);
    const reading = screen.getByRole('button', { name: 'पढ़ने का रूप' });
    const editing = screen.getByRole('button', { name: 'खंड संपादित करें' });
    expect(reading).toHaveAttribute('aria-pressed', 'true');
    expect(editing).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(editing);
    expect(onView).toHaveBeenCalledWith('cards');
    expect(englishLeft(document.body, [])).toEqual([]);
  });
});

describe('the reason a section rests on words changed in the case register on the paper sheet', () => {
  it('reads the reason in Hindi on the Hindi screen, and keeps the record English', () => {
    const stale: SectionDraft = { ...grounds, status: 'stale', staleBecause: CASE_STALE_REASON };
    setup({ sections: { grounds: stale, synopsis }, onApprove: vi.fn() });
    const region = screen.getByRole('region', { name: 'आधार' });
    expect(within(region).getByText(UI_CATALOGUE['sections.stale_words_changed']?.hi ?? '')).toBeInTheDocument();
    expect(within(region).queryByText(CASE_STALE_REASON)).not.toBeInTheDocument();
    expect(stale.staleBecause).toBe(CASE_STALE_REASON);
    expect(UI_CATALOGUE['sections.stale_words_changed']?.en).toBe(CASE_STALE_REASON);
  });
});
