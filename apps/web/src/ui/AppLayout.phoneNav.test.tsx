// The phone navigation's measured height is kept on the root as --phone-nav-h, so the draft's next-line stacking
// and scroll padding clear it however tall large text makes it; it is cleaned up on unmount.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { AppLayout } from './AppLayout';

const nav = [
  { id: 'due', label: 'Due' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'backup', label: 'Backup' },
  { id: 'settings', label: 'Settings' },
];

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  disconnected = false;
  targets: Element[] = [];
  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
  fire(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

const withHeight = (node: HTMLElement, height: number): void => {
  node.getBoundingClientRect = () => ({
    height, width: 375, top: 0, left: 0, right: 375, bottom: height, x: 0, y: 0,
    toJSON: () => ({}),
  }) as DOMRect;
};

const draw = () => render(
  <AppLayout email="advocate@example.com" nav={nav} current="drafts" onNavigate={() => undefined}
    onSignOut={() => undefined}>
    <p>Page body</p>
  </AppLayout>,
);

beforeEach(() => {
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty('--phone-nav-h');
});

describe('AppLayout: measured phone navigation height', () => {
  it('writes the rounded height on the root, follows the observer, and removes it on unmount', () => {
    const view = draw();
    const bar = screen.getByRole('navigation', { name: 'Main' });
    const root = document.documentElement;
    const observer = FakeResizeObserver.instances.find((one) => one.targets.includes(bar));
    if (observer === undefined) throw new Error('no ResizeObserver watches the navigation bar');

    withHeight(bar, 56.4);
    act(() => { observer.fire(); });
    expect(root.style.getPropertyValue('--phone-nav-h')).toBe('57px');

    withHeight(bar, 115.4);
    act(() => { observer.fire(); });
    expect(root.style.getPropertyValue('--phone-nav-h')).toBe('116px');

    view.unmount();
    expect(root.style.getPropertyValue('--phone-nav-h')).toBe('');
    expect(observer.disconnected).toBe(true);
  });

  it('follows the navigation to the bar drawn anew when the window crosses 640 px', () => {
    // A controllable viewport query: the frame subscribes to its change event and reads its matches.
    let isWide = false;
    let listeners: Array<() => void> = [];
    Object.defineProperty(window, 'matchMedia', {
      configurable: true, writable: true,
      value: (query: string) => ({
        get matches() { return query === '(min-width: 640px)' ? isWide : false; },
        media: query, onchange: null,
        addEventListener: (_type: string, listener: () => void) => { listeners.push(listener); },
        removeEventListener: (_type: string, listener: () => void) => {
          listeners = listeners.filter((one) => one !== listener);
        },
        addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
      }),
    });
    const cross = (next: boolean): void => {
      isWide = next;
      act(() => { listeners.forEach((listener) => listener()); });
    };
    const root = document.documentElement;
    const view = draw();
    const phoneBar = screen.getByRole('navigation', { name: 'Main' });
    const first = FakeResizeObserver.instances.find((one) => one.targets.includes(phoneBar));
    if (first === undefined) throw new Error('no ResizeObserver watches the first navigation bar');
    withHeight(phoneBar, 57);
    act(() => { first.fire(); });
    expect(root.style.getPropertyValue('--phone-nav-h')).toBe('57px');

    // Crossing 640 px draws the bar at another place in the page: a new element, the old one detached at height 0.
    cross(true);
    const wideBar = screen.getByRole('navigation', { name: 'Main' });
    expect(wideBar).not.toBe(phoneBar);
    withHeight(phoneBar, 0);
    withHeight(wideBar, 60);
    act(() => { FakeResizeObserver.instances.forEach((one) => { if (!one.disconnected) one.fire(); }); });
    expect(root.style.getPropertyValue('--phone-nav-h')).toBe('60px');
    expect(FakeResizeObserver.instances.some((one) => one.targets.includes(wideBar) && !one.disconnected)).toBe(true);

    // Back on a phone the bar is drawn anew again and its height is followed once more.
    cross(false);
    const returnBar = screen.getByRole('navigation', { name: 'Main' });
    withHeight(wideBar, 0);
    withHeight(returnBar, 116);
    act(() => { FakeResizeObserver.instances.forEach((one) => { if (!one.disconnected) one.fire(); }); });
    expect(root.style.getPropertyValue('--phone-nav-h')).toBe('116px');

    view.unmount();
    expect(root.style.getPropertyValue('--phone-nav-h')).toBe('');
  });
});
