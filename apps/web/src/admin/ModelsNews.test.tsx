// M3c: the AI models news part of the admin page. One test per row of the brief's table, plus the strict parser
// and the client call. All model names, ids, dates and numbers are invented.
import { StrictMode, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { AdminModelsListAnswer, AdminModelsResponse } from '@arzi/core/limits';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { parseAdminModelsListAnswer } from '@arzi/core/limits';
import { AdminApp } from './AdminApp';
import { ModelsNews } from './ModelsNews';
import { createAdminLaterClient } from './adminLaterClient';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const EMAIL = 'advocate@example.com';
const CHECKED_AT = Date.UTC(2027, 0, 1, 22, 45); // 2 Jan 2027, 4:15 AM India time
const OFFER = { id: 'model-new-1', displayName: 'Newer Draft Model', line: 'line-a', createdAt: '2027-01-31T20:00:00Z' };

const NEWS = (over: Partial<AdminModelsListAnswer> = {}): AdminModelsListAnswer => ({
  lastGoodAtMs: CHECKED_AT,
  failed: false,
  news: { offered: [], warnings: [] },
  ...over,
});

type Read = (check: boolean) => Promise<AdminCall<AdminModelsListAnswer>>;
const okRead = (value: AdminModelsListAnswer): Read => vi.fn(() => Promise.resolve({ ok: true as const, value }));

const Wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
const wait = () => Promise.resolve();

describe('parseAdminModelsListAnswer', () => {
  it('keeps a good answer and ignores extra keys', () => {
    const answer = NEWS({
      news: {
        offered: [OFFER],
        warnings: [
          { model: 'model-a', kind: 'stops_on', date: '1 Feb 2027' },
          { model: 'model-b', kind: 'date_passed', date: '1 Jan 2027' },
          { model: 'model-c', kind: 'stopped', date: null },
          { model: 'model-d', kind: 'not_listed', date: null },
        ],
      },
    });
    expect(parseAdminModelsListAnswer(answer)).toEqual(answer);
    expect(parseAdminModelsListAnswer({ ...answer, extra: 1 })).toEqual(answer);
  });

  it('refuses an unknown warning kind, a wrong type and a stops_on warning with no date', () => {
    const good = NEWS({ news: { offered: [], warnings: [{ model: 'model-a', kind: 'stopped', date: null }] } });
    expect(parseAdminModelsListAnswer(good)).toEqual(good);
    expect(parseAdminModelsListAnswer({ ...good, failed: 'no' })).toBeNull();
    expect(parseAdminModelsListAnswer({ ...good, lastGoodAtMs: 'soon' })).toBeNull();
    expect(parseAdminModelsListAnswer({ ...good, news: null })).toBeNull();
    expect(parseAdminModelsListAnswer({ ...good, news: { offered: [{ ...OFFER, id: 7 }], warnings: [] } })).toBeNull();
    expect(parseAdminModelsListAnswer({
      ...good, news: { offered: [], warnings: [{ model: 'model-a', kind: 'other', date: null }] },
    })).toBeNull();
    expect(parseAdminModelsListAnswer({
      ...good, news: { offered: [], warnings: [{ model: 'model-a', kind: 'stops_on', date: null }] },
    })).toBeNull();
    expect(parseAdminModelsListAnswer({
      ...good, news: { offered: [], warnings: [{ model: 'model-a', kind: 'stopped', date: 5 }] },
    })).toBeNull();
  });
});

describe('adminLaterClient.modelsList', () => {
  const make = (status: number, body: unknown, onGone = vi.fn()) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch;
    const client = createAdminLaterClient({ relayUrl: 'https://relay.example/', getToken: () => 't-1', fetchImpl, onGone });
    return { client, calls, onGone };
  };

  it('POSTs /v1/admin/models-list with {check} and reads the strict answer', async () => {
    const { client, calls } = make(200, NEWS());
    const answer = await client.modelsList!({ check: false });
    expect(answer).toEqual({ ok: true, value: NEWS() });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://relay.example/v1/admin/models-list');
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ check: false });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer t-1');
  });

  it('a 404 answers gone without calling onGone (an older relay stays signed in)', async () => {
    const { client, onGone } = make(404, { error: { code: 'not_found', message: 'generic' } });
    expect(await client.modelsList!({ check: false })).toEqual({ ok: false, kind: 'gone' });
    expect(onGone).not.toHaveBeenCalled();
  });

  it('an unreadable answer (unknown warning kind) is a failed check', async () => {
    const { client } = make(200, {
      lastGoodAtMs: CHECKED_AT, failed: false,
      news: { offered: [], warnings: [{ model: 'm', kind: 'moved', date: null }] },
    });
    expect(await client.modelsList!({ check: true })).toEqual(
      { ok: false, kind: 'refused', status: 503, code: 'upstream_error' },
    );
  });
});

describe('ModelsNews', () => {
  it('page opens: one request {check: false}, once only also in StrictMode', async () => {
    const read = okRead(NEWS());
    render(<ModelsNews read={read} />, { wrapper: Wrapper });
    await waitFor(() => { expect(read).toHaveBeenCalledTimes(1); });
    await act(wait);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(false);
  });

  it('waiting: the button is off and says Checking...', () => {
    const read: Read = vi.fn(() => new Promise<AdminCall<AdminModelsListAnswer>>(() => undefined));
    render(<ModelsNews read={read} />);
    const button = screen.getByRole('button', { name: 'Checking...' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('shows one offered version with its India date on one line', async () => {
    const read = okRead(NEWS({ news: { offered: [OFFER], warnings: [] } }));
    render(<ModelsNews read={read} />);
    const line = await screen.findByText('New version available: Newer Draft Model (model-new-1), since 1 Feb 2027.');
    expect(line.textContent).toBe('New version available: Newer Draft Model (model-new-1), since 1 Feb 2027.');
  });

  it('shows one line per version when two are offered', async () => {
    const second = { id: 'model-new-2', displayName: 'Fast Draft Model', line: 'line-a', createdAt: '2027-02-01T00:00:00Z' };
    const read = okRead(NEWS({ news: { offered: [OFFER, second], warnings: [] } }));
    render(<ModelsNews read={read} />);
    await screen.findByText('New version available: Newer Draft Model (model-new-1), since 1 Feb 2027.');
    expect(screen.getByText('New version available: Fast Draft Model (model-new-2), since 1 Feb 2027.')).toBeTruthy();
  });

  it('warning stops_on', async () => {
    const read = okRead(NEWS({
      news: { offered: [], warnings: [{ model: 'model-a', kind: 'stops_on', date: '1 Feb 2027' }] },
    }));
    render(<ModelsNews read={read} />);
    expect(await screen.findByText('model-a: this version stops on 1 Feb 2027.')).toBeTruthy();
  });

  it('warning date_passed', async () => {
    const read = okRead(NEWS({
      news: { offered: [], warnings: [{ model: 'model-a', kind: 'date_passed', date: '1 Jan 2027' }] },
    }));
    render(<ModelsNews read={read} />);
    expect(await screen.findByText('model-a: this version stops soon. Its date has passed.')).toBeTruthy();
  });

  it('warning stopped', async () => {
    const read = okRead(NEWS({
      news: { offered: [], warnings: [{ model: 'model-a', kind: 'stopped', date: null }] },
    }));
    render(<ModelsNews read={read} />);
    expect(await screen.findByText('model-a: this version has stopped. Choose another.')).toBeTruthy();
  });

  it('warning not_listed', async () => {
    const read = okRead(NEWS({
      news: { offered: [], warnings: [{ model: 'model-a', kind: 'not_listed', date: null }] },
    }));
    render(<ModelsNews read={read} />);
    expect(await screen.findByText("model-a: this version isn't in the list any more. Please check.")).toBeTruthy();
  });

  it('nothing offered, no warning, a good result exists', async () => {
    const read = okRead(NEWS());
    render(<ModelsNews read={read} />);
    expect(await screen.findByText('No new version. Nothing stops soon.')).toBeTruthy();
    expect(screen.getByText('Last checked: 2 Jan 2027, 4:15 AM')).toBeTruthy();
  });

  it('no good result ever (lastGoodAtMs null), not failed', async () => {
    const read = okRead(NEWS({ lastGoodAtMs: null }));
    render(<ModelsNews read={read} />);
    expect(await screen.findByText('Not checked yet.')).toBeTruthy();
    expect(screen.queryByText(/Last checked/)).toBeNull();
    expect(screen.queryByText('No new version. Nothing stops soon.')).toBeNull();
  });

  it('a good result exists: shows the time in India time', async () => {
    const read = okRead(NEWS({ news: { offered: [OFFER], warnings: [] } }));
    render(<ModelsNews read={read} />);
    expect(await screen.findByText('Last checked: 2 Jan 2027, 4:15 AM')).toBeTruthy();
  });

  it('404 (an older server): the news part is hidden and no failure is shown', async () => {
    const read: Read = vi.fn(() => Promise.resolve({ ok: false as const, kind: 'gone' as const }));
    const { container } = render(<ModelsNews read={read} />);
    await waitFor(() => { expect(read).toHaveBeenCalledTimes(1); });
    await act(wait);
    expect(container.textContent).toBe('');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('The check failed. Nothing was changed.')).toBeNull();
  });

  it('failed flag in the answer: failure line, older news and its time stay', async () => {
    const read = vi.fn<Read>()
      .mockResolvedValueOnce({ ok: true, value: NEWS({ news: { offered: [OFFER], warnings: [] } }) })
      .mockResolvedValueOnce({ ok: true, value: NEWS({ failed: true, news: { offered: [OFFER], warnings: [] } }) });
    render(<ModelsNews read={read} />);
    await screen.findByText('New version available: Newer Draft Model (model-new-1), since 1 Feb 2027.');
    fireEvent.click(screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByText('The check failed. Nothing was changed.')).toBeTruthy();
    expect(screen.getByText('New version available: Newer Draft Model (model-new-1), since 1 Feb 2027.')).toBeTruthy();
    expect(screen.getByText('Last checked: 2 Jan 2027, 4:15 AM')).toBeTruthy();
  });

  it('network error: failure line', async () => {
    const read: Read = vi.fn(() => Promise.resolve({ ok: false as const, kind: 'network' as const }));
    render(<ModelsNews read={read} />);
    expect(await screen.findByText('The check failed. Nothing was changed.')).toBeTruthy();
    expect(screen.queryByText('Not checked yet.')).toBeNull();
  });

  it('503: failure line, older answer stays', async () => {
    const read = vi.fn<Read>()
      .mockResolvedValueOnce({ ok: true, value: NEWS() })
      .mockResolvedValueOnce({ ok: false, kind: 'refused', status: 503, code: 'upstream_error' });
    render(<ModelsNews read={read} />);
    await screen.findByText('No new version. Nothing stops soon.');
    fireEvent.click(screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByText('The check failed. Nothing was changed.')).toBeTruthy();
    expect(screen.getByText('No new version. Nothing stops soon.')).toBeTruthy();
  });

  it('answer not readable: failure line', async () => {
    const read: Read = vi.fn(() => Promise.resolve({ ok: false as const, kind: 'refused' as const, status: 503, code: 'upstream_error' as const }));
    render(<ModelsNews read={read} />);
    expect(await screen.findByText('The check failed. Nothing was changed.')).toBeTruthy();
  });

  it('Check now pressed twice quickly sends one request and sends {check: true}', async () => {
    let release: (value: AdminCall<AdminModelsListAnswer>) => void = () => undefined;
    const pending = new Promise<AdminCall<AdminModelsListAnswer>>((resolve) => { release = resolve; });
    const read = vi.fn<Read>()
      .mockResolvedValueOnce({ ok: true, value: NEWS() })
      .mockImplementationOnce(() => pending);
    render(<ModelsNews read={read} />);
    const button = await screen.findByRole('button', { name: 'Check now' });
    await act(wait);
    fireEvent.click(button);
    const checking = screen.getByRole('button', { name: 'Checking...' }) as HTMLButtonElement;
    expect(checking.disabled).toBe(true);
    fireEvent.click(checking);
    fireEvent.click(checking);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenNthCalledWith(2, true);
    await act(async () => { release({ ok: true, value: NEWS({ news: { offered: [OFFER], warnings: [] } }) }); });
    expect(await screen.findByText('New version available: Newer Draft Model (model-new-1), since 1 Feb 2027.')).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('card closed while a request runs: no error, no update afterwards', async () => {
    let release: (value: AdminCall<AdminModelsListAnswer>) => void = () => undefined;
    const pending = new Promise<AdminCall<AdminModelsListAnswer>>((resolve) => { release = resolve; });
    const read: Read = vi.fn(() => pending);
    const { container, unmount } = render(<ModelsNews read={read} />);
    unmount();
    await act(async () => { release({ ok: false, kind: 'network' }); });
    expect(container.textContent).toBe('');
    expect(screen.queryByText('The check failed. Nothing was changed.')).toBeNull();
  });

  it('the status line is announced with role="status" and warnings are plain text', async () => {
    const read = okRead(NEWS({ news: { offered: [], warnings: [{ model: 'model-a', kind: 'stopped', date: null }] } }));
    render(<ModelsNews read={read} />);
    const status = screen.getByRole('status');
    await waitFor(() => { expect(within(status).getByText('Last checked: 2 Jan 2027, 4:15 AM')).toBeTruthy(); });
    expect(within(status).queryByText(/No new version/)).toBeNull();
    expect(screen.getByText('model-a: this version has stopped. Choose another.')).toBeTruthy();
  });
});

describe('AdminApp with the news part', () => {
  const OVERVIEW: AdminOverviewResponse = {
    refreshedAtMs: NOW,
    meters: {
      drafting: { used: 3_000_000, ceiling: 20_000_000 },
      ik: { used: 1_500_000, ceiling: 20_000_000 },
      dictation: { used: 300, ceiling: 12_000 },
    },
    paused: { drafting: false, ik: false, dictation: false },
    audit: [],
    advocates: [],
  };
  const MODELS: AdminModelsResponse = { month: '2030-01', source: 'settings_file', rows: [], otherModels: [] };
  const client = (): AdminClient => ({
    nonce: vi.fn(), overview: vi.fn(() => Promise.resolve({ ok: true as const, value: OVERVIEW })),
    previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(), allowAdd: vi.fn(), allowRemove: vi.fn(),
    audit: vi.fn(() => Promise.resolve({ ok: true as const, value: { rows: [], next: null } })),
    signOut: vi.fn(() => Promise.resolve()),
  });
  const later = (models: AdminLaterClient['models'], modelsList: AdminLaterClient['modelsList']): AdminLaterClient => ({
    refusals: vi.fn(() => Promise.resolve({ ok: false as const, kind: 'gone' as const })),
    errors: vi.fn(() => Promise.resolve({ ok: true as const, value: { days: [] } })),
    setOverride: vi.fn(), announce: vi.fn(),
    ...(models === undefined ? {} : { models }),
    ...(modelsList === undefined ? {} : { modelsList }),
  });

  it('the models table does not wait for the news part', async () => {
    const models = vi.fn(() => new Promise<AdminCall<AdminModelsResponse>>(() => undefined));
    const modelsList = vi.fn(() => Promise.resolve({ ok: true as const, value: NEWS() }));
    render(<AdminApp client={client()} now={() => NOW} onSignOut={vi.fn()} laterClient={later(models, modelsList)} />);
    expect(await screen.findByText('No new version. Nothing stops soon.')).toBeTruthy();
    expect(screen.getByText('Loading…')).toBeTruthy();
  });

  it('a 404 for the news part hides it, never signs out, and the card stays', async () => {
    const onSignOut = vi.fn();
    const models = vi.fn(() => Promise.resolve({ ok: true as const, value: MODELS }));
    const modelsList = vi.fn(() => Promise.resolve({ ok: false as const, kind: 'gone' as const }));
    render(<AdminApp client={client()} now={() => NOW} onSignOut={onSignOut} laterClient={later(models, modelsList)} />);
    const region = await screen.findByRole('region', { name: 'AI models' });
    await waitFor(() => { expect(within(region).getAllByRole('table').length).toBeGreaterThanOrEqual(1); });
    await waitFor(() => { expect(within(region).queryByRole('button')).toBeNull(); });
    expect(onSignOut).not.toHaveBeenCalled();
    expect(EMAIL).toBe('advocate@example.com');
  });
});
