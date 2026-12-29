// Each "Draft this section" and "Check the facts" button carries its own section in its accessible name, while the
// words on screen stay as they are; the name begins with the visible words in English and in Hindi.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { SectionsScreenProps } from '../../contract';
import type { SectionSpec } from '@arzi/core/matter';
import { renderHindi } from '../../i18n/testing';
import { SectionsScreen } from './SectionsScreen';

type ScreenProps = SectionsScreenProps & { hasConfirmedFact?: boolean; onOpenEntry?(): void };
const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [
  spec('synopsis', 'Synopsis'), spec('facts', 'Facts'), spec('grounds', 'Grounds'),
  spec('prayer', 'Prayer'), spec('affidavit', 'Affidavit'), spec('verification', 'Verification'),
];
// The sections of a petition that require a confirmed fact (sectionRequiresFacts).
const NEEDS_FACT = ['Synopsis', 'Facts', 'Grounds', 'Prayer', 'Affidavit'];

function props(over: Partial<ScreenProps> = {}): ScreenProps {
  return { catalogue, document: 'petition', onDocument: vi.fn(), sections: {}, labels: new Map(),
    render: (text) => text, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(),
    hasConfirmedFact: false, onOpenEntry: vi.fn(), ...over };
}

describe('SectionCard: every repeated section button has its own name', () => {
  it('names each "Draft this section" and "Check the facts" button with its own section in English', () => {
    render(<SectionsScreen {...props()} />);
    expect(screen.getAllByRole('button', { name: /^Draft this section / })).toHaveLength(catalogue.length);
    for (const { title } of catalogue) {
      const button = screen.getByRole('button', { name: `Draft this section ${title}` });
      expect(button).toHaveTextContent(/^Draft this section$/);
    }
    expect(screen.getAllByRole('button', { name: /^Check the facts / })).toHaveLength(NEEDS_FACT.length);
    for (const title of NEEDS_FACT) {
      const button = screen.getByRole('button', { name: `Check the facts ${title}` });
      expect(button).toHaveTextContent(/^Check the facts$/);
    }
  });

  it('names each "Draft this section" and "Check the facts" button with its own section in Hindi', () => {
    renderHindi(<SectionsScreen {...props()} />);
    const titles: readonly [string, string][] = [
      ['Synopsis', 'संक्षेप'], ['Facts', 'तथ्य'], ['Grounds', 'आधार'],
      ['Prayer', 'प्रार्थना'], ['Affidavit', 'शपथपत्र'], ['Verification', 'सत्यापन'],
    ];
    expect(screen.getAllByRole('button', { name: /^यह खंड तैयार करें / })).toHaveLength(catalogue.length);
    for (const [, hindi] of titles) {
      const button = screen.getByRole('button', { name: `यह खंड तैयार करें ${hindi}` });
      expect(button).toHaveTextContent(/^यह खंड तैयार करें$/);
    }
    expect(screen.getAllByRole('button', { name: /^तथ्यों की जाँच करें / })).toHaveLength(NEEDS_FACT.length);
    for (const [english, hindi] of titles.slice(0, NEEDS_FACT.length)) {
      expect(NEEDS_FACT).toContain(english);
      const button = screen.getByRole('button', { name: `तथ्यों की जाँच करें ${hindi}` });
      expect(button).toHaveTextContent(/^तथ्यों की जाँच करें$/);
    }
  });
});
