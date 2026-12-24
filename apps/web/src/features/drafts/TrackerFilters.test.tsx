// Piece V3-DATES: the tracker filter row writes each date filter it holds in words under that filter's own box, and
// keeps the room for the line whether a date is set or not, so no control moves under the finger while a date is
// typed. Fails today: TrackerFilters shows no line of words.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { TrackerFilter, TrackerOptions } from '@arzi/core/signaturesNext';
import type { DraftStatus } from '@arzi/core/types';
import type { TrackerFiltersProps } from '../../contractNext';
import { TrackerFilters } from './TrackerFilters';

const t = (name: string): string => `[${name}]`;
const options: TrackerOptions = { docTypes: [], courts: ['District Court, Zentapur'] };
const statuses: DraftStatus[] = ['in_progress', 'ready'];

const setup = (value: TrackerFilter) => {
  const props: TrackerFiltersProps = { t, value, options, statuses, onChange: vi.fn() };
  render(<TrackerFilters {...props} />);
  return props;
};

const idsOf = (element: Element): string[] =>
  (element.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '');

// The line of words a box points at, or null when it points at none.
const wordsUnder = (input: Element): string | null => {
  const lines = idsOf(input).map((id) => document.getElementById(id)).filter((line) => line?.id.endsWith('-words') === true);
  return lines.length === 0 ? null : lines.map((line) => line!.textContent).join(' ');
};

// The room the line sits in, under the box: it is there whether or not there is a date to say.
const roomUnder = (input: HTMLElement): Element => {
  const room = input.parentElement!.lastElementChild!;
  expect(room).not.toBe(input);
  return room;
};

describe('TrackerFilters, the dates in words', () => {
  it('writes the date each filter holds in words under that filter', () => {
    setup({ dueFrom: '2026-10-13', dueTo: '2026-12-31' });
    expect(wordsUnder(screen.getByLabelText('[tracker.filter.due_from]'))).toBe('13 October 2026');
    expect(wordsUnder(screen.getByLabelText('[tracker.filter.due_to]'))).toBe('31 December 2026');
    for (const input of Array.from(document.querySelectorAll('input'))) {
      for (const id of idsOf(input)) expect(document.getElementById(id), id).not.toBeNull();
    }
    const ids = Array.from(document.querySelectorAll('[id]')).map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the line under its own box, never between two filters', () => {
    setup({ dueFrom: '2026-10-13' });
    const from = screen.getByLabelText('[tracker.filter.due_from]');
    const line = screen.getByText('13 October 2026');
    expect(from.parentElement).toContainElement(line);
    expect(roomUnder(from)).toContainElement(line);
  });

  it('keeps the room for the line when a date is empty, so no control moves when one is typed', () => {
    setup({});
    // No filter is set, so the filters start folded behind "Filters (0)".
    expect(screen.getByLabelText('[tracker.filter.due_from]')).not.toBeVisible();
    const toggle = screen.getByRole('button', { name: '[design_e.filters]' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const id of ['[tracker.filter.due_from]', '[tracker.filter.due_to]']) {
      expect(screen.getByLabelText(id, { exact: true })).toBeVisible();
      expect(wordsUnder(screen.getByLabelText(id, { exact: true }))).toBeNull();
      expect(roomUnder(screen.getByLabelText(id, { exact: true }) as HTMLElement)).toHaveStyle({ minHeight: '20px' });
    }
    expect(screen.queryAllByText(/^\d{1,2} [A-Z][a-z]+ \d{4}$/)).toHaveLength(0);
  });

  it('holds the room at one height whether or not the box has a date', () => {
    setup({ dueFrom: '2026-10-13' });
    // One filter is set at the first render: the fold starts open.
    expect(screen.getByRole('button', { name: '[design_e.filters]' })).toHaveAttribute('aria-expanded', 'true');
    const filled = roomUnder(screen.getByLabelText('[tracker.filter.due_from]'));
    const empty = roomUnder(screen.getByLabelText('[tracker.filter.due_to]'));
    expect(filled).toHaveStyle({ minHeight: '20px' });
    expect(empty).toHaveStyle({ minHeight: '20px' });
  });
});

describe('TrackerFilters, a due range typed backwards', () => {
  it('says that no draft can match, and says nothing for a range in order', () => {
    const { unmount } = render(<TrackerFilters t={t} value={{ dueFrom: '2026-12-25', dueTo: '2026-12-01' }}
      options={options} statuses={statuses} onChange={vi.fn()} />);
    expect(screen.getByText('[tracker.filter.due_backwards]')).toBeInTheDocument();
    unmount();
    setup({ dueFrom: '2026-12-01', dueTo: '2026-12-25' });
    expect(screen.queryByText('[tracker.filter.due_backwards]')).toBeNull();
  });
});
