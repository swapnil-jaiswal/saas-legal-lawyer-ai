// A full-screen side sheet and the phone's Back (review item 15). Below 1024 px opening the sheet adds one history
// entry at the same address; Back closes the sheet as Close does and changes nothing else; a sheet closed by its own
// button steps back over its entry, so no dead step is left in the trail. On a wide screen the sheet is not
// full-screen and adds no entry.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SideSheet } from './SideSheet';
import { isSheetEntry } from '../app/navHistory';

const matchMediaFor = (wide: boolean): typeof window.matchMedia => {
  const list = {
    matches: wide, media: '', onchange: null, addListener: () => undefined, removeListener: () => undefined,
    addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  return (() => list) as typeof window.matchMedia;
};
const NARROW = matchMediaFor(false);
const WIDE = matchMediaFor(true);
const ORIGINAL = (window as unknown as Record<string, unknown>).matchMedia;
const setWide = (wide: boolean): void => {
  (window as unknown as Record<string, unknown>).matchMedia = wide ? WIDE : NARROW;
};

const body = <p>Sheet body</p>;
const sheet = (open: boolean, onClose: () => void) => (
  <SideSheet open={open} title="Party" onClose={onClose} closeLabel="Close">{body}</SideSheet>
);

/** Waits until the browser has stepped off every sheet entry and no sheet step is under way. */
const settled = async (): Promise<void> => {
  await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(false));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
};

beforeEach(async () => {
  setWide(false);
  window.history.replaceState(null, '', '#/drafts');
});

afterEach(async () => {
  cleanup();
  await settled();
  (window as unknown as Record<string, unknown>).matchMedia = ORIGINAL;
});

describe('SideSheet and the system Back', () => {
  it('adds exactly one entry at the same address when it opens full-screen', () => {
    const before = window.history.length;
    const href = window.location.href;
    render(sheet(true, vi.fn()));
    expect(window.history.length).toBe(before + 1);
    expect(window.location.href).toBe(href);
    expect(isSheetEntry(window.history.state)).toBe(true);
  });

  it('closes on Back and leaves the address and the page behind as they were', async () => {
    const page = document.createElement('main');
    page.innerHTML = '<p>The page behind</p>';
    document.body.appendChild(page);
    const onClose = vi.fn();
    const href = window.location.href;
    const view = render(sheet(true, onClose));
    window.history.back();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(window.location.href).toBe(href);
    expect(isSheetEntry(window.history.state)).toBe(false);
    view.rerender(sheet(false, onClose));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(page).not.toHaveAttribute('inert');
    expect(page.textContent).toBe('The page behind');
    // Nothing steps back a second time: the trail is left where Back put it.
    const length = window.history.length;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(window.history.length).toBe(length);
    expect(window.location.href).toBe(href);
    expect(onClose).toHaveBeenCalledTimes(1);
    page.remove();
  });

  it('steps back over its entry when closed by its own button, without calling close again', async () => {
    const onClose = vi.fn();
    const href = window.location.href;
    const view = render(sheet(true, onClose));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    view.rerender(sheet(false, onClose));
    await waitFor(() => expect(isSheetEntry(window.history.state)).toBe(false));
    expect(window.location.href).toBe(href);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a sheet opened again at once takes over the entry instead of adding a second', async () => {
    const onClose = vi.fn();
    const href = window.location.href;
    const view = render(sheet(true, onClose));
    view.rerender(sheet(false, onClose));
    view.rerender(sheet(true, onClose));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(isSheetEntry(window.history.state)).toBe(true);
    // (history.length cannot tell: a push drops the forward entries an earlier case left.) One Back lands on the
    // page itself, not on a second sheet entry: there was only one.
    window.history.back();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(isSheetEntry(window.history.state)).toBe(false);
    expect(window.location.href).toBe(href);
  });

  it('adds no entry on a wide screen, where the sheet is not full-screen', async () => {
    setWide(true);
    const before = window.history.length;
    const onClose = vi.fn();
    render(sheet(true, onClose));
    expect(window.history.length).toBe(before);
    expect(isSheetEntry(window.history.state)).toBe(false);
  });

  it('adds nothing while closed', () => {
    const before = window.history.length;
    render(sheet(false, vi.fn()));
    expect(window.history.length).toBe(before);
  });
});
