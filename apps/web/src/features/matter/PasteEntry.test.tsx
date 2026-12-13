// Expects export PasteEntry: React component taking PasteEntryProps (apps/web/src/contract.ts) from './PasteEntry'.
// Labels: text boxes "Impugned order" and "Bare facts"; buttons "Send", "Refresh preview" and, per suggested name,
// "Add <name> to register"; while stalePreview is true a status text reads "The preview is out of date"; while the
// register has no party a hint reads "Add at least one party to the register".
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { PasteEntryProps } from '../../contract';

const modPath = './PasteEntry';
const { PasteEntry } = (await import(/* @vite-ignore */ modPath)) as { PasteEntry: ComponentType<PasteEntryProps> };

function setup(over: Partial<PasteEntryProps> = {}) {
  const props: PasteEntryProps = {
    orderText: 'Order passed against Zorvan Quillfeather.', bareFacts: 'Mirel Tandakar served notice.',
    suggestedNames: [], registerHasParty: true, changedSinceSnapshot: false, stalePreview: false,
    onChange: vi.fn(), onAddName: vi.fn(), onSubmit: vi.fn(), onRefreshPreview: vi.fn(), busy: false, ...over,
  };
  render(<PasteEntry {...props} />);
  return props;
}
const send = () => screen.getByRole('button', { name: 'Send' });

describe('PasteEntry', () => {
  it('shows both texts as given', () => {
    setup();
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toHaveValue('Order passed against Zorvan Quillfeather.');
    expect(screen.getByRole('textbox', { name: 'Bare facts' })).toHaveValue('Mirel Tandakar served notice.');
  });

  it('sends when the register has a party and nothing is pending', async () => {
    const p = setup();
    expect(send()).toBeEnabled();
    await userEvent.click(send());
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('blocks Send while the register has no party', async () => {
    const p = setup({ registerHasParty: false });
    expect(send()).toBeDisabled();
    expect(screen.getByText(/add at least one party to the register/i)).toBeInTheDocument();
    await userEvent.click(send());
    expect(p.onSubmit).not.toHaveBeenCalled();
  });

  it('blocks Send while busy', () => {
    setup({ busy: true });
    expect(send()).toBeDisabled();
  });

  it('blocks Send on a stale preview and offers a refresh instead', async () => {
    const p = setup({ stalePreview: true, changedSinceSnapshot: true });
    expect(send()).toBeDisabled();
    expect(screen.getByText(/the preview is out of date/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh preview' }));
    expect(p.onRefreshPreview).toHaveBeenCalledTimes(1);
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

  // Version 1.5: one clear next step. Sending is it; refreshing the preview stays plain.
  it('marks Send as the one next step and leaves Refresh preview plain', () => {
    setup();
    expect((send() as HTMLElement).className).toContain('btn-primary');
    expect((screen.getByRole('button', { name: 'Refresh preview' }) as HTMLElement).className).not.toContain('btn-primary');
    expect(screen.getAllByRole('button').filter((b) => b.className.includes('btn-primary'))).toHaveLength(1);
  });

  it('still marks Send while it cannot be pressed, so the way forward does not move', () => {
    setup({ registerHasParty: false });
    expect((send() as HTMLElement).className).toContain('btn-primary');
  });
});
