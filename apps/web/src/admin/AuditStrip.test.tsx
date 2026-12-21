import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuditStrip } from './AuditStrip';
import type { AuditRow } from '@arzi/core/apiAdmin';

const row = (id: string, extra: Partial<AuditRow> = {}): AuditRow => ({
  id, atMs: Date.UTC(2026, 11, 19, 10, 0), by: ('owner' + '@' + 'example.com'), action: 'give-bonus', outcome: 'applied',
  email: 'advocate@example.com', service: null, kind: 'drafts', amount: 5, paused: null, ...extra,
});

const rows = [row('2026-12:3'), row('2026-12:2', { action: 'pause', service: 'ik', kind: null, amount: null,
  paused: true, email: null })];

describe('AuditStrip', () => {
  it('shows the rows newest first, each with time in IST, who and what', () => {
    render(<AuditStrip rows={rows} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('19 Dec 2026, 3:30 pm');
    expect(items[0]).toHaveTextContent(('owner' + '@' + 'example.com'));
    expect(items[0]).toHaveTextContent('gave 5 drafts to advocate@example.com');
    expect(items[1]).toHaveTextContent('paused ik');
  });

  it('shows a quiet line when there is nothing yet', () => {
    render(<AuditStrip rows={[]} />);
    expect(screen.getByText('No actions yet.')).toBeInTheDocument();
  });

  it('offers Show all only when there is a handler', async () => {
    const onShowAll = vi.fn();
    const { rerender } = render(<AuditStrip rows={rows} />);
    expect(screen.queryByRole('button', { name: /show all/i })).not.toBeInTheDocument();
    rerender(<AuditStrip rows={rows} onShowAll={onShowAll} />);
    await userEvent.click(screen.getByRole('button', { name: /show all/i }));
    expect(onShowAll).toHaveBeenCalledOnce();
  });

  it('says every extra in its own unit', () => {
    render(<AuditStrip rows={[
      row('2026-12:4', { kind: 'ikMicroUsd', amount: 1_000_000 }),
      row('2026-12:3', { kind: 'dictationSeconds', amount: 600 }),
      row('2026-12:2', { kind: 'summaryReview', amount: 4 }),
    ]} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('gave $1.00 of Indian Kanoon spend to advocate@example.com');
    expect(items[1]).toHaveTextContent('gave 600 seconds of dictation to advocate@example.com');
    expect(items[2]).toHaveTextContent('gave 4 summary reviews to advocate@example.com');
  });

  it('uses the singular for one and keeps an amount under a cent readable', () => {
    render(<AuditStrip rows={[
      row('2026-12:4', { kind: 'drafts', amount: 1 }),
      row('2026-12:3', { kind: 'summaryReview', amount: 1 }),
      row('2026-12:2', { kind: 'ikMicroUsd', amount: 1_000 }),
    ]} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('gave 1 draft to advocate@example.com');
    expect(items[1]).toHaveTextContent('gave 1 summary review to advocate@example.com');
    expect(items[2]).toHaveTextContent('gave $0.001 of Indian Kanoon spend to advocate@example.com');
  });
});
