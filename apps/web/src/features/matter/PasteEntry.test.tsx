// Expects export PasteEntry: React component taking PasteEntryProps (apps/web/src/contract.ts) from './PasteEntry'.
// Labels: text boxes "Impugned order" and "Bare facts"; button "Check what will be sent" and, per suggested name,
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
type Props = PasteEntryProps & { onAddParty?(): void; orderFile?: ReactNode; readingButton?: ReactNode;
  underOrder?: ReactNode };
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
const review = () => screen.getByRole('button', { name: 'Check what will be sent' });

// The phone rules (item 11) ask matchMedia the phone query (max-width: 639.98px); a test stands in for a phone or
// a laptop by answering that query true or false, the way a real screen does.
const PHONE_QUERY = '(max-width: 639.98px)';
const mediaWith = (matches: (query: string) => boolean): typeof window.matchMedia =>
  ((query: string): MediaQueryList => ({
    matches: matches(query), media: query, onchange: null,
    addListener: () => undefined, removeListener: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }) as unknown as MediaQueryList) as typeof window.matchMedia;
const withMedia = async (media: typeof window.matchMedia, run: () => void | Promise<void>): Promise<void> => {
  const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: media });
  try {
    await run();
  } finally {
    if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
    else Object.defineProperty(window, 'matchMedia', own);
  }
};
const asPhone = (run: () => void | Promise<void>): Promise<void> => withMedia(mediaWith((q) => q === PHONE_QUERY), run);
const asLaptop = (run: () => void | Promise<void>): Promise<void> =>
  withMedia(mediaWith((q) => q.startsWith('(min-width')), run);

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

  // The order step comes before Parties in the rail: a first-time lawyer who has typed the facts is not held on this
  // step until a later step is filled. The info line still offers Add a party.
  it('lets the order step be checked before a party is added on the Parties step', async () => {
    const p = setup({ registerHasParty: false });
    expect(review()).toBeEnabled();
    await userEvent.click(review());
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('shows the Add a party line while the register has no party and still checks what will be sent', async () => {
    const onAddParty = vi.fn();
    const p = setup({ registerHasParty: false, onAddParty });
    expect(review()).toBeEnabled();
    const line = screen.getByText(/add at least one party to the register/i).closest('.callout');
    expect(line).not.toBeNull();
    expect(line!.className).toContain('callout--info');
    expect(line!.className).not.toContain('callout--danger');
    const addParty = screen.getByRole('button', { name: 'Add a party' });
    expect(addParty.className).toContain('btn-quiet');
    await userEvent.click(addParty);
    expect(onAddParty).toHaveBeenCalledTimes(1);
    await userEvent.click(review());
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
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

  it('adds a suggested name to the register in the role pressed beside it', async () => {
    const p = setup({ suggestedNames: ['Mirel Tandakar'] });
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    expect(p.onAddName).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Petitioner' }));
    expect(p.onAddName).toHaveBeenCalledWith('Mirel Tandakar');
  });

  // One clear next step: reviewing the masked text. Nothing else is marked primary.
  it('marks Check what will be sent as the one next step and has no second preview button', () => {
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

// Design stage 6, item 1 step 1 and item 4, with the final polish: the step heading, the order box first with
// "Upload the order" inside it, the order file drawn only while that is open, and the type sizes.
describe('PasteEntry stage 6: the heading, the two choices and the type sizes', () => {
  it('heads the step "The order and the facts"', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'The order and the facts' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Paste the matter' })).not.toBeInTheDocument();
  });

  it('puts "Upload the order" inside the order box as a 44 px toggle, closed at first, and no radio choices', () => {
    setup({ orderFile: <p>Order file slot</p> });
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    const upload = screen.getByRole('button', { name: 'Upload the order' });
    expect(upload.style.minHeight).toBe('44px');
    expect(upload).toHaveAttribute('aria-expanded', 'false');
    // The order box comes first: the toggle sits with its label, before the bare facts box.
    const order = screen.getByRole('textbox', { name: 'Impugned order' });
    const facts = screen.getByRole('textbox', { name: 'Bare facts' });
    expect(upload.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('on a phone keeps the one order box mounted and opens the order file on Upload the order, where it stays', async () => {
    await asPhone(async () => {
      setup({ orderFile: <p>Order file slot</p> });
      expect(screen.getByRole('textbox', { name: 'Impugned order' })).toBeInTheDocument();
      expect(screen.queryByText('Order file slot')).not.toBeInTheDocument();
      const upload = screen.getByRole('button', { name: 'Upload the order' });
      await userEvent.click(upload);
      expect(upload).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('Order file slot')).toBeInTheDocument();
      expect(document.getElementById(upload.getAttribute('aria-controls')!)).toContainElement(screen.getByText('Order file slot'));
      expect(screen.getByRole('textbox', { name: 'Impugned order' })).toBeInTheDocument();
      // Phone rules (item 11): a second press opens the file chooser again, so the panel and its notice stay.
      await userEvent.click(upload);
      expect(upload).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('Order file slot')).toBeInTheDocument();
    });
  });

  it("on a phone Upload the order asks the panel's own file input for the file chooser directly, not a second paste box", async () => {
    await asPhone(async () => {
      const onFileClick = vi.fn();
      setup({ orderFile: <input type="file" aria-label="Order file" onClick={onFileClick} /> });
      const upload = screen.getByRole('button', { name: 'Upload the order' });
      await userEvent.click(upload);
      expect(onFileClick).toHaveBeenCalledTimes(1);
      // Pressing it again asks the chooser again, and the order box is the one box still mounted.
      await userEvent.click(upload);
      expect(onFileClick).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('textbox', { name: 'Impugned order' })).toBeInTheDocument();
    });
  });

  it('on a laptop Upload the order toggles the order file panel open and closed, without asking for the chooser', async () => {
    await asLaptop(async () => {
      const onFileClick = vi.fn();
      setup({ orderFile: <input type="file" aria-label="Order file" onClick={onFileClick} /> });
      expect(screen.queryByLabelText('Order file')).not.toBeInTheDocument();
      const upload = screen.getByRole('button', { name: 'Upload the order' });
      await userEvent.click(upload);
      expect(upload).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByLabelText('Order file')).toBeInTheDocument();
      expect(document.getElementById(upload.getAttribute('aria-controls')!)).toContainElement(screen.getByLabelText('Order file'));
      expect(screen.getByRole('textbox', { name: 'Impugned order' })).toBeInTheDocument();
      expect(onFileClick).not.toHaveBeenCalled();
      await userEvent.click(upload);
      expect(upload).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByLabelText('Order file')).not.toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Impugned order' })).toBeInTheDocument();
    });
  });

  it('on a phone the order box is three lines and grows to its text; on a laptop it keeps its eight rows', async () => {
    // jsdom has no layout, so the content height is given: the order box must grow to it on a phone.
    const scrollHeight = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'scrollHeight');
    let contentHeight = 130;
    Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get: () => contentHeight });
    try {
      await asPhone(() => {
        const Harness = () => {
          const [orderText, setOrderText] = useState('Order passed against Zorvan Quillfeather.');
          return (
            <PasteEntry
              orderText={orderText} bareFacts="Mirel Tandakar served notice." suggestedNames={[]} registerHasParty
              changedSinceSnapshot={false} stalePreview={false} busy={false}
              onChange={(change) => { if (change.orderText !== undefined) setOrderText(change.orderText); }}
              onAddName={vi.fn()} onSubmit={vi.fn()} onRefreshPreview={vi.fn()}
            />
          );
        };
        render(<Harness />);
        const box = screen.getByRole('textbox', { name: 'Impugned order' }) as HTMLTextAreaElement;
        expect(box).toHaveAttribute('rows', '3');
        expect(box.style.height).toBe('132px');
        // More words make the box grow: the effect runs again on the new text and takes the new content height.
        contentHeight = 240;
        fireEvent.change(box, { target: { value: 'A longer order' } });
        expect(box.style.height).toBe('242px');
      });
    } finally {
      if (scrollHeight === undefined) Reflect.deleteProperty(HTMLTextAreaElement.prototype, 'scrollHeight');
      else Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', scrollHeight);
    }
    // A laptop (640 px and wider) keeps the eight rows and no scripted height.
    await asLaptop(() => {
      setup();
      const wideBox = screen.getAllByRole('textbox', { name: 'Impugned order' }).at(-1) as HTMLTextAreaElement;
      expect(wideBox).toHaveAttribute('rows', '8');
      expect(wideBox.style.height).toBe('');
    });
  });

  it('offers no Upload the order when no orderFile is given, and still shows the order box', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Upload the order' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toHaveValue('Order passed against Zorvan Quillfeather.');
  });

  it('says "Nothing is sent until you confirm." just above the filled "Check what will be sent"', () => {
    setup();
    const button = screen.getByRole('button', { name: 'Check what will be sent' });
    expect(button).toHaveClass('btn-primary');
    const note = screen.getByText('Nothing is sent until you confirm.');
    expect(note.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.parentElement).toBe(button.parentElement);
    // The note is always wired to the button, so a reader who lands on it hears nothing is sent yet.
    expect(button.getAttribute('aria-describedby')?.split(' ')).toContain(note.id);
  });

  // Final design check, item 8: the Brief's second button ("Summarise a document") is stacked under "Check what will be
  // sent" in one column, with an 8px gap between stacked buttons and 12px between the note and the button.
  it('stacks the send button and a button handed in beside it in one column, 8px apart', () => {
    setup({ readingButton: <button type="button">Summarise a document</button> });
    const check = screen.getByRole('button', { name: 'Check what will be sent' });
    const read = screen.getByRole('button', { name: 'Summarise a document' });
    expect(read.parentElement).toBe(check.parentElement);
    const column = check.parentElement as HTMLElement;
    expect(column.style.flexDirection).toBe('column');
    expect(column.style.gap).toBe('8px');
    expect(check.compareDocumentPosition(read) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const note = screen.getByText('Nothing is sent until you confirm.');
    expect(note.parentElement).toBe(column);
    // 4px under the note plus the column's 8px gap: 12px between the note and the next block.
    expect(note.style.marginBottom).toBe('4px');
  });

  // Review 24, Sol 3 and DeepSeek m1: a slot handed in under the order field stands between the order box and the
  // bare facts, before every button of the card.
  it('puts a slot handed in under the order field between the order box and the bare facts, before the buttons', () => {
    setup({ underOrder: <section aria-label="Hindi switch slot">Hindi switch</section>,
      readingButton: <button type="button">Summarise a document</button> });
    const order = screen.getByRole('textbox', { name: 'Impugned order' });
    const facts = screen.getByRole('textbox', { name: 'Bare facts' });
    const slot = screen.getByRole('region', { name: 'Hindi switch slot' });
    const check = screen.getByRole('button', { name: 'Check what will be sent' });
    const read = screen.getByRole('button', { name: 'Summarise a document' });
    const before = (first: HTMLElement, second: HTMLElement): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(before(order, slot)).toBe(true);
    expect(before(slot, facts)).toBe(true);
    expect(before(slot, check)).toBe(true);
    expect(before(slot, read)).toBe(true);
    // The slot is the very next block after the order field, and the bare facts the very next one after it.
    const orderField = order.closest('div') as HTMLElement;
    expect(orderField.nextElementSibling).toContainElement(slot);
    expect(orderField.nextElementSibling?.nextElementSibling).toContainElement(facts);
  });

  it('keeps the typed order when the upload opens and closes under it', async () => {
    const Harness = () => {
      const [orderText, setOrderText] = useState('Order passed against Zorvan Quillfeather.');
      return (
        <PasteEntry
          orderText={orderText} bareFacts="Mirel Tandakar served notice." suggestedNames={[]} registerHasParty
          changedSinceSnapshot={false} stalePreview={false} busy={false}
          onChange={(p) => { if (p.orderText !== undefined) setOrderText(p.orderText); }}
          onAddName={vi.fn()} onSubmit={vi.fn()} onRefreshPreview={vi.fn()} orderFile={<p>Order file slot</p>}
        />
      );
    };
    render(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Impugned order' });
    fireEvent.change(box, { target: { value: 'Typed order kept across choices' } });
    await userEvent.click(screen.getByRole('button', { name: 'Upload the order' }));
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toHaveValue('Typed order kept across choices');
    await userEvent.click(screen.getByRole('button', { name: 'Upload the order' }));
    expect(screen.getByRole('textbox', { name: 'Impugned order' })).toHaveValue('Typed order kept across choices');
  });

  it('names the missing party with the Add a party link beside the ready review', () => {
    setup({ registerHasParty: false });
    const button = review();
    expect(button).toBeEnabled();
    const described = button.getAttribute('aria-describedby');
    expect(described).not.toBeNull();
    const ids = described!.split(' ');
    // The quiet note above the button is read with it too, always.
    expect(ids).toContain(screen.getByText('Nothing is sent until you confirm.').id);
    const reason = document.getElementById(ids.find((id) => id !== screen.getByText('Nothing is sent until you confirm.').id)!);
    expect(reason).not.toBeNull();
    expect(reason!.textContent).toContain('Add at least one party to the register.');
    expect(reason).toContainElement(screen.getByRole('button', { name: 'Add a party' }));
  });

  it('uses body 17px, labels 15px at weight 600 and helpers 14px, with 44 px fields', () => {
    setup({ stalePreview: true, changedSinceSnapshot: false });
    const heading = screen.getByRole('heading', { name: 'The order and the facts' });
    const card = heading.closest('.card') as HTMLElement;
    const intro = screen.getByText('Paste the impugned order and the bare facts as you have them. The interview follows.');
    expect(intro.style.fontSize).toBe('1.0625rem');
    for (const label of ['Impugned order', 'Bare facts']) {
      const labelElement = document.querySelector(`label[for="${screen.getByRole('textbox', { name: label }).id}"]`) as HTMLElement;
      expect(labelElement.style.fontSize, label).toBe('0.9375rem');
      expect(labelElement.style.fontWeight, label).toBe('600');
    }
    for (const box of screen.getAllByRole('textbox')) {
      expect(box.style.fontSize).toBe('1.0625rem');
      expect(box.style.minHeight).toBe('44px');
    }
    const stale = screen.getByText('The preview is out of date. Refresh it before you send.');
    expect(stale.style.fontSize).toBe('0.875rem');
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
