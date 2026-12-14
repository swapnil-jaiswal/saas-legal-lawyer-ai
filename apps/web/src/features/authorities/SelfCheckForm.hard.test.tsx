// S2-4: what the self-check form does when it is pushed: the keyboard, the emptied date, the 80-character line, the
// reader's place after a failed save, two forms open at once, and no request and no stored key. The planner's own
// test (SelfCheckForm.test.tsx) stays as it is; this file adds to it.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import type { UiLang } from '@arzi/core/signaturesNext';
import { renderHindi } from '../../i18n/testing';
import { SelfCheckForm } from './SelfCheckForm';

const w = (key: string): string => s2CiteWords[key]?.en ?? key;
const inLang = (key: string, lang: UiLang): string => s2CiteWords[key]?.[lang] ?? key;
// Assembled from parts, so no citation-shaped text is committed.
const CITE = ['(2032)', '7', 'QWV', '431'].join(' ');
const props = (over = {}) => ({ citation: CITE, place: 'Grounds, paragraph 4', today: '2032-05-06',
  onRecord: vi.fn(), onCancel: vi.fn(), ...over });

const chooseCertifiedCopy = async (user: ReturnType<typeof userEvent.setup>,
  lang: UiLang = 'en'): Promise<void> => {
  await user.click(screen.getByRole('radio', { name: inLang('s2cite.form.where.certified_copy', lang) }));
};

describe('SelfCheckForm under the hard cases', () => {
  it('saves when Enter is pressed in the page or paragraph box', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await chooseCertifiedCopy(user);
    const reference = screen.getByLabelText(w('s2cite.form.reference'));
    await user.type(reference, 'para 4');
    await user.click(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    reference.focus();
    await user.keyboard('{Enter}');
    expect(p.onRecord).toHaveBeenCalledTimes(1);
    expect(p.onRecord).toHaveBeenCalledWith({ where: 'certified_copy', reference: 'para 4',
      checkedOn: '2032-05-06', affirmed: true });
  });

  it('moves to the first wrong field, not to the alert, when a field is at fault', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: w('s2cite.form.where.book') }));

    await chooseCertifiedCopy(user);
    await user.type(screen.getByLabelText(w('s2cite.form.reference')), 'para 4');
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    expect(p.onRecord).not.toHaveBeenCalled();
  });

  it('moves to the date box for a date after today, and says the date is empty when it is cleared', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await chooseCertifiedCopy(user);
    await user.type(screen.getByLabelText(w('s2cite.form.reference')), 'para 4');
    await user.click(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    const date = screen.getByLabelText(w('s2cite.form.date'));

    await user.clear(date);
    expect(date).toHaveValue('');
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(screen.getByRole('alert')).toHaveTextContent(w('s2cite.form.problem.date'));
    expect(document.activeElement).toBe(date);

    await user.type(date, '2032-05-07');
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(screen.getByRole('alert')).toHaveTextContent(w('s2cite.form.problem.future_date'));
    expect(document.activeElement).toBe(date);
    expect(p.onRecord).not.toHaveBeenCalled();
  });

  it('records a reference of exactly 80 characters and refuses 81 instead of cutting it short', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await chooseCertifiedCopy(user);
    await user.click(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    const reference = screen.getByLabelText(w('s2cite.form.reference'));

    await user.click(reference);
    await user.paste('p'.repeat(80));
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(p.onRecord).toHaveBeenCalledTimes(1);
    expect(p.onRecord).toHaveBeenCalledWith({ where: 'certified_copy', reference: 'p'.repeat(80),
      checkedOn: '2032-05-06', affirmed: true });

    await user.clear(reference);
    await user.click(reference);
    await user.paste('p'.repeat(81));
    expect(reference).toHaveValue('p'.repeat(81));
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(screen.getByRole('alert')).toHaveTextContent(w('s2cite.form.problem.reference'));
    expect(p.onRecord).toHaveBeenCalledTimes(1);
  });

  it('keeps a page written as spaces out and says so', async () => {
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await chooseCertifiedCopy(user);
    await user.click(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    await user.type(screen.getByLabelText(w('s2cite.form.reference')), '   ');
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(screen.getByRole('alert')).toHaveTextContent(w('s2cite.form.problem.reference'));
    expect(p.onRecord).not.toHaveBeenCalled();
  });

  it('takes the citation in Latin letters while the screen reads in Hindi', async () => {
    const p = props();
    renderHindi(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    expect(screen.getByText(CITE)).toBeInTheDocument();
    await chooseCertifiedCopy(user, 'hi');
    await user.type(screen.getByLabelText(inLang('s2cite.form.reference', 'hi')), 'para 4');
    await user.click(screen.getByRole('checkbox', { name: inLang('s2cite.form.affirm', 'hi') }));
    await user.click(screen.getByRole('button', { name: inLang('s2cite.form.save', 'hi') }));
    expect(p.onRecord).toHaveBeenCalledWith({ where: 'certified_copy', reference: 'para 4',
      checkedOn: '2032-05-06', affirmed: true });
  });

  it('sends nothing, stores nothing and keeps the text on the screen', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const p = props();
    render(<SelfCheckForm {...p} />);
    const user = userEvent.setup();
    await chooseCertifiedCopy(user);
    await user.type(screen.getByLabelText(w('s2cite.form.reference')), 'para 4');
    await user.click(screen.getByRole('checkbox', { name: w('s2cite.form.affirm') }));
    await user.click(screen.getByRole('button', { name: w('s2cite.form.save') }));
    expect(p.onRecord).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(screen.getByText(CITE)).toBeInTheDocument();
    fetchSpy.mockRestore();
    setItem.mockRestore();
  });

  it('clears the alert once a field is put right, and keeps two open forms apart', async () => {
    const first = props();
    const second = props();
    const one = render(<SelfCheckForm {...first} />);
    const two = render(<SelfCheckForm {...second} />);
    const user = userEvent.setup();
    await user.click(within(one.container).getByRole('button', { name: w('s2cite.form.save') }));
    expect(within(one.container).getAllByRole('alert')).toHaveLength(1);
    await user.click(within(one.container).getByRole('radio', { name: w('s2cite.form.where.website') }));
    expect(within(one.container).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(one.container).getByRole('radio', { name: w('s2cite.form.where.book') })).not.toBeChecked();
    expect(within(two.container).getByRole('radio', { name: w('s2cite.form.where.website') })).not.toBeChecked();
    await user.click(within(two.container).getByRole('button', { name: w('s2cite.form.save') }));
    expect(within(two.container).getAllByRole('alert')).toHaveLength(1);
    expect(within(one.container).queryByRole('alert')).not.toBeInTheDocument();
    expect(first.onRecord).not.toHaveBeenCalled();
    expect(second.onRecord).not.toHaveBeenCalled();
  });
});
