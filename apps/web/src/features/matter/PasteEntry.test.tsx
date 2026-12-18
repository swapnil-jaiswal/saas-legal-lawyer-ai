// Expects export PasteEntry: React component taking PasteEntryProps (apps/web/src/contract.ts) from './PasteEntry'.
// Labels: text boxes "Impugned order" and "Bare facts"; button "Review masked text" and, per suggested name,
// "Add <name> to register"; no second preview button; while stalePreview is true a status text reads "The preview is
// out of date"; while the register has no party a calm info line reads "Add at least one party to the register." with
// an "Add a party" button that calls onAddParty.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { PasteEntryProps } from '../../contract';

const modPath = './PasteEntry';
type Props = PasteEntryProps & { onAddParty?(): void };
const { PasteEntry } = (await import(/* @vite-ignore */ modPath)) as { PasteEntry: ComponentType<Props> };

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    orderText: 'Order passed against Zorvan Quillfeather.', bareFacts: 'Mirel Tandakar served notice.',
    suggestedNames: [], registerHasParty: true, changedSinceSnapshot: false, stalePreview: false,
    onChange: vi.fn(), onAddName: vi.fn(), onSubmit: vi.fn(), onRefreshPreview: vi.fn(), busy: false, ...over,
  };
  render(<PasteEntry {...props} />);
  return props;
}
const review = () => screen.getByRole('button', { name: 'Review masked text' });

describe('PasteEntry', () => {
  it('shows both texts as given', () => {
    setup();
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toHaveValue('Order passed against Zorvan Quillfeather.');
    expect(screen.getByRole('textbox', { name: 'Bare facts' })).toHaveValue('Mirel Tandakar served notice.');
  });

  it('opens the masked preview when the register has a party and nothing is pending', async () => {
    const p = setup();
    expect(review()).toBeEnabled();
    await userEvent.click(review());
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('blocks the review while the register has no party and offers Add a party in a calm info line', async () => {
    const onAddParty = vi.fn();
    const p = setup({ registerHasParty: false, onAddParty });
    expect(review()).toBeDisabled();
    const line = screen.getByText(/add at least one party to the register/i).closest('.callout');
    expect(line).not.toBeNull();
    expect(line!.className).toContain('callout--info');
    expect(line!.className).not.toContain('callout--danger');
    const addParty = screen.getByRole('button', { name: 'Add a party' });
    expect(addParty.className).toContain('btn-quiet');
    await userEvent.click(addParty);
    expect(onAddParty).toHaveBeenCalledTimes(1);
    await userEvent.click(review());
    expect(p.onSubmit).not.toHaveBeenCalled();
  });

  it('blocks the review while busy', () => {
    setup({ busy: true });
    expect(review()).toBeDisabled();
  });

  it('blocks the review on a stale preview and has no separate Refresh preview button', async () => {
    const p = setup({ stalePreview: true, changedSinceSnapshot: true });
    expect(review()).toBeDisabled();
    expect(screen.getByText(/the preview is out of date/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refresh preview' })).not.toBeInTheDocument();
    await userEvent.click(review());
    expect(p.onSubmit).not.toHaveBeenCalled();
  });

  it('does not claim a stale preview when it is current', () => {
    setup();
    expect(screen.queryByText(/the preview is out of date/i)).not.toBeInTheDocument();
  });

  it('reports an edited order through onChange only', () => {
    const p = setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'Impugned order' }), { target: { value: 'New order text' } });
    expect(p.onChange).toHaveBeenCalledWith({ orderText: 'New order text' });
    expect(p.onSubmit).not.toHaveBeenCalled();
  });

  it('reports edited bare facts through onChange', () => {
    const p = setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'Bare facts' }), { target: { value: 'Other facts' } });
    expect(p.onChange).toHaveBeenCalledWith({ bareFacts: 'Other facts' });
  });

  it('adds a suggested name to the register', async () => {
    const p = setup({ suggestedNames: ['Mirel Tandakar'] });
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    expect(p.onAddName).toHaveBeenCalledWith('Mirel Tandakar');
  });

  // One clear next step: reviewing the masked text. Nothing else is marked primary.
  it('marks Review masked text as the one next step and has no second preview button', () => {
    setup();
    expect((review() as HTMLElement).className).toContain('btn-primary');
    expect(screen.queryByRole('button', { name: 'Refresh preview' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button').filter((b) => b.className.includes('btn-primary'))).toHaveLength(1);
  });

  it('still marks the review while it cannot be pressed, so the way forward does not move', () => {
    setup({ registerHasParty: false });
    expect((review() as HTMLElement).className).toContain('btn-primary');
  });
});

describe('PasteEntry: a register counts as having a party only when a party has a name', () => {
  it('does not count blank or whitespace-only party rows', async () => {
    const { hasNamedParty } = await import(/* @vite-ignore */ modPath) as { hasNamedParty(p: readonly { name: string }[]): boolean };
    expect(hasNamedParty([])).toBe(false);
    expect(hasNamedParty([{ name: '' }])).toBe(false);
    expect(hasNamedParty([{ name: '   ' }, { name: '\t' }])).toBe(false);
    expect(hasNamedParty([{ name: '' }, { name: 'Zorvan Quillfeather' }])).toBe(true);
  });
});
