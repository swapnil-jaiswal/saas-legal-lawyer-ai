// The tracker wrapper is a keyboard stop only while it really scrolls sideways: the phone card layout turns the
// sideways scroll off (TrackerTable.css), and a language switch, a same-count filter or a late font load can change
// whether the table overflows. A ResizeObserver on the wrapper and the table re-checks after those changes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import type { TrackedMeta, TrackerRow } from '@arzi/core/signaturesNext';
import { TrackerTable } from './TrackerTable';

const t = (key: string): string => `[${key}]`;

const meta = (id: string): TrackedMeta => ({
  id, title: `Draft ${id}`, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
  paperSize: 'A4', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  versions: { d1: 1 }, revision: 1, deleted: false,
});
const row = (id: string): TrackerRow => ({ meta: meta(id), docType: 'petition', court: null, due: null, overdue: false });

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  targets: Element[] = [];
  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(target: Element): void {
    this.targets = this.targets.filter((item) => item !== target);
  }
  disconnect(): void {
    this.targets = [];
  }
  fire(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

beforeEach(() => {
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const widths = (el: HTMLElement, clientWidth: number, scrollWidth: number): void => {
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: clientWidth });
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scrollWidth });
};

const setup = () => {
  const view = render(<TrackerTable t={t} rows={[row('a')]} today="2026-12-16" onOpen={() => undefined} />);
  const wrap = view.container.querySelector('.tracker-table-wrap') as HTMLElement;
  return { view, wrap };
};

describe('the tracker table wrapper as a tab stop', () => {
  it('is a labelled region with a tab stop only while it can scroll sideways', () => {
    const { wrap } = setup();
    expect(wrap).not.toHaveAttribute('tabindex');
    expect(wrap).not.toHaveAttribute('role');

    act(() => {
      widths(wrap, 400, 800);
      window.dispatchEvent(new Event('resize'));
    });
    expect(wrap).toHaveAttribute('tabindex', '0');
    expect(wrap).toHaveAttribute('role', 'region');

    act(() => {
      widths(wrap, 400, 400);
      window.dispatchEvent(new Event('resize'));
    });
    expect(wrap).not.toHaveAttribute('tabindex');
    expect(wrap).not.toHaveAttribute('role');
  });

  it('is not a tab stop when the content overflows but the wrapper cannot scroll (the phone card layout)', () => {
    const { wrap } = setup();
    // What TrackerTable.css does under @media (max-width: 480px): overflow-x: visible !important.
    wrap.style.overflowX = 'visible';
    act(() => {
      widths(wrap, 300, 500);
      window.dispatchEvent(new Event('resize'));
    });
    expect(wrap).not.toHaveAttribute('tabindex');
    expect(wrap).not.toHaveAttribute('role');
  });

  it('re-checks with a ResizeObserver on the wrapper and the table', () => {
    const { wrap } = setup();
    const table = wrap.querySelector('table') as HTMLElement;
    const observer = FakeResizeObserver.instances[0];
    expect(observer, 'a ResizeObserver watches the tracker').toBeDefined();
    expect(observer?.targets).toContain(wrap);
    expect(observer?.targets).toContain(table);

    // The table grows sideways after a language switch or a late font load: no resize event, no row change.
    act(() => {
      widths(wrap, 400, 700);
      observer?.fire();
    });
    expect(wrap).toHaveAttribute('tabindex', '0');
    expect(wrap).toHaveAttribute('role', 'region');
  });
});
