// The credit above the citation checks: once on top of the rows, whose passages are theirs, and nothing when there is
// no row to credit.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls } from './supportControls';
import type { CitationCheck, ConfirmationState } from '@arzi/core/citations';
import { CitationCheckPanel } from './CitationCheckPanel';

const key = 'p1:au1#ps1:0';
const check: CitationCheck = { occurrence: { key, paragraphId: 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition: 'A transfer without reasons is arbitrary.', identity: 'found', quotation: 'exact', support: 'supported',
  laterTreatment: 'not_checked', differingFields: [], firstDifferenceAt: null, supportReason: null,
  supportOutcome: 'supports', passageStatus: 'available' };

function panel(over: Partial<CitationCheckPanelProps & SupportControls> = {}, states: [string, ConfirmationState][] = [[key, 'missing']]) {
  const props: CitationCheckPanelProps & SupportControls = { checks: [check], status: () => 'found', states: new Map(states),
    passageText: () => 'an order of transfer must record reasons', gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 },
    hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, ...over };
  return render(<CitationCheckPanel {...props} />);
}

describe('CitationCheckPanel: the credit', () => {
  it('stands once on top of the rows, before the first one, and never inside a row', () => {
    const { container } = panel();
    const grounds = Array.from(container.querySelectorAll('.ik-credit-mark__ground'));
    expect(grounds).toHaveLength(1);
    const list = screen.getByRole('list', { name: 'Citation checks' });
    expect((grounds[0] as Element).compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The list still counts one list item per citation: the credit is not a row of its own.
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(list.querySelector('.ik-credit-mark__ground')).toBeNull();
  });

  it('leads its own words to Indian Kanoon, and adds no second link', () => {
    panel();
    const link = screen.getByRole('link', { name: 'Powered by Indian Kanoon' });
    expect(link).toHaveAttribute('href', 'https://indiankanoon.org/');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('shows nothing where there is no check row', () => {
    const { container } = panel({ checks: [] });
    expect(container.querySelector('.ik-credit-mark__ground')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('shows no credit for a citation typed by hand, with no Indian Kanoon data', () => {
    const plain: CitationCheck = { ...check,
      occurrence: { ...check.occurrence, ['key']: 'p1:plain:0', authorityId: '', passageId: '' },
      identity: 'not_checked', quotation: 'not_checked', support: 'not_checked', supportOutcome: 'not_run' };
    const { container } = panel({ checks: [plain], passageText: () => null });
    expect(container.querySelector('.ik-credit-mark__ground')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Powered by Indian Kanoon' })).toBeNull();
  });
});
