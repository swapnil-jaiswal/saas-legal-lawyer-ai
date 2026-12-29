// The hook that decides when to look for a new version: on visible, on the connection returning, every 30 minutes
// while visible, never more than once in 10 minutes, and the second look a first sighting needs a minute later.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { NEW_VERSION_EVERY_MS, NEW_VERSION_MIN_GAP_MS, useNewVersion } from './useNewVersion';

const OLD = '/assets/main-old123.js';
const NEW = '/assets/main-new456.js';

let visible = 'visible';
let online = true;
let served = OLD;
let indexCalls = 0;

const page = (src: string): string =>
  `<!doctype html><html><head><script type="module" crossorigin src="${src}"></script></head><body></body></html>`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  visible = 'visible';
  online = true;
  served = OLD;
  indexCalls = 0;
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visible });
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  const el = document.createElement('script');
  el.type = 'module';
  el.src = OLD;
  document.head.appendChild(el);
  vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'HEAD') {
      return new Response(null, { status: 200, headers: { 'content-type': 'text/javascript' } });
    }
    indexCalls += 1;
    return new Response(page(served), { status: 200, headers: { 'content-type': 'text/html' } });
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.head.querySelectorAll('script').forEach((el) => el.remove());
});

const setVisible = (v: 'visible' | 'hidden'): void => {
  visible = v;
  document.dispatchEvent(new Event('visibilitychange'));
};

const flush = async (): Promise<void> => {
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
};

describe('useNewVersion', () => {
  it('looks at once when visible, and does not look while the page is hidden', async () => {
    visible = 'hidden';
    renderHook(() => useNewVersion());
    await flush();
    expect(indexCalls).toBe(0);
    await act(async () => { setVisible('visible'); await vi.advanceTimersByTimeAsync(0); });
    expect(indexCalls).toBe(1);
  });

  it('never looks more than once in ten minutes, however often the page wakes', async () => {
    renderHook(() => useNewVersion());
    await flush();
    expect(indexCalls).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60_000); });
    await act(async () => { setVisible('hidden'); setVisible('visible'); await vi.advanceTimersByTimeAsync(0); });
    expect(indexCalls).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(NEW_VERSION_MIN_GAP_MS); });
    expect(indexCalls).toBe(2);
  });

  it('looks again every 30 minutes while visible', async () => {
    renderHook(() => useNewVersion());
    await flush();
    expect(indexCalls).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(NEW_VERSION_EVERY_MS); });
    expect(indexCalls).toBe(2);
  });

  it('does not look while offline, and looks when the connection returns', async () => {
    online = false;
    renderHook(() => useNewVersion());
    await flush();
    expect(indexCalls).toBe(0);
    online = true;
    await act(async () => { window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(0); });
    expect(indexCalls).toBe(1);
  });

  it('stops on unmount', async () => {
    const { unmount } = renderHook(() => useNewVersion());
    await flush();
    expect(indexCalls).toBe(1);
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(3 * 60 * 60_000); });
    expect(indexCalls).toBe(1);
  });

  it('stops looking once a new version is found', async () => {
    served = NEW;
    const { result } = renderHook(() => useNewVersion());
    await flush();
    expect(result.current).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(result.current).toBe(true);
    const looks = indexCalls;
    expect(looks).toBe(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(3 * 60 * 60_000); });
    expect(indexCalls).toBe(looks);
  });

  it('switching tabs between the two looks keeps the one-minute second look', async () => {
    served = NEW;
    const { result } = renderHook(() => useNewVersion());
    await flush();
    expect(indexCalls).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    await act(async () => { setVisible('hidden'); setVisible('visible'); await vi.advanceTimersByTimeAsync(0); });
    expect(indexCalls).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(40_000); });
    expect(indexCalls).toBe(2);
    expect(result.current).toBe(true);
  });

  it('a look whose body stalls ends after ten seconds and later looks go on', async () => {
    let stalled = true;
    const fake = vi.mocked(fetch);
    fake.mockImplementation(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'HEAD') {
        return new Response(null, { status: 200, headers: { 'content-type': 'text/javascript' } });
      }
      indexCalls += 1;
      if (stalled) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'text/html' }),
          text: () => new Promise<string>(() => undefined),
        } as unknown as Response;
      }
      return new Response(page(served), { status: 200, headers: { 'content-type': 'text/html' } });
    });
    renderHook(() => useNewVersion());
    await flush();
    expect(indexCalls).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    stalled = false;
    await act(async () => { setVisible('hidden'); setVisible('visible'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(NEW_VERSION_MIN_GAP_MS); });
    expect(indexCalls).toBe(2);
  });

  it('is off without a main script on the page', async () => {
    document.head.querySelectorAll('script').forEach((el) => el.remove());
    renderHook(() => useNewVersion());
    await act(async () => { await vi.advanceTimersByTimeAsync(2 * 60 * 60_000); });
    expect(indexCalls).toBe(0);
  });
});
