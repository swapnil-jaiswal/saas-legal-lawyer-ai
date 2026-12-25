// @vitest-environment jsdom
// The download block for a sworn paragraph tells the advocate which word to look for. It must be the word the box shows.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { messageIn } from '@arzi/core/messages';
import type { SectionDraft, SectionSpec } from '@arzi/core/matter';
import { SectionsScreen } from './SectionsScreen';

const spec: SectionSpec = { id: 'affidavit', document: 'petition', title: 'Affidavit', source: 'model',
  requiresFacts: false, contextFrom: [] };
const affidavit: SectionDraft = { sectionId: 'affidavit', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2026-02-01T10:00:00.000Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'a1', text: 'I am the petitioner.', factIds: [], basis: null }] }] };

const shownWord = (): string => {
  const box = within(screen.getByRole('region', { name: /Affidavit|शपथ/ })).getByRole('combobox',
    { name: /Basis of verification|सत्यापन का आधार/ });
  return (box as HTMLSelectElement).selectedOptions[0]!.textContent!;
};

describe('the word for a paragraph with no basis', () => {
  it('is the word the download block asks the advocate to look for', () => {
    render(<SectionsScreen catalogue={[spec]} document="petition" onDocument={vi.fn()} sections={{ affidavit }}
      labels={new Map([['a1', '1']])} render={(t) => t} baseParagraphs={() => []} busy={null} error={null}
      onGenerate={vi.fn()} onRevise={vi.fn()} onSelectRevision={vi.fn()} onApprove={vi.fn()}
      onAnalyzeContradictions={vi.fn()} onSetBasis={vi.fn()} />);
    expect(messageIn('en', 'sworn_basis')).toContain(`"${shownWord()}"`);
    expect(messageIn('hi', 'sworn_basis')).toContain('"चुनें…"');
  });
});
