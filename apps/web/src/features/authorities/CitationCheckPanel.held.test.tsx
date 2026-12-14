// Finding 1.3: a support-check proposition that still shows part of a name or a number waits for the tick of that
// exact text; changing the text takes the tick away. Check all skips a held one and says which.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls } from './supportControls';
import type { CitationCheck } from '@arzi/core/citations';
import type { HeldText } from './heldText';
import { heldTicket } from '../../app/useAuthorities';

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
    expect(props.onCheckSupport).toHaveBeenCalledWith(key,
      heldTicket({ names: ['Qoshelle'], numbers: ['phone'] }, [proposition, 'an order of transfer must record reasons']));
  });

  it('binds the tick to the passage as well and takes it away when the passage changes', async () => {
    const claim = 'The order was void.';
    const passage = `Qoshelle was called on ${PHONE} and his Aadhaar ${AADHAAR} was taken.`;
    const { props, rerender } = setup({
      onCheckSupport: vi.fn(),
      supportHold: () => ({ names: ['Qoshelle'], numbers: ['phone', 'aadhaar_like'] }),
      checks: [{ ...check, proposition: claim }],
      passageText: () => passage,
    });
    expect(item().getByText(/Part of a party's name is still visible in the claim: Qoshelle/)).toBeInTheDocument();
    await userEvent.click(item().getByRole('checkbox', { name: 'I have checked this' }));
    await userEvent.click(item().getByRole('button', { name: 'Check support' }));
    expect(props.onCheckSupport).toHaveBeenCalledWith(key,
      heldTicket({ names: ['Qoshelle'], numbers: ['phone', 'aadhaar_like'] }, [claim, passage]));
    const changed = `${passage} Costs follow.`;
    rerender(<CitationCheckPanel {...props} checks={[{ ...check, proposition: claim }]} passageText={() => changed} />);
    expect(item().getByRole('button', { name: 'Check support' })).toBeDisabled();
    expect(item().getByRole('checkbox', { name: 'I have checked this' })).not.toBeChecked();
  });

  it('Recheck forwards the tick confirmation once the tick is set', async () => {
    const held: HeldText = { names: ['Qoshelle'], numbers: ['phone'] };
    const { props: p } = setup({
      onRecheck: vi.fn(),
      supportHold: () => ({ names: ['Qoshelle'], numbers: ['phone'] }),
      checks: [{ ...check, identity: 'lookup_failed', passageStatus: 'lookup_failed', support: 'not_checked',
        supportOutcome: 'lookup_failed' }],
      status: () => 'lookup_failed',
    });
    const recheck = item().getByRole('button', { name: 'Recheck' });
    expect(recheck).toBeDisabled();
    await userEvent.click(item().getByRole('checkbox', { name: 'I have checked this' }));
    expect(recheck).not.toBeDisabled();
    await userEvent.click(recheck);
    expect(p.onRecheck).toHaveBeenCalledWith(key, heldTicket(held, [proposition, 'an order of transfer must record reasons']));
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

  it('does not bring a saved support tick back when the old text returns', async () => {
    const { props, rerender } = setup({ onCheckSupport: vi.fn(), supportHold: () => ({ names: ['Qoshelle'], numbers: [] }) });
    await userEvent.click(item().getByRole('checkbox', { name: 'I have checked this' }));
    expect(item().getByRole('button', { name: 'Check support' })).not.toBeDisabled();
    rerender(<CitationCheckPanel {...props} checks={[{ ...check, proposition: `Qoshelle was called on ${PHONE}.` }]} />);
    expect(item().getByRole('button', { name: 'Check support' })).toBeDisabled();
    rerender(<CitationCheckPanel {...props} checks={[check]} />);
    expect(item().getByRole('button', { name: 'Check support' })).toBeDisabled();
    expect(item().getByRole('checkbox', { name: 'I have checked this' })).not.toBeChecked();
  });

  it('does not bring a saved support tick back when its row goes away and returns', async () => {
    const { props, rerender } = setup({ onCheckSupport: vi.fn(), supportHold: () => ({ names: ['Qoshelle'], numbers: [] }) });
    await userEvent.click(item().getByRole('checkbox', { name: 'I have checked this' }));
    expect(item().getByRole('button', { name: 'Check support' })).not.toBeDisabled();
    rerender(<CitationCheckPanel {...props} checks={[]} />);
    rerender(<CitationCheckPanel {...props} checks={[check]} />);
    expect(item().getByRole('button', { name: 'Check support' })).toBeDisabled();
    expect(item().getByRole('checkbox', { name: 'I have checked this' })).not.toBeChecked();
  });

  it('Check all says which citation it skipped because it is held', () => {
    setup({ onCheckAll: vi.fn(), supportHold: () => ({ names: ['Qoshelle'], numbers: [] }),
      supportSkipped: [key] });
    expect(screen.getByRole('status')).toHaveTextContent(/Qoshelle was called/);
  });
});
