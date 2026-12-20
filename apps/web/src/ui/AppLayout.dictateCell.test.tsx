// DM-1: while a draft with Dictate is in front on a phone, the foot bar has five equal cells (Due, Drafts,
// [Dictate], Backup, Settings) and the layout reserves the centre slot; outside a draft it keeps four cells.
import { act, render, screen, within } from '@testing-library/react';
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

  it('has five equal cells with Dictate third while a draft with Dictate is open', () => {
    setPhone(true);
    document.body.dataset.dictationMic = 'on';
    render(drawLayout());
    const navEl = screen.getByRole('navigation', { name: 'Main' });
    const list = Array.from(navEl.children);
    expect(list).toHaveLength(5);
    expect(list[2]!.className).toBe('app-layout__nav-slot');
    expect(list[2]!.getAttribute('data-dictate-cell')).toBe('true');
    const labels = within(navEl).getAllByRole('button').map((button) => button.textContent);
    expect(labels).toEqual(['Due', 'Drafts', 'Backup', 'Settings']);
    // The slot stands between Drafts and Backup.
    expect(list[0]!.textContent).toBe('Due');
    expect(list[1]!.textContent).toBe('Drafts');
    expect(list[3]!.textContent).toBe('Backup');
    expect(list[4]!.textContent).toBe('Settings');
  });

  it('adds the cell when the mic marks the body and takes it away when the mark goes', async () => {
    setPhone(true);
    render(drawLayout());
    expect(cells()).toHaveLength(4);
    await act(async () => {
      document.body.dataset.dictationMic = 'on';
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(cells()).toHaveLength(5);
    await act(async () => {
      delete document.body.dataset.dictationMic;
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(cells()).toHaveLength(4);
  });

  it('keeps four cells on a laptop even while a draft is in front', () => {
    setPhone(false);
    document.body.dataset.dictationMic = 'on';
    render(drawLayout());
    expect(cells()).toHaveLength(4);
  });
});
