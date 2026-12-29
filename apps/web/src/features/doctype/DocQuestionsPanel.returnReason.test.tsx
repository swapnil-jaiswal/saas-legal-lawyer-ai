// The return reason is an optional empty question with Funds insufficient only as an example in the guidance.
// Invented words only.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { translate } from '@arzi/core/i18n';
import { UiLangProvider } from '../../i18n/language';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const notice = definitionFor('notice_ni_138')!;

describe('the section 138 return reason', () => {
  it('shows an empty optional box with Funds insufficient only as an example', () => {
    const onChange = vi.fn();
    render(<DocQuestionsPanel definition={notice} answers={{}} onChange={onChange} />);
    const box = screen.getByLabelText('Why the cheque was returned');
    expect(box).toHaveValue('');
    expect(screen.getByText('The reason the bank gave, for example Funds insufficient.')).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'Invented reason' } });
    expect(onChange).toHaveBeenCalledWith('return_reason', 'Invented reason');
  });

  it('names the question and guidance in Hindi', () => {
    render(<UiLangProvider value="hi"><DocQuestionsPanel definition={notice} answers={{}} onChange={vi.fn()} /></UiLangProvider>);
    expect(screen.getByLabelText(translate('hi', 'doctype.question.return_reason'))).toBeInTheDocument();
    const guidance = translate('hi', 'doctype.guidance.notice_ni_138.return_reason');
    expect(guidance).toMatch(/[\u0900-\u097F]/);
    expect(screen.getByText(guidance)).toBeInTheDocument();
  });
});
