// A citation on the paper sheet (Fable 14, Astra 10): a citation of a listed authority reads as navy underlined
// words in the running text and opens that authority; a citation of an authority not on the list stays plain text.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { PaperSheet } from './PaperSheet';

const catalogue: SectionSpec[] = [
  { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model', requiresFacts: false, contextFrom: [] },
];
const at = '2026-02-01T10:00:00.000Z';
const TEXT = 'The rule is settled {{cite:au1#ps1}} and was followed {{cite:au9#ps2}} later.';
const grounds: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: TEXT, factIds: [], basis: null }] }] };
const labels = new Map<string, string>([['p1', '1']]);
// The screen's own citation words for a marker, as citesForScreen would give them.
// An invented reporter citation, built from parts as the other tests do.
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
const renderText = (text: string): string => text
  .replace('{{cite:au1#ps1}}', CITE)
  .replace('{{cite:au9#ps2}}', '[citation not on the list]');
const isListed = (id: string): boolean => id === 'au1';

const setup = (over: Partial<Parameters<typeof PaperSheet>[0]> = {}) => {
  const props = { catalogue, document: 'petition' as const, sections: { grounds }, labels, render: renderText,
    wide: true, onOpenParagraph: vi.fn(), onOpenSection: vi.fn(), ...over };
  return { props, ...render(<PaperSheet {...props} />) };
};

describe('PaperSheet citations', () => {
  it('underlines a listed citation in navy inside the running text and opens its authority at the marker', async () => {
    const onOpenAuthority = vi.fn();
    setup({ onOpenAuthority, isListedAuthority: isListed });
    const link = screen.getByRole('button', { name: CITE });
    expect(link.style.color).toBe('var(--accent)');
    expect(link.style.textDecoration).toBe('underline');
    // The words read as before: the paragraph text around the link is unchanged.
    expect(link.closest('.paper-sheet__para-text')?.textContent)
      .toBe(`The rule is settled ${CITE} and was followed [citation not on the list] later.`);
    await userEvent.click(link);
    expect(onOpenAuthority).toHaveBeenCalledTimes(1);
    expect(onOpenAuthority).toHaveBeenCalledWith('au1', 'p1', TEXT.indexOf('{{cite:au1#ps1}}'));
  });

  it('leaves a citation of an authority not on the list as plain text', () => {
    setup({ onOpenAuthority: vi.fn(), isListedAuthority: isListed });
    expect(screen.queryByRole('button', { name: '[citation not on the list]' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /ZQX|citation/ })).toHaveLength(1);
  });

  it('draws no link at all without onOpenAuthority: the paper reads exactly as render gives it', () => {
    setup({ isListedAuthority: isListed });
    expect(screen.queryByRole('button', { name: CITE })).toBeNull();
    expect(screen.getByText(`The rule is settled ${CITE} and was followed [citation not on the list] later.`))
      .toBeInTheDocument();
  });
});
