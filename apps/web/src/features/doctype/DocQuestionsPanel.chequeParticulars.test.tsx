// The free-text cheque particulars give way to cheque number, bank and branch; an old draft keeps and shows its
// stored particulars answer. Invented words only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const notice = definitionFor('notice_ni_138')!;

describe('the section 138 cheque particulars', () => {
  it('asks for the cheque number, bank and branch, and not the old particulars box on a new draft', () => {
    render(<DocQuestionsPanel definition={notice} answers={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText('The cheque number')).toBeInTheDocument();
    expect(screen.getByLabelText('The bank the cheque is drawn on')).toBeInTheDocument();
    expect(screen.getByLabelText('The branch of the bank')).toBeInTheDocument();
    expect(screen.queryByLabelText('The particulars of the cheque')).toBeNull();
  });

  it('shows an old draft its stored particulars answer, keeps it and reports an edit', () => {
    const onChange = vi.fn();
    const { unmount } = render(<DocQuestionsPanel definition={notice}
      answers={{ cheque_particulars: 'Invented old particulars' }} onChange={onChange} />);
    const box = screen.getByLabelText('The particulars of the cheque');
    expect(box).toHaveValue('Invented old particulars');
    fireEvent.change(box, { target: { value: 'Invented edited particulars' } });
    expect(onChange).toHaveBeenCalledWith('cheque_particulars', 'Invented edited particulars');
    unmount();
  });

  it('hides an old draft whose stored particulars answer is an empty string', () => {
    render(<DocQuestionsPanel definition={notice} answers={{ cheque_particulars: '' }} onChange={vi.fn()} />);
    expect(screen.queryByLabelText('The particulars of the cheque')).toBeNull();
  });
});
