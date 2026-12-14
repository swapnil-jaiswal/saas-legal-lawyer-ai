// GX3 part B: a quotation that the app cannot tie to one source is a doubt the advocate must confirm. It reads
// in English and Hindi, never claims the source text was unavailable, and leaves Confirm usable.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CitationCheck, ConfirmationState } from '@arzi/core/citations';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls } from './supportControls';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { CitationCheckPanel } from './CitationCheckPanel';

const key = 'p1:au1#ps1:0';
const proposition = 'A transfer without reasons is arbitrary.';
const passage = 'an order of transfer must record reasons';
const DOUBT_EN = 'The app cannot check a quotation in this paragraph for certain. Compare it with the judgment and confirm this citation yourself.';
const DOUBT_HI = 'ऐप इस अनुच्छेद के किसी उद्धरण की पक्की जाँच नहीं कर सकता। उसे निर्णय से मिलाएँ और इस हवाले की पुष्टि स्वयं करें।';

const check: CitationCheck = { occurrence: { key, paragraphId: 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition, identity: 'found', quotation: 'not_checked', support: 'supported', laterTreatment: 'not_checked',
  differingFields: [], firstDifferenceAt: null, supportReason: null, supportOutcome: 'supports', passageStatus: 'available' };

const props = (over: Partial<CitationCheckPanelProps & SupportControls> = {}, states: [string, ConfirmationState][] = [[key, 'missing']]) => ({
  checks: [{ ...check, quotationDoubt: true } as CitationCheck], status: () => 'found' as const, states: new Map(states),
  passageText: () => passage, gate: { allowed: false, blocking: [{ key, reason: 'missing' as const }], unlisted: 0 },
  hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, ...over,
});
const item = () => within(within(screen.getByRole('list', { name: 'Citation checks' })).getAllByRole('listitem')[0]!);

describe('CitationCheckPanel: a quotation the app cannot attribute', () => {
  it('says in English that the app cannot tell which source it comes from, and keeps Confirm', async () => {
    const p = props();
    render(<CitationCheckPanel {...p} />);
    expect(item().getByText(DOUBT_EN)).toBeInTheDocument();
    expect(item().queryByText(/source text unavailable/i)).toBeNull();
    const confirm = item().getByRole('button', { name: 'Confirm' });
    expect(confirm).not.toBeDisabled();
    await userEvent.click(confirm);
    expect(p.onConfirm).toHaveBeenCalledWith(key);
  });

  it('says the same in Hindi with no English left', () => {
    renderHindi(<CitationCheckPanel {...props()} />);
    const row = within(within(screen.getByRole('list', { name: 'हवालों की जाँचें' })).getAllByRole('listitem')[0]!);
    expect(row.getByText(DOUBT_HI)).toBeInTheDocument();
    expect(englishLeft(document.body, [proposition, passage])).toEqual([]);
  });
});
