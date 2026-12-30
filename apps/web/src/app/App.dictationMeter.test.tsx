// The home-page usage meter no longer shows the dictation minutes left today: they now stand beside the Dictate
// button. The app still reads /v1/me's dictation block, reads the balance off a refused /v1/dictate answer, reads
// /v1/me again at the UTC day change and after the page was hidden for more than five minutes, and clears personal
// dictation words on sign-out.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { RelayClient } from '../contract';
import { App, DICTATION_VISIBILITY_REFRESH_MS, msUntilNextUtcDay, readDictationSeconds } from './App';
import { createApprovalStore } from './approval';
import {
  dictationWordsStorageKey,
  loadStoredWords,
  personalWordsAccount,
  saveStoredWords,
  trackPersonalWordsAccount,
} from '../features/dictation/personalWords';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes';

const approvals = () =>
  createApprovalStore({
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  });

const renderWithMe = (me: typeof meOk, now: () => string = () => NOW) => {
  const relay: RelayClient = fakeRelay({ ok: true, data: me });
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={relay}
      openStore={async () => fakeStore().store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={now}
      newId={() => 'new-1'}
      approval={approvals()}
    />,
  );
  return relay;
};

const setVisibility = (state: 'visible' | 'hidden'): void => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
};

const flush = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

beforeEach(() => {
  trackPersonalWordsAccount(null);
  window.localStorage.clear();
  setVisibility('visible');
});

afterEach(() => {
  vi.useRealTimers();
  trackPersonalWordsAccount(null);
  window.localStorage.clear();
  setVisibility('visible');
});

// Decision: the bare "30 minutes left today" line was confusing in the home-page meter, so the meter shows only its
// drafts and summary reviews counts and the minutes left are said beside the Dictate button.
describe('the app usage meter has no dictation line', () => {
  it('keeps the minutes left today out of the meter while /v1/me says dictation is enabled', async () => {
    renderWithMe({ ...meOk, dictation: { enabled: true, secondsLeftToday: 300 } });
    // The meter lives in Settings (final polish): it is read there.
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(await screen.findByText(/2 of 10 drafts used/)).toBeInTheDocument();
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
    // Back to Due, so the next screen of this file opens where an advocate starts.
    fireEvent.click(screen.getByRole('button', { name: 'Dates due' }));
  });

  it('shows no dictation line while /v1/me says dictation is off or carries no block', async () => {
    renderWithMe({ ...meOk, dictation: { enabled: false, secondsLeftToday: 300 } });
    // The meter lives in Settings (final polish): it is read there.
    fireEvent.click(await screen.findByRole('button', { name: 'Settings' }));
    expect(await screen.findByText(/2 of 10 drafts used/)).toBeInTheDocument();
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();
    // Back to Due, so the next screen of this file opens where an advocate starts.
    fireEvent.click(screen.getByRole('button', { name: 'Dates due' }));
  });
});

describe('seconds read off a dictated piece answer', () => {
  const refusal = (status: number, body: Record<string, unknown>): Response =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  it('reads secondsLeftToday from a refused (non-2xx) answer as well as a successful one', async () => {
    const seen: number[] = [];
    await readDictationSeconds(
      'https://relay.example/v1/dictate',
      refusal(429, { error: { code: 'dictation_paused', message: 'paused' }, secondsLeftToday: 0 }),
      (seconds) => seen.push(seconds),
    );
    await readDictationSeconds(
      'https://relay.example/v1/dictate/',
      new Response(JSON.stringify({ text: 'ok', secondsLeftToday: 42 }), { status: 200 }),
      (seconds) => seen.push(seconds),
    );
    await readDictationSeconds(
      'https://relay.example/v1/dictate',
      refusal(409, { error: { code: 'dictation_piece_charged' }, secondsLeftToday: 17 }),
      (seconds) => seen.push(seconds),
    );
    expect(seen).toEqual([0, 42, 17]);
  });

  it('ignores answers of other paths and answers that carry no balance', async () => {
    const seen: number[] = [];
    await readDictationSeconds(
      'https://relay.example/v1/me',
      new Response(JSON.stringify({ secondsLeftToday: 12 }), { status: 200 }),
      (seconds) => seen.push(seconds),
    );
    await readDictationSeconds(
      'https://relay.example/v1/dictate',
      new Response('not json', { status: 503 }),
      (seconds) => seen.push(seconds),
    );
    expect(seen).toEqual([]);
  });
});

describe('reading /v1/me again for the dictation seconds', () => {
  it('knows the milliseconds to the next UTC midnight', () => {
    expect(msUntilNextUtcDay('2026-12-12T23:59:30.000Z')).toBe(30_000);
    expect(msUntilNextUtcDay('2026-12-12T00:00:00.000Z')).toBe(24 * 60 * 60 * 1000);
    expect(msUntilNextUtcDay('not a date')).toBe(24 * 60 * 60 * 1000);
  });

  it('reads /v1/me again at the UTC day change while the page stays open', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2026-12-12T23:59:30.000Z'));
    const relay = renderWithMe({ ...meOk, dictation: { enabled: true, secondsLeftToday: 0 } }, () =>
      new Date(Date.now()).toISOString(),
    );
    await flush();
    expect(relay.me).toHaveBeenCalledTimes(1);

    // Half a minute to midnight UTC (half past five in the morning in India), and the timer asks again.
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await flush();
    expect(relay.me).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    await flush();
    expect(relay.me).toHaveBeenCalledTimes(2);
  });

  it('reads /v1/me again when the page becomes visible after more than five minutes hidden', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2026-12-12T10:00:00.000Z'));
    const relay = renderWithMe({ ...meOk, dictation: { enabled: true, secondsLeftToday: 300 } });
    await flush();
    expect(relay.me).toHaveBeenCalledTimes(1);

    setVisibility('hidden');
    fireEvent(document, new Event('visibilitychange'));
    await act(async () => {
      vi.advanceTimersByTime(DICTATION_VISIBILITY_REFRESH_MS - 1_000);
    });
    setVisibility('visible');
    fireEvent(document, new Event('visibilitychange'));
    await flush();
    expect(relay.me).toHaveBeenCalledTimes(1);

    setVisibility('hidden');
    fireEvent(document, new Event('visibilitychange'));
    await act(async () => {
      vi.advanceTimersByTime(DICTATION_VISIBILITY_REFRESH_MS + 1_000);
    });
    setVisibility('visible');
    fireEvent(document, new Event('visibilitychange'));
    await flush();
    expect(relay.me).toHaveBeenCalledTimes(2);
  });
});

describe('personal dictation words and the signed-in account', () => {
  it('tracks the signed-in account and clears its words on sign-out', async () => {
    renderWithMe({ ...meOk, dictation: { enabled: true, secondsLeftToday: 300 } });
    expect(await screen.findByRole('link', { name: 'Back up' })).toBeInTheDocument();
    expect(personalWordsAccount()).toBe('sub-0001');
    saveStoredWords('District Court');
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-0001'))).toBe('District Court');

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await flush();
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-0001'))).toBeNull();
    expect(personalWordsAccount()).toBeNull();
  });

  it('keeps the words when the session ends by expiry, and clears them only on sign-out', async () => {
    const fake = fakeAuth(sessionA);
    const relay: RelayClient = fakeRelay({ ok: true, data: { ...meOk, dictation: { enabled: true, secondsLeftToday: 300 } } });
    render(
      <App
        auth={fake.auth}
        relay={relay}
        openStore={async () => fakeStore().store}
        deviceIdFor={() => DEVICE}
        startSync={fakeStartSync().startSync}
        clientId="test-client-id"
        today={() => '2026-12-12'}
        now={() => NOW}
        newId={() => 'new-1'}
        approval={approvals()}
      />,
    );
    expect(await screen.findByRole('link', { name: 'Back up' })).toBeInTheDocument();
    saveStoredWords('District Court');
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-0001'))).toBe('District Court');

    // session.sub becomes null without a sign-out (token expiry): nothing is read, but the words stay stored.
    act(() => {
      fake.emit(null);
    });
    await flush();
    expect(personalWordsAccount()).toBeNull();
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-0001'))).toBe('District Court');

    // The same account signing in again still has its words.
    act(() => {
      fake.emit(sessionA);
    });
    expect(await screen.findByRole('link', { name: 'Back up' })).toBeInTheDocument();
    expect(personalWordsAccount()).toBe('sub-0001');
    expect(loadStoredWords()).toBe('District Court');

    // A real sign-out clears them.
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await flush();
    expect(window.localStorage.getItem(dictationWordsStorageKey('sub-0001'))).toBeNull();
    expect(personalWordsAccount()).toBeNull();
  });
});
