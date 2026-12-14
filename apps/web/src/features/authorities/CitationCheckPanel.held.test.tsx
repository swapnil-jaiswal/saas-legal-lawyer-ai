// Finding 1.3: a support-check proposition that still shows part of a name or a number waits for the tick of that
// exact text; changing the text takes the tick away. Check all skips a held one and says which.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls } from './supportControls';
import type { CitationCheck } from '@arzi/core/citations';

type Props = CitationCheckPanelProps & SupportControls;
const modPath = './CitationCheckPanel';
const { CitationCheckPanel } = (await import(/* @vite-ignore */ modPath)) as { CitationCheckPanel: ComponentType<Props> };

const key = 'p1:au1#ps1:0';
const PHONE = ['98765', '43210'].join(' ');
const AADHAAR = ['2345', '6789', '0123'].join(' ');
const proposition = `Qoshelle was called on ${PHONE} and his Aadhaar ${AADHAAR} was taken.`;
const check: CitationCheck = { occurrence: { key, paragraphId: 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition, identity: 'found', quotation: 'exact', support: 'not_checked', laterTreatment: 'not_checked',
  differingFields: [], firstDifferenceAt: null, supportReason: null, supportOutcome: 'not_run', passageStatus: 'available' };

const setup = (over: Partial<Props> = {}) => {
  const props: Props = { checks: [check], status: () => 'found', states: new Map([[key, 'missing']]),
    passageText: () => 'an order of transfer must record reasons',
    gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 },
    hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, ...over };
  const rendered = render(<CitationCheckPanel {...props} />);
  return { props, rerender: rendered.rerender };
};
const item = () => within(within(screen.getByRole('list', { name: 'Citation checks' })).getAllByRole('listitem')[0]!);

describe('CitationCheckPanel: a held support check waits for the tick of that exact text', () => {
  it('shows the warning and names what is visible, and sends only after the tick', async () => {
    const { props } = setup({ onCheckSupport: vi.fn(), supportHold: () => ({ names: ['Qoshelle'], numbers: ['phone'] }) });
    expect(item().getByText(/Part of a party's name is still visible in the claim: Qoshelle/)).toBeInTheDocument();
    expect(item().getByText(/Phone number/)).toBeInTheDocument();
    const button = item().getByRole('button', { name: 'Check support' });
    expect(button).toBeDisabled();
    await userEvent.click(item().getByRole('checkbox', { name: 'I have checked this' }));
    expect(button).not.toBeDisabled();
    await userEvent.click(button);
    expect(props.onCheckSupport).toHaveBeenCalledWith(key, proposition);
  });

  it('takes the tick away when the proposition changes', async () => {
    const { props, rerender } = setup({ onCheckSupport: vi.fn(), supportHold: () => ({ names: ['Qoshelle'], numbers: [] }) });
    await userEvent.click(item().getByRole('checkbox', { name: 'I have checked this' }));
    expect(item().getByRole('button', { name: 'Check support' })).not.toBeDisabled();
    const changed = { ...props, checks: [{ ...check, proposition: `Qoshelle was called on ${PHONE}.` }] };
    rerender(<CitationCheckPanel {...changed} />);
    expect(item().getByRole('button', { name: 'Check support' })).toBeDisabled();
    expect(item().getByRole('checkbox', { name: 'I have checked this' })).not.toBeChecked();
  });

  it('Check all says which citation it skipped because it is held', () => {
    setup({ onCheckAll: vi.fn(), supportHold: () => ({ names: ['Qoshelle'], numbers: [] }),
      supportSkipped: [key] });
    expect(screen.getByRole('status')).toHaveTextContent(/Qoshelle was called/);
  });
});
