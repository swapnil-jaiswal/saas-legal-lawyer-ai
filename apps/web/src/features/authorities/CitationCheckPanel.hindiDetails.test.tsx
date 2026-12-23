import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { renderHindi } from '../../i18n/testing';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls } from './supportControls';
import type { CitationCheck } from '@arzi/core/citations';
import { CitationCheckPanel } from './CitationCheckPanel';

const key = 'p1:au1#ps1:0';
const check: CitationCheck = {
  occurrence: { key, paragraphId: 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition: 'A transfer without reasons is arbitrary.', identity: 'details_differ', quotation: 'exact',
  support: 'supported', laterTreatment: 'not_checked', differingFields: ['title', 'date'],
  firstDifferenceAt: null, supportReason: null, supportOutcome: 'supports', passageStatus: 'available',
};
const props: CitationCheckPanelProps & SupportControls = {
  checks: [check], status: () => 'found_details_differ', states: new Map([[key, 'missing']]),
  passageText: () => 'an order of transfer must record reasons',
  gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 },
  hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false,
};

describe('CitationCheckPanel details line', () => {
  it('shows the Hindi joining word between two differing field names', () => {
    renderHindi(<CitationCheckPanel {...props} />);
    const item = within(within(screen.getByRole('list', { name: 'हवालों की जाँचें' })).getAllByRole('listitem')[0]!);
    expect(item.getByText('ये ब्यौरा अलग हैं: शीर्षक और तारीख।')).toBeInTheDocument();
  });

  it('shows the English joining word between two differing field names', () => {
    render(<CitationCheckPanel {...props} />);
    const item = within(within(screen.getByRole('list', { name: 'Citation checks' })).getAllByRole('listitem')[0]!);
    expect(item.getByText('These details differ: Title and Date.')).toBeInTheDocument();
  });

  it('keeps the joining word in both languages in the catalogue', () => {
    expect(translate('en', 'citations.list_and')).toBe(' and ');
    expect(translate('hi', 'citations.list_and')).toBe(' और ');
  });
});
