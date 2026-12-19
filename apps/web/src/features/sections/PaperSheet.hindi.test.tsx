// The paper sheet and the view switch read in Hindi: nothing English is left but the data and the word "Word".
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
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
      .toEqual(['पक्षों का शीर्षतैयार नहीं', 'संक्षेपस्वीकृत', 'आधारतैयार']);
    const empty = screen.getByRole('region', { name: 'पक्षों का शीर्ष' });
    // Cause title is built by code: it says the app fills it in, in Hindi, with no draft action.
    expect(within(empty).getByText('ऐप इसे फ़ाइल बनाते समय भर देता है।')).toBeInTheDocument();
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
    fireEvent.click(within(synopsis).getByRole('button', { name: 'यह खंड तैयार करें' }));
    expect(p.onOpenSection).toHaveBeenCalledWith('synopsis');
  });

  it('folds the outline in Hindi', () => {
    setup({ wide: false });
    expect(screen.getByRole('button', { name: 'रूपरेखा' })).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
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
