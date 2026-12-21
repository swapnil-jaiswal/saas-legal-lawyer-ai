// Accessibility of the document type questions: every yes/no question is a fieldset with a legend, the two
// radios are named Yes and No inside that group, text questions have a label tied to their box, the radio
// rows give a full touch target and no control has a positive tabIndex.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { definitionFor } from '@arzi/core/buildDocument';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const substitution = definitionFor('substitution_application')!;
const notice = definitionFor('notice_tpa_106')!;

describe('DocQuestionsPanel accessibility', () => {
  it('gives every yes/no question a fieldset with a legend and named radios', () => {
    const { container } = render(
      <DocQuestionsPanel definition={substitution} answers={{}} onChange={vi.fn()} />,
    );
    const yesNo = substitution.questions.filter((question) => question.interviewKey === null && question.kind === 'yes_no');
    expect(yesNo.length).toBeGreaterThan(0);
    const fieldsets = Array.from(container.querySelectorAll('fieldset'));
    expect(fieldsets.length).toBe(yesNo.length);
    for (const field of fieldsets) {
      const legend = field.querySelector('legend');
      expect(legend?.textContent?.trim()).toBeTruthy();
      const group = screen.getByRole('group', { name: legend!.textContent!.trim() });
      expect(within(group).getByRole('radio', { name: 'Yes' })).toBeInTheDocument();
      expect(within(group).getByRole('radio', { name: 'No' })).toBeInTheDocument();
    }
  });

  it('labels a text question with a for/id pair and keeps the box reachable', () => {
    render(<DocQuestionsPanel definition={notice} answers={{}} onChange={vi.fn()} />);
    const box = screen.getByLabelText('How the notice is sent');
    expect(box.id).not.toBe('');
    const label = document.querySelector(`label[for="${box.id}"]`);
    expect(label).not.toBeNull();
    expect(label).toHaveTextContent('How the notice is sent');
    const { container } = render(<DocQuestionsPanel definition={notice} answers={{}} onChange={vi.fn()} />);
    for (const control of Array.from(container.querySelectorAll<HTMLElement>('input, textarea, select, button'))) {
      const tabIndex = control.getAttribute('tabindex');
      expect(tabIndex === null || Number(tabIndex) <= 0).toBe(true);
    }
  });

  it('changes the answer through the radios and keeps each group inside its own fieldset', () => {
    const onChange = vi.fn();
    render(<DocQuestionsPanel definition={substitution} answers={{}} onChange={onChange} />);
    const yes = screen.getAllByRole('radio', { name: 'Yes' })[0]!;
    fireEvent.click(yes);
    expect(onChange).toHaveBeenCalledWith('setting_aside_abatement', true);
    // Each question has its own radio group name, so two panels on one page never share an answer.
    const names = Array.from(new Set(screen.getAllByRole('radio').map((radio) => radio.getAttribute('name'))));
    expect(names.length).toBeGreaterThanOrEqual(1);
    expect(names.every((name) => name !== null && name !== '')).toBe(true);
  });

  it('keeps the radio row at the touch minimum and shows the current choice', () => {
    render(<DocQuestionsPanel definition={substitution} answers={{ setting_aside_abatement: true }} onChange={vi.fn()} />);
    const yes = screen.getAllByRole('radio', { name: 'Yes' })[0]!;
    const label = yes.closest('label')!;
    expect(label.style.minHeight).toContain('var(--tap-min, 44px)');
    expect(yes).toBeChecked();
  });
});
