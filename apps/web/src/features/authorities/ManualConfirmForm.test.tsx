// Q5 manual citation: the form pastes a passage (max 4000 characters), its paragraph number, an https source
// link and the affirmation tick. The passage stays in the browser and is never sent to the relay.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { authoritiesWords } from '@arzi/core/i18n-areas/authorities';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { ManualConfirmForm } from './ManualConfirmForm';

const w = (key: string): string => authoritiesWords[key]?.en ?? key;
const passage = 'The court held that the impugned order is without jurisdiction.';
const props = (over = {}) => ({ citation: 'Zq v. State', onConfirm: vi.fn(), onCancel: vi.fn(), ...over });

describe('ManualConfirmForm', () => {
  it('shows the fields, the 4000 character limit and the exact affirmation', () => {
    render(<ManualConfirmForm {...props()} />);
    const box = screen.getByLabelText(w('authorities.manual.passage'));
    expect(box).toHaveAttribute('maxlength', '4000');
    expect(screen.getByLabelText(w('authorities.manual.paragraph'))).toBeInTheDocument();
    expect(screen.getByLabelText(w('authorities.manual.source'))).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: w('authorities.manual.affirm') })).not.toBeChecked();
    expect(screen.getByText(/not sent to the server/i)).toBeInTheDocument();
  });

  it('marks the citation field as required', () => {
    render(<ManualConfirmForm {...props({ citation: '' })} />);
    const citation = screen.getByLabelText(w('authorities.manual.citation'));
    expect(citation).toBeRequired();
    expect(citation).toHaveAttribute('aria-required', 'true');
  });

  it('submits one validated entry and the citation', async () => {
    const p = props();
    render(<ManualConfirmForm {...p} />);
    const user = userEvent.setup();
    fireEvent.change(screen.getByLabelText(w('authorities.manual.passage')), { target: { value: ` ${passage} ` } });
    await user.type(screen.getByLabelText(w('authorities.manual.paragraph')), ' 12 ');
    await user.type(screen.getByLabelText(w('authorities.manual.source')), 'https://example.com/judgment/1');
    await user.click(screen.getByRole('checkbox', { name: w('authorities.manual.affirm') }));
    await user.click(screen.getByRole('button', { name: w('authorities.manual.save') }));
    expect(p.onConfirm).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).toHaveBeenCalledWith('Zq v. State', {
      passage, paragraphNumber: '12', sourceUrl: 'https://example.com/judgment/1', affirmed: true,
    });
  });

  it('refuses a passage past 4000 characters and records nothing', async () => {
    const p = props();
    render(<ManualConfirmForm {...p} />);
    const user = userEvent.setup();
    fireEvent.change(screen.getByLabelText(w('authorities.manual.passage')), { target: { value: 'x'.repeat(4001) } });
    await user.type(screen.getByLabelText(w('authorities.manual.paragraph')), '12');
    await user.type(screen.getByLabelText(w('authorities.manual.source')), 'https://example.com/judgment/1');
    await user.click(screen.getByRole('checkbox', { name: w('authorities.manual.affirm') }));
    await user.click(screen.getByRole('button', { name: w('authorities.manual.save') }));
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(w('authorities.manual.problem.passage_too_long'));
  });

  it('refuses a link that is not https', async () => {
    const p = props();
    render(<ManualConfirmForm {...p} />);
    const user = userEvent.setup();
    fireEvent.change(screen.getByLabelText(w('authorities.manual.passage')), { target: { value: passage } });
    await user.type(screen.getByLabelText(w('authorities.manual.paragraph')), '12');
    await user.type(screen.getByLabelText(w('authorities.manual.source')), 'http://example.com/judgment/1');
    await user.click(screen.getByRole('checkbox', { name: w('authorities.manual.affirm') }));
    await user.click(screen.getByRole('button', { name: w('authorities.manual.save') }));
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(w('authorities.manual.problem.source_url'));
  });

  it('reads wholly in Hindi apart from the citation', () => {
    const { container } = renderHindi(<ManualConfirmForm {...props()} />);
    expect(englishLeft(container, ['Zq v. State'])).toEqual([]);
  });
});
