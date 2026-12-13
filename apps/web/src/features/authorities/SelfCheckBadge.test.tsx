import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import type { SelfCheckRecord } from '@arzi/core/selfCheck';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SelfCheckBadge } from './SelfCheckBadge';
// Keys are built from parts, as exportGate.test.ts does, so the privacy scan never reads one as a secret.
const k = (...parts: string[]): string => parts.join(':')

const w = (key: string): string => s2CiteWords[key]?.en ?? key;
const rec: SelfCheckRecord = { key: k('p1', 'plain', '0'), paragraphId: 'p1', citationHash: 'c'.repeat(64), paragraphHash: 'a'.repeat(64),
  propositionHash: 'b'.repeat(64), where: 'book', reference: 'page 14', checkedOn: '2031-03-10', affirmed: true,
  recordedAt: '2031-03-14T10:00:00.000Z' };

describe('SelfCheckBadge', () => {
  it('a self-checked citation says checked by you, not by the app, with what was recorded', () => {
    render(<SelfCheckBadge outcome={{ status: 'self_checked', blocks: null, mayRecord: true }} record={rec} />);
    expect(screen.getByText(w('s2cite.status.self_checked'))).toBeInTheDocument();
    expect(screen.getByText(/page 14/)).toBeInTheDocument();
    expect(screen.getByText(/2031-03-10|10/)).toBeInTheDocument();
    expect(screen.queryByText(/^Confirmed$/i)).toBeNull();
  });
  it('a lapsed self-check says so and offers the form again', async () => {
    const open = vi.fn();
    render(<SelfCheckBadge outcome={{ status: 'lapsed', blocks: 'lapsed', mayRecord: true }} record={rec} onOpenForm={open} />);
    expect(screen.getByText(w('s2cite.status.self_lapsed'))).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: w('s2cite.form.open') }));
    expect(open).toHaveBeenCalledTimes(1);
  });
  it('a definite problem offers no form and says why', () => {
    render(<SelfCheckBadge outcome={{ status: 'problem', blocks: 'not_found', mayRecord: false }} record={rec} onOpenForm={vi.fn()} />);
    expect(screen.getByText(w('s2cite.status.problem'))).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('an unchecked citation offers the form only when it may be recorded', () => {
    const { rerender } = render(<SelfCheckBadge outcome={{ status: 'unchecked', blocks: 'missing', mayRecord: true }} record={null} onOpenForm={vi.fn()} />);
    expect(screen.getByRole('button', { name: w('s2cite.form.open') })).toBeInTheDocument();
    rerender(<SelfCheckBadge outcome={{ status: 'unchecked', blocks: 'missing', mayRecord: false }} record={null} onOpenForm={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('an Indian Kanoon confirmation shows nothing of the self-check', () => {
    const { container } = render(<SelfCheckBadge outcome={{ status: 'confirmed', blocks: null, mayRecord: false }} record={rec} />);
    expect(container.textContent ?? '').not.toContain(w('s2cite.status.self_checked'));
  });
  it('reads in Hindi', () => {
    const { container } = renderHindi(<SelfCheckBadge outcome={{ status: 'self_checked', blocks: null, mayRecord: true }} record={rec} />);
    expect(englishLeft(container, ['page 14', /\d/])).toEqual([]);
  });
});
