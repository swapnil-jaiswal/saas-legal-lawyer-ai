import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminMeter, AdminMeters } from '@arzi/core/apiAdmin';
import type { SharedLimitInfo, SharedLimitName } from '@arzi/core/apiAdminLimits';
import { Meters } from './Meters';

const meters: AdminMeters = {
  drafting: { used: 3_000_000, ceiling: 20_000_000 },
  ik: { used: 1_500_000, ceiling: 20_000_000 },
  dictation: { used: 300, ceiling: 12_000 },
};

const info = (name: SharedLimitName, over: Partial<SharedLimitInfo> = {}): SharedLimitInfo => ({
  default: name === 'dictation' ? 12_000 : 20_000_000,
  stored: null,
  min: name === 'dictation' ? 300 : 0,
  max: name === 'dictation' ? 86_400 : 100_000_000,
  ownerAmount: name === 'ik' ? 5_000_000 : null,
  microUsdPerRupee: name === 'ik' ? 12_000 : null,
  perAccount: name === 'dictation' ? 1_800 : name === 'ik' ? 5_000_000 : null,
  ...over,
});

const withLimits = (): AdminMeters => ({
  drafting: { ...meters.drafting, limit: info('drafting') },
  ik: { ...meters.ik, limit: info('ik', { stored: 25_000_000 }) },
  dictation: { ...meters.dictation, limit: info('dictation', { stored: 7_200 }) },
});

describe('Meters', () => {
  it('shows all three meters, used against ceiling', () => {
    render(<Meters meters={meters} />);
    expect(screen.getByText('Drafting')).toBeInTheDocument();
    expect(screen.getByText('Indian Kanoon')).toBeInTheDocument();
    expect(screen.getByText('Dictation')).toBeInTheDocument();
    expect(screen.getByText('$3.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.getByText('300 of 12,000 seconds today (5 of 200 minutes)')).toBeInTheDocument();
    expect(screen.getByText('$1.50 of $20.00 this month')).toBeInTheDocument();
  });

  it('shows the drafting spend in dollars, never as a number of drafts', () => {
    const { container } = render(<Meters meters={{ ...meters, drafting: { used: 2_993_314, ceiling: 20_000_000 } }} />);
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('$2.99 of $20.00 this month');
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('15%');
    expect(screen.getByRole('progressbar', { name: 'Drafting' }))
      .toHaveAttribute('aria-valuetext', '$2.99 of $20.00 this month');
    expect(container).not.toHaveTextContent(/drafts|29,93,314/);
  });

  it('keeps a spend under one cent readable, like the rest of the page', () => {
    render(<Meters meters={{ ...meters, drafting: { used: 4_000, ceiling: 20_000_000 }, ik: { used: 0, ceiling: 20_000_000 } }} />);
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('$0.004 of $20.00 this month');
    expect(screen.getByTestId('meter-ik')).toHaveTextContent('$0.00 of $20.00 this month');
  });

  it('never draws a bar past full when used is above the ceiling', () => {
    const { container } = render(<Meters meters={{ drafting: { used: 25_000_000, ceiling: 20_000_000 },
      ik: { used: 0, ceiling: 0 }, dictation: { used: 0, ceiling: 12_000 } }} />);
    const bars = container.querySelectorAll('[role="progressbar"]');
    expect(bars).toHaveLength(3);
    for (const bar of bars) {
      const now = Number(bar.getAttribute('aria-valuenow'));
      const max = Number(bar.getAttribute('aria-valuemax'));
      expect(now).toBeLessThanOrEqual(max);
      expect(now).toBeGreaterThanOrEqual(0);
    }
  });

  it('marks a meter at or past its ceiling as full', () => {
    render(<Meters meters={{ ...meters, drafting: { used: 20_000_000, ceiling: 20_000_000 } }} />);
    expect(screen.getByTestId('meter-drafting').getAttribute('data-full')).toBe('true');
    expect(screen.getByTestId('meter-ik').getAttribute('data-full')).toBe('false');
  });

  it('shows minutes beside seconds on the dictation card and when its day starts again', () => {
    const card = render(<Meters meters={meters} />);
    const dictation = card.getByTestId('meter-dictation');
    expect(dictation).toHaveTextContent('300 of 12,000 seconds today (5 of 200 minutes)');
    expect(dictation).toHaveTextContent('per day, starts again at 5:30 AM IST');
    // Only the dictation card carries the reset line.
    expect(within(card.getByTestId('meter-drafting')).queryByText(/starts again/)).toBeNull();
    expect(within(card.getByTestId('meter-ik')).queryByText(/starts again/)).toBeNull();
  });

  it('shows a Change limit button only on a card that carries the limit info', () => {
    render(<Meters meters={{ ...meters, drafting: { ...meters.drafting, limit: info('drafting') } }} onChangeLimit={vi.fn()} />);
    expect(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' })).toBeInTheDocument();
    expect(within(screen.getByTestId('meter-ik')).queryByRole('button', { name: 'Change limit' })).toBeNull();
    expect(within(screen.getByTestId('meter-dictation')).queryByRole('button', { name: 'Change limit' })).toBeNull();
  });

  it('says where the limit came from: the default, or set here on the admin page', () => {
    render(<Meters meters={withLimits()} onChangeLimit={vi.fn()} />);
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('This is the default.');
    expect(screen.getByTestId('meter-ik')).toHaveTextContent('Set here on the admin page.');
    expect(screen.getByTestId('meter-dictation')).toHaveTextContent('Set here on the admin page.');
    expect(screen.queryByText(/LIMITS_JSON/)).toBeNull();
  });

  it('calls onChangeLimit with the card that was clicked', async () => {
    const onChangeLimit = vi.fn();
    render(<Meters meters={withLimits()} onChangeLimit={onChangeLimit} />);
    await userEvent.click(within(screen.getByTestId('meter-ik')).getByRole('button', { name: 'Change limit' }));
    expect(onChangeLimit).toHaveBeenCalledWith('ik');
    await userEvent.click(within(screen.getByTestId('meter-dictation')).getByRole('button', { name: 'Change limit' }));
    expect(onChangeLimit).toHaveBeenCalledWith('dictation');
  });

  it('hides every Change limit button when the page is read-only or busy, or without a handler', () => {
    const view = render(<Meters meters={withLimits()} onChangeLimit={vi.fn()} />);
    expect(screen.getAllByRole('button', { name: 'Change limit' })).toHaveLength(3);
    view.rerender(<Meters meters={withLimits()} onChangeLimit={vi.fn()} readOnly />);
    expect(screen.queryAllByRole('button', { name: 'Change limit' })).toHaveLength(0);
    view.rerender(<Meters meters={withLimits()} onChangeLimit={vi.fn()} busy />);
    expect(screen.queryAllByRole('button', { name: 'Change limit' })).toHaveLength(0);
    view.rerender(<Meters meters={withLimits()} />);
    expect(screen.queryAllByRole('button', { name: 'Change limit' })).toHaveLength(0);
  });

  it('keeps the bar and the ceiling right with a stored limit, and never reads a bar past full', () => {
    const meter: AdminMeter = { used: 25_000_000, ceiling: 25_000_000, limit: info('drafting', { stored: 25_000_000 }) };
    render(<Meters meters={{ ...meters, drafting: meter }} />);
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('$25.00 of $25.00 this month');
    expect(screen.getByTestId('meter-drafting').getAttribute('data-full')).toBe('true');
  });
});
