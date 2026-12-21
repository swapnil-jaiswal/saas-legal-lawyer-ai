import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { AdminMeter, AdminMeters } from '@arzi/core/apiAdmin';
import { AlertBanner } from './AlertBanner';

const USD = 100_000_000; // $100.00
const meter = (used: number, ceiling: number): AdminMeter => ({ used, ceiling });
const build = (drafting: AdminMeter, ik: AdminMeter, dictation: AdminMeter): AdminMeters => ({ drafting, ik, dictation });
const quiet = build(meter(0, USD), meter(0, USD), meter(0, 3_600));

describe('AlertBanner', () => {
  it('keeps one role=status wrapper in the page and shows nothing below 50 percent', () => {
    const { container } = render(<AlertBanner meters={build(meter(49_900_000, USD), meter(0, USD), meter(0, 3_600))} />);
    const wrapper = screen.getByRole('status', { name: 'Limit alerts' });
    expect(wrapper).toHaveClass('admin-alert');
    expect(wrapper).toHaveAttribute('aria-label', 'Limit alerts');
    expect(wrapper).toHaveAttribute('data-level', '0');
    expect(wrapper).toHaveTextContent('');
    expect(container.querySelectorAll('.admin-alert__line')).toHaveLength(0);
  });

  it('shows the 50 percent line in dollars with data-level 50', () => {
    render(<AlertBanner meters={build(meter(50_000_000, USD), meter(0, USD), meter(0, 3_600))} />);
    expect(screen.getByRole('status')).toHaveAttribute('data-level', '50');
    expect(screen.getByText("Drafting has used 50% of this month's limit: $50.00 of $100.00.")).toBeInTheDocument();
  });

  it('rounds the percent down so 89.9 percent never reads as 90', () => {
    render(<AlertBanner meters={build(meter(89_900_000, USD), meter(0, USD), meter(0, 3_600))} />);
    expect(screen.getByRole('status')).toHaveAttribute('data-level', '75');
    expect(screen.getByText("Drafting has used 89% of this month's limit: $89.90 of $100.00.")).toBeInTheDocument();
    expect(screen.getByRole('status').textContent).not.toMatch(/90%/);
  });

  it('steps at 75 and 90 percent', () => {
    const { unmount } = render(<AlertBanner meters={build(meter(75_000_000, USD), meter(0, USD), meter(0, 3_600))} />);
    expect(screen.getByRole('status')).toHaveAttribute('data-level', '75');
    expect(screen.getByText(/has used 75% of this month's limit/)).toBeInTheDocument();
    unmount();
    render(<AlertBanner meters={build(meter(90_000_000, USD), meter(0, USD), meter(0, 3_600))} />);
    expect(screen.getByRole('status')).toHaveAttribute('data-level', '90');
    expect(screen.getByText(/has used 90% of this month's limit/)).toBeInTheDocument();
  });

  it('shows the reached line at 100 percent and above', () => {
    const { unmount } = render(<AlertBanner meters={build(meter(USD, USD), meter(0, USD), meter(0, 3_600))} />);
    expect(screen.getByRole('status')).toHaveAttribute('data-level', '100');
    expect(screen.getByText("Drafting has reached this month's limit: $100.00 of $100.00.")).toBeInTheDocument();
    unmount();
    // R12: a settle above the ceiling can push the meter past 100%.
    render(<AlertBanner meters={build(meter(120_000_000, USD), meter(0, USD), meter(0, 3_600))} />);
    expect(screen.getByRole('status')).toHaveAttribute('data-level', '100');
    expect(screen.getByText("Drafting has reached this month's limit: $120.00 of $100.00.")).toBeInTheDocument();
  });

  it('spells out Indian Kanoon', () => {
    render(<AlertBanner meters={build(meter(0, USD), meter(90_000_000, USD), meter(0, 3_600))} />);
    expect(screen.getByText("Indian Kanoon has used 90% of this month's limit: $90.00 of $100.00.")).toBeInTheDocument();
  });

  it('states dictation in minutes of today and the reached line at 100', () => {
    const { unmount } = render(<AlertBanner meters={build(meter(0, USD), meter(0, USD), meter(300, 480))} />);
    expect(screen.getByText("Dictation has used 62% of today's limit: 5 of 8 minutes.")).toBeInTheDocument();
    unmount();
    render(<AlertBanner meters={build(meter(0, USD), meter(0, USD), meter(360, 360))} />);
    expect(screen.getByRole('status')).toHaveAttribute('data-level', '100');
    expect(screen.getByText("Dictation has reached today's limit: 6 of 6 minutes.")).toBeInTheDocument();
  });

  it('shows nothing for a ceiling of 0', () => {
    render(<AlertBanner meters={build(meter(5_000_000, 0), meter(5_000_000, 0), meter(600, 0))} />);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.getByRole('status')).toHaveAttribute('data-level', '0');
  });

  it('shows one line per service and the highest step crossed in data-level', () => {
    render(<AlertBanner meters={build(meter(60_000_000, USD), meter(92_000_000, USD), meter(2_800, 3_600))} />);
    const wrapper = screen.getByRole('status');
    expect(wrapper).toHaveAttribute('data-level', '90');
    expect(wrapper.querySelectorAll('.admin-alert__line')).toHaveLength(3);
  });

  it('names no company in any line', () => {
    const { container } = render(<AlertBanner meters={build(meter(USD, USD), meter(USD, USD), meter(3_600, 3_600))} />);
    expect(container.textContent).not.toMatch(/Anthropic|Claude|OpenAI|GPT|Gemini|Google AI|DeepSeek/i);
  });

  it('stays quiet with fresh meters', () => {
    render(<AlertBanner meters={quiet} />);
    expect(screen.getByRole('status').textContent).toBe('');
  });
});
