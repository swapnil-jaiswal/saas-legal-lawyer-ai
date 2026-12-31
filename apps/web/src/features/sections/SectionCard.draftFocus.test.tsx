// While a section draft runs, the "Drafting now." line is announced to a screen reader as a status message,
// never as anonymous text. Invented data only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { SectionsScreenProps } from '../../contract';
import type { SectionSpec } from '@arzi/core/matter';
import { SectionsScreen } from './SectionsScreen';

const spec: SectionSpec = { id: 'grounds', document: 'petition', title: 'Grounds', source: 'model',
  requiresFacts: false, contextFrom: [] };

const baseProps = (over: Partial<SectionsScreenProps> = {}): SectionsScreenProps => ({
  catalogue: [spec], document: 'petition', onDocument: vi.fn(), sections: {}, labels: new Map(),
  render: (text) => text, baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(),
  onRevise: vi.fn(), onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(),
  onSetBasis: vi.fn(), ...over,
});
const card = () => within(screen.getByRole('region', { name: 'Grounds' }));

describe('the drafting line while a section draft runs', () => {
  it('is a polite status message that names the waiting state', () => {
    render(<SectionsScreen {...baseProps({ busy: 'grounds' })} />);

    const line = card().getByRole('status');
    expect(line).toHaveTextContent(/^Drafting now\./);
    expect(line).toHaveAttribute('aria-live', 'polite');
  });

  it('keeps the status container mounted while idle and fills it when the wait begins', () => {
    const { rerender } = render(<SectionsScreen {...baseProps({ busy: null })} />);
    const line = card().getByRole('status');
    expect(line).toHaveTextContent('');

    rerender(<SectionsScreen {...baseProps({ busy: 'grounds' })} />);

    expect(card().getByRole('status')).toBe(line);
    expect(line).toHaveTextContent(/^Drafting now\./);
  });
});
