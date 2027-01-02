import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Interview } from './Interview';

const ANSWER = [{ key: 'earlier_proceedings' as const, answer: 'No', notApplicable: false,
  answeredAt: '2026-01-05T09:00:00.000Z' as never }];

const setup = (over: { earlierQuestion?: boolean } = {}) => {
  const onEarlierPrint = vi.fn();
  const onEarlierQuestionNo = vi.fn();
  render(<Interview answers={ANSWER} mode="full_form" onModeChange={vi.fn()} onAnswer={vi.fn()}
    stay={{ sought: false, interimRelief: '' }} onStayChange={vi.fn()}
    earlierQuestion={over.earlierQuestion ?? true} onEarlierPrint={onEarlierPrint} onEarlierQuestionNo={onEarlierQuestionNo} />);
  return { onEarlierPrint, onEarlierQuestionNo };
};

describe('Interview: earlier-petition print question', () => {
  it('shows the line with Yes first and No under the answer, and its buttons report', () => {
    const { onEarlierPrint, onEarlierQuestionNo } = setup();
    expect(screen.getByText('Print that no earlier petition was filed?')).toBeTruthy();
    const yes = screen.getByRole('button', { name: 'Yes, print it' });
    const no = screen.getByRole('button', { name: 'No' });
    expect(yes.className).toContain('btn-primary');
    fireEvent.click(yes);
    expect(onEarlierPrint).toHaveBeenCalledTimes(1);
    fireEvent.click(no);
    expect(onEarlierQuestionNo).toHaveBeenCalledTimes(1);
  });

  it('shows no line when the question is closed', () => {
    setup({ earlierQuestion: false });
    expect(screen.queryByText('Print that no earlier petition was filed?')).toBeNull();
  });
});
