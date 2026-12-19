// Expects export PasteEntry: React component taking PasteEntryProps (apps/web/src/contract.ts) from './PasteEntry'.
// Labels: text boxes "Impugned order" and "Bare facts"; button "Review masked text" and, per suggested name,
// "Add <name> to register"; no second preview button; while stalePreview is true a status text reads "The preview is
// out of date"; while the register has no party a calm info line reads "Add at least one party to the register." with
// an "Add a party" button that calls onAddParty.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType, ReactNode } from 'react';
import { useState } from 'react';
import type { PasteEntryProps } from '../../contract';

const modPath = './PasteEntry';
type Props = PasteEntryProps & { onAddParty?(): void; orderFile?: ReactNode };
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

// Design stage 6, item 1 step 1 and item 4: the step heading, the two choices above the one order box (a radiogroup
// of 44 px radio-style buttons), the order file drawn only under "Choose a file", and the type sizes.
describe('PasteEntry stage 6: the heading, the two choices and the type sizes', () => {
  it('heads the step "The order and the facts"', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'The order and the facts' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Paste the matter' })).not.toBeInTheDocument();
  });

  it('offers two radio-style choices in a radiogroup, "Type or paste" first and checked', () => {
    setup();
    const group = screen.getByRole('radiogroup', { name: 'How to give the order' });
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(2);
    for (const radio of radios) {
      expect(group).toContainElement(radio);
      expect(radio.style.minHeight).toBe('44px');
      expect(radio.style.fontSize).toBe('15px');
      expect(radio.style.fontWeight).toBe('600');
    }
    expect(screen.getByRole('radio', { name: 'Type or paste' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Choose a file' })).not.toBeChecked();
  });

  it('keeps the one order box mounted under both choices and draws the order file only under Choose a file', async () => {
    setup({ orderFile: <p>Order file slot</p> });
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toBeInTheDocument();
    expect(screen.queryByText('Order file slot')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Choose a file' }));
    expect(screen.getByRole('radio', { name: 'Choose a file' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Type or paste' })).not.toBeChecked();
    expect(screen.getByText('Order file slot')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Type or paste' }));
    expect(screen.queryByText('Order file slot')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toBeInTheDocument();
  });

  it('draws nothing under Choose a file when no orderFile is given, and still shows the order box', async () => {
    setup();
    await userEvent.click(screen.getByRole('radio', { name: 'Choose a file' }));
    expect(screen.getByRole('radio', { name: 'Choose a file' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toHaveValue('Order passed against Zorvan Quillfeather.');
  });

  it('keeps the typed order when the choice changes under it', async () => {
    const Harness = () => {
      const [orderText, setOrderText] = useState('Order passed against Zorvan Quillfeather.');
      return (
        <PasteEntry
          orderText={orderText} bareFacts="Mirel Tandakar served notice." suggestedNames={[]} registerHasParty
          changedSinceSnapshot={false} stalePreview={false} busy={false}
          onChange={(p) => { if (p.orderText !== undefined) setOrderText(p.orderText); }}
          onAddName={vi.fn()} onSubmit={vi.fn()} onRefreshPreview={vi.fn()}
        />
      );
    };
    render(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Impugned order' });
    fireEvent.change(box, { target: { value: 'Typed order kept across choices' } });
    await userEvent.click(screen.getByRole('radio', { name: 'Choose a file' }));
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toHaveValue('Typed order kept across choices');
    await userEvent.click(screen.getByRole('radio', { name: 'Type or paste' }));
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toHaveValue('Typed order kept across choices');
  });

  it('explains the disabled review in words and puts the Add a party link beside it', () => {
    setup({ registerHasParty: false });
    const button = review();
    expect(button).toBeDisabled();
    const described = button.getAttribute('aria-describedby');
    expect(described).not.toBeNull();
    const reason = document.getElementById(described!);
    expect(reason).not.toBeNull();
    expect(reason!.textContent).toContain('Add at least one party to the register.');
    expect(reason).toContainElement(screen.getByRole('button', { name: 'Add a party' }));
  });

  it('uses body 17px, labels 15px at weight 600 and helpers 14px, with 44 px fields', () => {
    setup({ stalePreview: true, changedSinceSnapshot: false });
    const heading = screen.getByRole('heading', { name: 'The order and the facts' });
    const card = heading.closest('.card') as HTMLElement;
    const intro = screen.getByText('Paste the impugned order and the bare facts as you have them. The interview follows.');
    expect(intro.style.fontSize).toBe('17px');
    for (const label of ['Impugned order', 'Bare facts']) {
      const labelElement = document.querySelector(`label[for="${screen.getByRole('textbox', { name: label }).id}"]`) as HTMLElement;
      expect(labelElement.style.fontSize, label).toBe('15px');
      expect(labelElement.style.fontWeight, label).toBe('600');
    }
    for (const box of screen.getAllByRole('textbox')) {
      expect(box.style.fontSize).toBe('17px');
      expect(box.style.minHeight).toBe('44px');
    }
    const stale = screen.getByText('The preview is out of date. Refresh it before you send.');
    expect(stale.style.fontSize).toBe('14px');
    expect(card).not.toBeNull();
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
