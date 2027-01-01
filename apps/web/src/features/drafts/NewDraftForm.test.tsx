// Labels chosen for this test (not in the table): text box "Case title", radio buttons "A4" and
// "Legal", submit button "Create and open draft"; the validation error has role alert.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NewDraftForm } from './NewDraftForm';
import { Fold } from '../../ui/Fold';

// Item 12 of the phone review: "More choices" starts closed, so a test that reads or picks a paper or a draft
// language opens it first, the way an advocate does.
const openMore = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
};

describe('NewDraftForm', () => {
  it('requires a title', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('passes the chosen paper size', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented petition');
    await openMore();
    await userEvent.click(screen.getByRole('radio', { name: 'A4' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    // The paper the advocate picks travels as their own paper as well: it is what wins over a set's paper.
    expect(onCreate).toHaveBeenCalledWith({ title: 'Invented petition', paperSize: 'A4', draftLanguage: 'en', ownPaper: 'A4' });
  });

  // Decision: the Lucknow Bench default is legal paper; A4 stays selectable for a single new draft.
  it('checks legal by default', async () => {
    render(<NewDraftForm onCreate={vi.fn()} />);
    await openMore();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'A4' })).not.toBeChecked();
  });

  it('still lets the advocate choose A4 for a new document', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented A4 petition');
    await openMore();
    await userEvent.click(screen.getByRole('radio', { name: 'A4' }));
    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented A4 petition', paperSize: 'A4', draftLanguage: 'en', ownPaper: 'A4',
    });
  });

  // Item 12 of the phone review: "More choices" starts closed with a one-line summary of what the draft will be.
  it('starts with More choices closed and names the paper and language in its summary', async () => {
    render(<NewDraftForm onCreate={vi.fn()} />);
    const more = screen.getByRole('button', { name: 'More choices' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Legal (F.S.) · English')).toBeInTheDocument();
    // Closed, the body is hidden; opened, the picks are there and the summary follows them.
    expect(screen.queryByRole('radio', { name: 'Legal (F.S.)' })).toBeNull();
    await openMore();
    expect(more).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('radio', { name: 'Legal (F.S.)' }));
    await userEvent.click(screen.getByRole('radio', { name: 'हिन्दी' }));
    expect(screen.getByText('Legal (F.S.) · हिन्दी')).toBeInTheDocument();
  });

  // Version 1.5: the view switch that follows the form sits against Create and open draft, so the form keeps room below it.
  it('leaves twenty pixels below the form', () => {
    render(<NewDraftForm onCreate={vi.fn()} />);
    const form = screen.getByRole('button', { name: 'Create and open draft' }).closest('form');
    expect(form).not.toBeNull();
    expect(Number.parseFloat((form as HTMLElement).style.marginBottom || '0')).toBeGreaterThanOrEqual(20);
  });

  // Version 1.5: a label a reader has to read is never smaller than fourteen pixels.
  it('reads its labels at fourteen pixels', () => {
    render(<NewDraftForm onCreate={vi.fn()} />);
    expect((screen.getByText('Case title', { selector: 'label' }) as HTMLElement).style.fontSize).toBe('0.875rem');
    expect((screen.getByText('Paper size', { selector: 'legend' }) as HTMLElement).style.fontSize).toBe('0.875rem');
  });

  // Decision 13: the form sits inside a Fold that already draws a card, so it must not draw a second one.
  it('draws no card of its own inside a fold', () => {
    const { container } = render(
      <Fold title="New draft" defaultOpen>
        <NewDraftForm onCreate={vi.fn()} />
      </Fold>,
    );
    const form = container.querySelector('form');
    expect(form).not.toBeNull();
    expect(form).not.toHaveClass('card');
    // The only card inside the form is its own More choices fold; the form draws none of its own.
    const cards = Array.from(container.querySelectorAll('.card'));
    expect(cards).toHaveLength(2);
    expect(cards.filter((card) => card.contains(form))).toHaveLength(1);
    expect(form?.querySelectorAll('.card')).toHaveLength(1);
    expect((form as HTMLElement).style.padding).toBe('0px');
  });
});
