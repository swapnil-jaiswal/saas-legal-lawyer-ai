// Accessibility of the manual citation confirmation form: every control has a label, hints and errors stay
// tied to their field with aria-describedby, errors set aria-invalid and move the focus to the field, and no
// control has a positive tabIndex.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { authoritiesWords } from '@arzi/core/i18n-areas/authorities';
import { ManualConfirmForm } from './ManualConfirmForm';

const w = (key: string): string => authoritiesWords[key]?.en ?? key;
const props = (over = {}) => ({ citation: 'Zq v. State', onConfirm: vi.fn(), onCancel: vi.fn(), ...over });

const idsOf = (element: Element): string[] =>
  (element.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '');

const fill = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(w(label)), { target: { value } });
};

describe('ManualConfirmForm accessibility', () => {
  it('labels every control and ties the passage and source hints to their fields', () => {
    render(<ManualConfirmForm {...props()} />);
    expect(screen.getByLabelText(w('authorities.manual.citation'))).toBeInTheDocument();
    const passage = screen.getByLabelText(w('authorities.manual.passage'));
    const paragraph = screen.getByLabelText(w('authorities.manual.paragraph'));
    const source = screen.getByLabelText(w('authorities.manual.source'));
    const affirm = screen.getByRole('checkbox', { name: w('authorities.manual.affirm') });
    expect(paragraph).toBeInTheDocument();
    expect(affirm).toBeInTheDocument();

    const passageHint = document.getElementById(`${passage.id.replace(/-passage$/, '')}-passage-hint`);
    expect(passageHint).not.toBeNull();
    expect(idsOf(passage)).toContain(passageHint!.id);
    expect(passageHint!.textContent).toContain(w('authorities.manual.passage_hint'));

    const sourceHint = document.getElementById(`${source.id.replace(/-source$/, '')}-source-hint`);
    expect(sourceHint).not.toBeNull();
    expect(idsOf(source)).toContain(sourceHint!.id);
    expect(sourceHint!.textContent).toBe(w('authorities.manual.source_hint'));
  });

  it('sets aria-invalid, names the error and focuses the field when the passage is empty', () => {
    render(<ManualConfirmForm {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: w('authorities.manual.save') }));
    const passage = screen.getByLabelText(w('authorities.manual.passage'));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(w('authorities.manual.problem.passage'));
    expect(alert).toHaveAttribute('tabindex', '-1');
    expect(passage).toHaveAttribute('aria-invalid', 'true');
    expect(idsOf(passage)).toContain(alert.id);
    expect(passage).toHaveFocus();
  });

  it('keeps the hint beside the error on the source link and focuses that field', () => {
    render(<ManualConfirmForm {...props()} />);
    fill('authorities.manual.passage', 'The invented passage states the point.');
    fill('authorities.manual.paragraph', '12');
    fill('authorities.manual.source', 'http://example.com/invented');
    fireEvent.click(screen.getByRole('checkbox', { name: w('authorities.manual.affirm') }));
    fireEvent.click(screen.getByRole('button', { name: w('authorities.manual.save') }));

    const source = screen.getByLabelText(w('authorities.manual.source'));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(w('authorities.manual.problem.source_url'));
    expect(source).toHaveAttribute('aria-invalid', 'true');
    const described = idsOf(source).map((id) => document.getElementById(id));
    expect(described.some((element) => element?.textContent === w('authorities.manual.source_hint'))).toBe(true);
    expect(described.some((element) => element === alert)).toBe(true);
    expect(source).toHaveFocus();
  });

  it('marks the tick box invalid and focuses it when the affirmation is missing', () => {
    render(<ManualConfirmForm {...props()} />);
    fill('authorities.manual.passage', 'The invented passage states the point.');
    fill('authorities.manual.paragraph', '12');
    fill('authorities.manual.source', 'https://example.com/invented');
    fireEvent.click(screen.getByRole('button', { name: w('authorities.manual.save') }));

    const affirm = screen.getByRole('checkbox', { name: w('authorities.manual.affirm') });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(w('authorities.manual.problem.not_affirmed'));
    expect(affirm).toHaveAttribute('aria-invalid', 'true');
    expect(idsOf(affirm)).toContain(alert.id);
    expect(affirm).toHaveFocus();
  });

  it('keeps a natural tab order with no positive tabIndex', () => {
    const { container } = render(<ManualConfirmForm {...props()} />);
    const controls = Array.from(container.querySelectorAll<HTMLElement>('input, textarea, button, select'));
    for (const control of controls) {
      const tabIndex = control.getAttribute('tabindex');
      expect(tabIndex === null || Number(tabIndex) <= 0).toBe(true);
    }
    const order = [
      screen.getByLabelText(w('authorities.manual.citation')),
      screen.getByLabelText(w('authorities.manual.passage')),
      screen.getByLabelText(w('authorities.manual.paragraph')),
      screen.getByLabelText(w('authorities.manual.source')),
      screen.getByRole('checkbox', { name: w('authorities.manual.affirm') }),
      screen.getByRole('button', { name: w('authorities.manual.save') }),
      screen.getByRole('button', { name: w('authorities.manual.cancel') }),
    ];
    for (let i = 0; i < order.length - 1; i += 1) {
      expect(order[i]!.compareDocumentPosition(order[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('puts the form inside a labelled region while it is open', () => {
    render(<ManualConfirmForm {...props()} />);
    const heading = screen.getByRole('heading', { name: w('authorities.manual.heading') });
    expect(heading.id).not.toBe('');
    expect(within(screen.getByRole('form', { name: w('authorities.manual.heading') })).getByLabelText(
      w('authorities.manual.citation'))).toBeInTheDocument();
  });
});
