// Wiring of the appeal suggestions (review r21): a late appeal suggests the condonation of delay, and an appeal with
// no impugned order or decree in its annexure list suggests adding it. Nothing shows for any other answer or type.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { DocSuggestions } from './DocSuggestions';
import { renderHindi } from '../../i18n/testing';

type Parts = Pick<MatterBodyV1, 'interview' | 'questions' | 'annexures' | 'impugnedOrder'>;
const matter = (over: Partial<Parts> = {}): Parts => ({
  interview: [], questions: [], annexures: [], impugnedOrder: null, ...over,
});
const late = (answer: string): Partial<Parts> => ({
  interview: [{ key: 'appeal_late', answer, notApplicable: false, answeredAt: '2099-01-01T10:00:00.000Z' }],
});

describe('DocSuggestions', () => {
  it('suggests the condonation of delay and the impugned decree for a late first appeal', () => {
    render(<DocSuggestions docTypeId="first_appeal" matter={matter(late('Yes, 40 days late'))} />);
    expect(screen.getByText('Follow-up document: Condonation of delay')).toBeInTheDocument();
    expect(screen.getByText('Suggested annexure: Impugned decree')).toBeInTheDocument();
  });

  it('says nothing when the appeal is in time and its impugned order is already listed', () => {
    render(<DocSuggestions docTypeId="fafo" matter={matter({
      ...late('No'), annexures: [{ id: 'a-1', label: 'Annexure A-1', description: 'Impugned order',
        date: null, attached: true, scanned: false }],
    })} />);
    expect(screen.queryByText('Suggested for this draft')).not.toBeInTheDocument();
  });

  it('says nothing for a document that is not an appeal', () => {
    render(<DocSuggestions docTypeId="petition" matter={matter(late('Yes'))} />);
    expect(screen.queryByText('Suggested for this draft')).not.toBeInTheDocument();
  });

  it('offers no button when onStartPaper is not given (decision: the output stays as before)', () => {
    render(<DocSuggestions docTypeId="first_appeal" matter={matter(late('Yes, 40 days late'))} />);
    expect(screen.getByText('Follow-up document: Condonation of delay')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('hands the suggested paper type back from its button, named in the real words', () => {
      const onStartPaper = vi.fn();
      render(<DocSuggestions docTypeId="first_appeal" matter={matter(late('Yes, 40 days late'))}
        onStartPaper={onStartPaper} />);
      const button = screen.getByRole('button', { name: 'Start Condonation of delay from this case' });
      expect(button.textContent).not.toContain('new_paper.');
      fireEvent.click(button);
      expect(onStartPaper).toHaveBeenCalledTimes(1);
      expect(onStartPaper).toHaveBeenCalledWith('condonation_application');
    });

  it('reads the Hindi sentence in the Hindi interface', () => {
    const onStartPaper = vi.fn();
    renderHindi(<DocSuggestions docTypeId="first_appeal" matter={matter(late('Yes, 40 days late'))}
      onStartPaper={onStartPaper} />);
    const button = screen.getByRole('button', { name: 'इस मुकदमे से विलंब की क्षमा (Condonation of delay) का मसौदा शुरू करें' });
    expect(button).toBeInTheDocument();
  });

  it('names the suggested annexure in the Hindi word list word, not the English description', () => {
    renderHindi(<DocSuggestions docTypeId="first_appeal" matter={matter(late('Yes, 40 days late'))} />);
    expect(screen.getByText('सुझाया गया संलग्नक: आक्षेपित डिक्री')).toBeInTheDocument();
    expect(screen.queryByText(/Impugned decree/)).not.toBeInTheDocument();
  });

  it('puts no button on an annexure suggestion', () => {
    const onStartPaper = vi.fn();
    render(<DocSuggestions docTypeId="first_appeal" matter={matter(late('Yes, 40 days late'))}
      onStartPaper={onStartPaper} />);
    const annexure = screen.getByText('Suggested annexure: Impugned decree');
    expect(annexure.closest('li')?.querySelector('button')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('is reachable by keyboard and has a clear accessible name', async () => {
    const user = userEvent.setup();
    const onStartPaper = vi.fn();
    render(<DocSuggestions docTypeId="first_appeal" matter={matter(late('Yes, 40 days late'))}
      onStartPaper={onStartPaper} />);
    await user.tab();
    const button = screen.getByRole('button', { name: 'Start Condonation of delay from this case' });
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onStartPaper).toHaveBeenCalledWith('condonation_application');
  });
});
