import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminApp } from './AdminApp';
import type { AdminClient } from '../contractAdmin';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';

const NOW = Date.UTC(2026, 11, 19, 10, 15);

const overview: AdminOverviewResponse = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3, ceiling: 20 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
};

const ok = <T,>(value: T) => Promise.resolve({ ok: true as const, value });

const client = (over: Partial<AdminClient> = {}): AdminClient => ({
  nonce: vi.fn(() => ok({ nonce: 'n', expiresAtMs: NOW + 600_000 })),
  overview: vi.fn(() => ok(overview)),
  previewBonus: vi.fn(),
  giveBonus: vi.fn(),
  pause: vi.fn(() => Promise.resolve({ ok: true as const, value: { result: 'applied' as const, before: false, after: true } })),
  allowAdd: vi.fn(),
  allowRemove: vi.fn(),
  audit: vi.fn(() => Promise.resolve({ ok: true as const, value: { rows: [], next: null } })),
  signOut: vi.fn(() => Promise.resolve()),
  ...over,
});

const pauseApplied = () =>
  Promise.resolve({ ok: true as const, value: { result: 'applied' as const, before: false, after: true } });

describe('AdminApp', () => {
  it('loads the overview and shows the bar, meters and pause switches', async () => {
    render(<AdminApp client={client()} now={() => NOW} onSignOut={vi.fn()} />);
    expect(await screen.findByText('Arzi Admin')).toBeInTheDocument();
    expect(screen.getByText(/refreshed 3:45 pm/)).toBeInTheDocument();
    expect(screen.getByText('3 of 20 drafts this month')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pause drafting/i })).toBeInTheDocument();
  });

  it('refreshes the overview on Refresh', async () => {
    const c = client();
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('3 of 20 drafts this month');
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
  });

  it('says the page is not available and clears the token on any 404', async () => {
    const onSignOut = vi.fn();
    render(<AdminApp client={client({ overview: vi.fn(() => Promise.resolve({ ok: false as const, kind: 'gone' as const })) })}
      now={() => NOW} onSignOut={onSignOut} />);
    expect(await screen.findByText('This page is not available.')).toBeInTheDocument();
    expect(onSignOut).toHaveBeenCalled();
    expect(screen.queryByText('Arzi Admin')).not.toBeInTheDocument();
  });

  it('signs out on the Sign out button', async () => {
    const onSignOut = vi.fn();
    render(<AdminApp client={client()} now={() => NOW} onSignOut={onSignOut} />);
    await screen.findByText('3 of 20 drafts this month');
    await userEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it('pauses after confirm, with an idempotency id, then refreshes', async () => {
    const c = client();
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('3 of 20 drafts this month');
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    await waitFor(() => expect(c.pause).toHaveBeenCalledOnce());
    const req = vi.mocked(c.pause).mock.calls[0]![0];
    expect(req.service).toBe('drafting');
    expect(req.paused).toBe(true);
    expect(req.idempotencyId).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
  });

  it('opens the audit view with the full list and pages with the cursor', async () => {
    const auditRows = [{ id: '2026-12:1', atMs: NOW, by: ('owner' + '@' + 'example.com'), action: 'pause' as const,
      outcome: 'applied' as const, email: null, service: 'ik' as const, kind: null, amount: null, paused: true }];
    const c = client({ audit: vi.fn(() => ok({ rows: auditRows, next: 'c1' })) });
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('3 of 20 drafts this month');
    await userEvent.click(screen.getByRole('button', { name: /^audit$/i }));
    expect(await screen.findByRole('heading', { name: 'Audit' })).toBeInTheDocument();
    await waitFor(() => expect(c.audit).toHaveBeenCalledWith({}));
    await userEvent.click(screen.getByRole('button', { name: /older/i }));
    await waitFor(() => expect(c.audit).toHaveBeenCalledWith({ cursor: 'c1' }));
  });

  // Decision (AF3, Fable M4 and Opus M5): a pause id is reused only by that failure's own Retry; a new confirm
  // mints a new id, and any overview reload drops pending ids.
  it('reuses a pause id only for that failure Retry, and mints a new id for a new confirm', async () => {
    const c = client();
    const pause = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce({ ok: true as const, value: { result: 'applied' as const, before: false, after: true } });
    c.pause = pause;
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('3 of 20 drafts this month');
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the relay. Try again.');
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    const firstId = pause.mock.calls[0]![0].idempotencyId;
    expect(pause.mock.calls[1]![0].idempotencyId).toBe(firstId);
    await waitFor(() => expect(screen.getByRole('button', { name: /retry/i })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(3));
    expect(pause.mock.calls[2]![0].idempotencyId).not.toBe(firstId);
  });

  it('drops a pending pause id when the overview reloads', async () => {
    const c = client();
    const pause = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce(pauseApplied());
    c.pause = pause;
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('3 of 20 drafts this month');
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    expect(pause.mock.calls[1]![0].idempotencyId).not.toBe(pause.mock.calls[0]![0].idempotencyId);
  });

  // Decision (AF3, Opus M6): a 429 keeps the id, so a later Retry repeats the same change and cannot apply it twice.
  it('keeps the pause id on a 429', async () => {
    const c = client();
    const pause = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'refused' as const, status: 429, code: 'rate_limited' as const })
      .mockResolvedValueOnce(pauseApplied());
    c.pause = pause;
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('3 of 20 drafts this month');
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many changes in a short time');
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    expect(pause.mock.calls[1]![0].idempotencyId).toBe(pause.mock.calls[0]![0].idempotencyId);
  });

  // Decision (AF3, Fable L4 and DeepSeek L3): no fixed-UUID fallback; without a secure random id the page refuses.
  it('shows an error instead of a fixed id when the browser cannot make a random id', async () => {
    const c = client();
    vi.stubGlobal('crypto', {});
    try {
      render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
      await screen.findByText('3 of 20 drafts this month');
      await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
      await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent('cannot generate a safe request id');
      expect(c.pause).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hands the advocate rows to the W3 slot', async () => {
    const one = { email: 'advocate@example.com', bound: true, counts: {
      drafts: { used: 1, limit: 10, bonus: 0 }, summaryReview: { used: 0, limit: 15, bonus: 0 },
      ikMicroUsd: { used: 0, limit: 500_000_000, bonus: 0 }, dictationSeconds: { used: 0, limit: 1800, bonus: 0 } },
      refusedBy: { drafting: null, ik: null, dictation: null } };
    const c = client({ overview: vi.fn(() => ok({ ...overview, advocates: [one] })) });
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()}
      renderAdvocates={({ rows }) => <p>rows: {rows.map((r) => r.email).join(', ')}</p>} />);
    expect(await screen.findByText('rows: advocate@example.com')).toBeInTheDocument();
  });
});
