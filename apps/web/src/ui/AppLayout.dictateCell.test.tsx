// DM-1/DM-2: while the mic is actually in the phone foot-bar cell (body data-dictate-cell="on") the bar has five
// equal cells (Due, Drafts, [Dictate], Backup, Settings) and the layout reserves the centre slot; outside a draft,
// with the keyboard open or where the mic floats, it keeps four cells. The slot is not hidden from assistive tech;
// the mic portals into it. A focused field keeps 16 px clear while the raised foot mic is drawn.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLayout } from './AppLayout';

const nav = [
  { id: 'due', label: 'Due' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'backup', label: 'Backup' },
  { id: 'settings', label: 'Settings' },
];
const onNavigate = vi.fn();
const onSignOut = vi.fn();

const drawLayout = (draftFront = true) => (
  <AppLayout email="advocate@example.com" nav={nav} current="drafts" onNavigate={onNavigate} onSignOut={onSignOut}
    draftFront={draftFront}>
    <p>Page body</p>
  </AppLayout>
);

const originalMatchMedia = window.matchMedia;
const setPhone = (phone: boolean): void => {
  const query = {
    matches: !phone,
    media: '(min-width: 640px)',
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: () => query });
};

const cells = (): Element[] => {
  const bar = screen.getByRole('navigation', { name: 'Main' });
  return Array.from(bar.children);
};

describe('AppLayout: the Dictate cell in the phone foot bar', () => {
  afterEach(() => {
    act(() => {
      delete document.body.dataset.dictationMic;
      delete document.body.dataset.dictateCell;
    });
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: originalMatchMedia });
  });

  it('has four cells outside a draft', () => {
    setPhone(true);
    render(drawLayout());
    expect(cells()).toHaveLength(4);
    expect(cells().every((cell) => cell.classList.contains('app-layout__nav-item'))).toBe(true);
    expect(screen.getByRole('navigation', { name: 'Main' }).querySelector('.app-layout__nav-slot')).toBeNull();
  });

  it('has five equal cells with Dictate third while the mic is in the cell', () => {
    setPhone(true);
    document.body.dataset.dictateCell = 'on';
    render(drawLayout());
    const navEl = screen.getByRole('navigation', { name: 'Main' });
    const list = Array.from(navEl.children);
    expect(list).toHaveLength(5);
    expect(list[2]!.className).toBe('app-layout__nav-slot');
    expect(list[2]!.getAttribute('data-dictate-cell')).toBe('true');
    // DM-2: the slot is not aria-hidden, so the mic portalled into it is announced inside the navigation landmark.
    expect(list[2]!.getAttribute('aria-hidden')).toBeNull();
    const labels = within(navEl).getAllByRole('button').map((button) => button.textContent);
    expect(labels).toEqual(['Due', 'Drafts', 'Backup', 'Settings']);
    // The slot stands between Drafts and Backup.
    expect(list[0]!.textContent).toBe('Due');
    expect(list[1]!.textContent).toBe('Drafts');
    expect(list[3]!.textContent).toBe('Backup');
    expect(list[4]!.textContent).toBe('Settings');
  });

  it('reserves the cell from whether the mic is in it, not from the body mic mark alone', async () => {
    setPhone(true);
    // The mic is drawn (data-dictation-mic) but floats (keyboard open, small window): no fifth cell.
    document.body.dataset.dictationMic = 'on';
    render(drawLayout());
    expect(cells()).toHaveLength(4);
    await act(async () => {
      document.body.dataset.dictateCell = 'on';
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(cells()).toHaveLength(5);
    await act(async () => {
      delete document.body.dataset.dictateCell;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(cells()).toHaveLength(4);
  });

  it('adds the cell when the mic marks the body and takes it away when the mark goes', async () => {
    setPhone(true);
    render(drawLayout());
    expect(cells()).toHaveLength(4);
    await act(async () => {
      document.body.dataset.dictateCell = 'on';
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(cells()).toHaveLength(5);
    await act(async () => {
      delete document.body.dataset.dictateCell;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(cells()).toHaveLength(4);
  });

  it('keeps four cells on a laptop even while the mic marks the body', () => {
    setPhone(false);
    document.body.dataset.dictateCell = 'on';
    render(drawLayout());
    expect(cells()).toHaveLength(4);
  });

  it('keeps 16 px clear of the sticky bar while the raised foot mic is drawn, 8 px otherwise', () => {
    setPhone(true);
    document.body.dataset.dictationMic = 'on';
    const rect = (top: number, height: number, bottom: number): DOMRect =>
      ({ top, height, bottom, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
    render(drawLayout());
    const bar = screen.getByRole('navigation', { name: 'Main' });
    bar.getBoundingClientRect = () => rect(787, 57, 844);
    const styleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation(
      () => ({ position: 'sticky', bottom: '0px' }) as unknown as CSSStyleDeclaration,
    );
    const scrollSpy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
    const input = document.createElement('input');
    input.getBoundingClientRect = () => rect(752, 30, 782);
    document.body.appendChild(input);
    try {
      fireEvent.focusIn(input);
      // 782 - 787 + 16 = 11.
      expect(scrollSpy).toHaveBeenLastCalledWith(0, 11);
      delete document.body.dataset.dictationMic;
      scrollSpy.mockClear();
      fireEvent.focusIn(input);
      // 782 - 787 + 8 = 3.
      expect(scrollSpy).toHaveBeenLastCalledWith(0, 3);
    } finally {
      input.remove();
      styleSpy.mockRestore();
      scrollSpy.mockRestore();
    }
  });
});
