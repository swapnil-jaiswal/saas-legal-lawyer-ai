// The amount demanded starts as the cheque amount and stays editable; a typed demand is never overwritten.
// Invented figures only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { definitionFor } from '@arzi/core/buildDocument';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const notice = definitionFor('notice_ni_138')!;
const DEMAND = 'The amount demanded in the notice';

const Harness = ({ initial }: { initial: Record<string, string | boolean> }) => {
  const [answers, setAnswers] = useState(initial);
  return <DocQuestionsPanel definition={notice} answers={answers}
    onChange={(key, value) => setAnswers((old) => {
      const next = { ...old };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    })} />;
};

describe('the section 138 demanded amount', () => {
  it('shows the cheque amount when no demand is typed', () => {
    render(<DocQuestionsPanel definition={notice} answers={{ cheque_amount: '1,25,000' }} onChange={vi.fn()} />);
    expect(screen.getByLabelText(DEMAND)).toHaveValue('1,25,000');
  });

  it('follows the cheque amount until a demand is typed, then keeps the typed demand', () => {
    render(<Harness initial={{ cheque_amount: '1,25,000' }} />);
    expect(screen.getByLabelText(DEMAND)).toHaveValue('1,25,000');
    fireEvent.change(screen.getByLabelText('The amount of the cheque'), { target: { value: '1,30,000' } });
    expect(screen.getByLabelText(DEMAND)).toHaveValue('1,30,000');
    fireEvent.change(screen.getByLabelText(DEMAND), { target: { value: '1,40,000' } });
    expect(screen.getByLabelText(DEMAND)).toHaveValue('1,40,000');
    fireEvent.change(screen.getByLabelText('The amount of the cheque'), { target: { value: '1,50,000' } });
    expect(screen.getByLabelText(DEMAND)).toHaveValue('1,40,000');
  });

  it('never overwrites a stored typed demand and reports an edit to the demand box', () => {
    const onChange = vi.fn();
    render(<DocQuestionsPanel definition={notice}
      answers={{ cheque_amount: '1,25,000', demand_amount: '1,30,000' }} onChange={onChange} />);
    const box = screen.getByLabelText(DEMAND);
    expect(box).toHaveValue('1,30,000');
    fireEvent.change(box, { target: { value: '1,35,000' } });
    expect(onChange).toHaveBeenCalledWith('demand_amount', '1,35,000');
  });
});
