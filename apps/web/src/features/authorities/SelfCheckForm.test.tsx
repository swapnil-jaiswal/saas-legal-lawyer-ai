// S2-4: the self-check form. Words come from s2CiteWords (English) and in Hindi through renderHindi.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SelfCheckForm } from './SelfCheckForm';

const w = (key: string): string => s2CiteWords[key]?.en ?? key;
// Assembled from parts, so no citation-shaped text is committed.
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
const props = (over = {}) => ({ citation: CITE, place: 'Grounds, paragraph 2', today: '2031-03-14', onRecord: vi.fn(),
  onCancel: vi.fn(), ...over });

describe('SelfCheckForm', () => {
  it('names the citation and its place, and has every field with a label', () => {
    render(<SelfCheckForm {...props()} />);
    expect(screen.getByText(CITE, { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Grounds, paragraph 2', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: w('s2cite.form.where.book') })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: w('s2cite.form.where.website') })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: w('s2cite.form.where.certified_copy') })).toBeInTheDocument();
    expect(screen.getByLabelText(w('s2cite.form.reference'))).toBeInTheDocument();
    expect(screen.getByLabelText(w('s2cite.form.date'))).toHaveValue('2031-03-14');
    expect(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') })).not.toBeChecked();
  });

  it('records one validated entry, by keyboard alone', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: w('s2cite.form.where.certified_copy') }));
    await user.type(screen.getByLabelText(w('s2cite.form.reference')), '  para 9  ');
    await user.click(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    screen.getByRole('button', { name: w('s2cite.form.save') }).focus();
    await user.keyboard('{Enter}');
    expect(p.onRecord).toHaveBeenCalledTimes(1);
    expect(p.onRecord).toHaveBeenCalledWith({ where: 'certified_copy', reference: 'para 9', checkedOn: '2031-03-14', affirmed: true });
  });

  it('says plainly what is missing and records nothing', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(p.onRecord).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(w('s2cite.form.problem.where'));
    await user.click(screen.getByRole('radio', { name: w('s2cite.form.where.book') }));
    await user.type(screen.getByLabelText(w('s2cite.form.reference')), 'page 3');
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(screen.getByRole('alert')).toHaveTextContent(w('s2cite.form.problem.not_affirmed'));
    expect(p.onRecord).not.toHaveBeenCalled();
  });

  it('refuses a date after today', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: w('s2cite.form.where.website') }));
    await user.type(screen.getByLabelText(w('s2cite.form.reference')), 'para 1');
    const date = screen.getByLabelText(w('s2cite.form.date'));
    await user.clear(date);
    await user.type(date, '2031-03-15');
    await user.click(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(screen.getByRole('alert')).toHaveTextContent(w('s2cite.form.problem.future_date'));
    expect(p.onRecord).not.toHaveBeenCalled();
  });

  it('has no button that confirms more than one citation', () => {
    render(<SelfCheckForm {...props()} />);
    const names = screen.getAllByRole('button').map((b) => b.textContent ?? '');
    expect(names.some((n) => /all/i.test(n))).toBe(false);
  });

  it('cancel calls onCancel only', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    await userEvent.setup().click(screen.getByRole('button', { name: w('s2cite.form.cancel') }));
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    expect(p.onRecord).not.toHaveBeenCalled();
  });

  it('reads wholly in Hindi apart from the citation and the place', () => {
    const { container } = renderHindi(<SelfCheckForm {...props()} />);
    expect(englishLeft(container, [CITE, 'Grounds, paragraph 2', /\d{4}-\d{2}-\d{2}/])).toEqual([]);
  });
});

describe('SelfCheckForm, another citation chosen while it is open', () => {
  it('keeps the typed words when the paper is numbered again', async () => {
    const p = props();
    const view = render(<SelfCheckForm {...p} />);
    await userEvent.type(screen.getByLabelText(w('s2cite.form.reference')), 'page 41');
    view.rerender(<SelfCheckForm {...p} place="Grounds, paragraph 3" />);
    expect(screen.getByLabelText(w('s2cite.form.reference'))).toHaveValue('page 41');
  });
  it('carries nothing over: no tick, no place and no page from the citation before', async () => {
    const p = props();
    const view = render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: w('s2cite.form.where.book') }));
    await user.type(screen.getByLabelText(w('s2cite.form.reference')), 'page 41');
    await user.click(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    // The workspace keeps the form mounted and hands it the other citation.
    view.rerender(<SelfCheckForm {...p} citation={['(2032)', '1', 'ZQX', '7'].join(' ')} />);
    expect(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') })).not.toBeChecked();
    expect(screen.getByLabelText(w('s2cite.form.reference'))).toHaveValue('');
    expect(screen.getByRole('radio', { name: w('s2cite.form.where.book') })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(p.onRecord).not.toHaveBeenCalled();
  });
});
