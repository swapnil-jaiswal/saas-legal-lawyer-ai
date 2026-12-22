import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminApp } from './AdminApp';
import { AdvocateDrawer } from './AdvocateDrawer';
import { PENDING_CHANGE_TEXT } from './adminPending';
import type { AdminClient } from '../contractAdmin';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';

const NOW = Date.UTC(2026, 11, 19, 10, 15);

const overview: AdminOverviewResponse = {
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
    expect(screen.getByText('refreshed 19 Dec 2026, 3:45 pm IST')).toBeInTheDocument();
    expect(screen.getByText('$3.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pause drafting/i })).toBeInTheDocument();
  });

  it('refreshes the overview on Refresh', async () => {
    const c = client();
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('$3.00 of $20.00 this month');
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
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it('pauses after confirm, with an idempotency id, then refreshes', async () => {
    const c = client();
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('$3.00 of $20.00 this month');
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
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: /^audit$/i }));
    expect(await screen.findByRole('heading', { name: 'Audit' })).toBeInTheDocument();
    await waitFor(() => expect(c.audit).toHaveBeenCalledWith({}));
    await userEvent.click(screen.getByRole('button', { name: /older/i }));
    await waitFor(() => expect(c.audit).toHaveBeenCalledWith({ cursor: 'c1' }));
  });

  // Decision (SF3, SOLC PR 46): a pause whose answer was lost keeps its id for the same service and value; a new
  // confirm shows the refresh message instead of minting a new id, and only that failure's own Retry repeats the
  // change with the kept id.
  it('reuses a pause id only for that failure Retry, and shows the refresh message instead of a new id for a new confirm', async () => {
    const c = client();
    const pause = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce(pauseApplied());
    c.pause = pause;
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the relay. Try again.');
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    const firstId = pause.mock.calls[0]![0].idempotencyId;
    expect(pause.mock.calls[1]![0].idempotencyId).toBe(firstId);
    // A fresh confirm for the same service and value mints no new id while the old answer is unknown.
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(PENDING_CHANGE_TEXT);
    expect(pause).toHaveBeenCalledTimes(2);
    // The failure's own Retry still repeats the same change with the kept id.
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(3));
    expect(pause.mock.calls[2]![0].idempotencyId).toBe(firstId);
  });

  it('drops a pending pause id when the overview reloads', async () => {
    const c = client();
    const pause = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce(pauseApplied());
    c.pause = pause;
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    // A successful reload clears the old failure box and its Retry: the old id is gone and Retry sends nothing.
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
    expect(pause).toHaveBeenCalledTimes(1);
    // A fresh confirm after Refresh is a new change with a new id.
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    expect(pause.mock.calls[1]![0].idempotencyId).not.toBe(pause.mock.calls[0]![0].idempotencyId);
  });

  // Decision (SF3, SOLC PR 46): Refresh drops a kept id only after the overview has been read again; a failed
  // refresh leaves the kept id in place, so a new confirm still shows the refresh message.
  it('keeps a kept pause id when Refresh cannot read the overview and drops it after a good read', async () => {
    const pause = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce(pauseApplied());
    const overviewFn = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: overview })
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValue({ ok: true as const, value: overview });
    const c = client({ overview: overviewFn, pause });
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the relay. Try again.');
    const firstId = pause.mock.calls[0]![0].idempotencyId;

    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(overviewFn).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: /^refresh$/i })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    // Decision (item 51): a failed Refresh keeps its own failure notice above the old overview, so the pause
    // message is found by its text beside that notice.
    expect(await screen.findByText(PENDING_CHANGE_TEXT)).toBeInTheDocument();
    expect(pause).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(overviewFn).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole('button', { name: /^refresh$/i })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(2));
    expect(pause.mock.calls[1]![0].idempotencyId).not.toBe(firstId);
  });

  // Decision (AF3, Opus M6): a 429 keeps the id, so a later Retry repeats the same change and cannot apply it twice.
  it('keeps the pause id on a 429', async () => {
    const c = client();
    const pause = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'refused' as const, status: 429, code: 'rate_limited' as const })
      .mockResolvedValueOnce(pauseApplied());
    c.pause = pause;
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('$3.00 of $20.00 this month');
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
      await screen.findByText('$3.00 of $20.00 this month');
      await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
      await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent('cannot generate a safe request id');
      expect(c.pause).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows the alert lines only on the overview view and keeps the named status region mounted', async () => {
    const hot: AdminOverviewResponse = {
      ...overview,
      meters: {
        drafting: { used: 15_000_000, ceiling: 20_000_000 },
        ik: { used: 1_500_000, ceiling: 20_000_000 },
        dictation: { used: 300, ceiling: 12_000 },
      },
    };
    render(<AdminApp client={client({ overview: vi.fn(() => ok(hot)) })} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('$15.00 of $20.00 this month');
    expect(screen.getByText("Drafting has used 75% of this month's limit: $15.00 of $20.00.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^audit$/i }));
    expect(await screen.findByRole('heading', { name: 'Audit' })).toBeInTheDocument();
    const banner = screen.getByRole('status', { name: 'Limit alerts' });
    expect(banner).toHaveTextContent('');
    await userEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.getByRole('status', { name: 'Limit alerts' }))
      .toHaveTextContent("Drafting has used 75% of this month's limit: $15.00 of $20.00.");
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

  // Decision (SF3, SOLC PR 46): the kept id lives in the admin app's memory and reaches the drawer rendered through
  // the advocates slot. Closing and reopening the drawer for the same advocate and values shows the refresh message
  // instead of a new id, and a Refresh drops the kept id once the overview has been read again.
  it('keeps a drawer give-extra id across closing and reopening through the slot until a good Refresh', async () => {
    const row: AdvocateRow = {
      email: 'advocate@example.com',
      bound: true,
      counts: {
        drafts: { used: 3, limit: 5, bonus: 0 },
        summaryReview: { used: 1, limit: 4, bonus: 0 },
        ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
        dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
      },
      refusedBy: { drafting: null, ik: null, dictation: null },
    };
    const previewBonus = vi.fn(() => ok({ before: 5, after: 8, cap: 10, refusedByAfter: null, endsAt: NOW }));
    const giveBonus = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValue({ ok: true as const, value: { result: 'applied' as const, before: 5, after: 8 } });
    const overviewFn = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: { ...overview, advocates: [row] } })
      .mockResolvedValue({ ok: true as const, value: { ...overview, advocates: [row] } });
    let n = 0;
    const newId = vi.fn(() => `id-${++n}`);
    const c = client({ overview: overviewFn, previewBonus, giveBonus });
    const Advocates = ({ rows }: { rows: AdvocateRow[] }) => {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen((was) => !was)}>{open ? 'Close drawer' : 'Open drawer'}</button>
          <AdvocateDrawer
            row={open ? rows[0] ?? null : null}
            client={c}
            onClose={() => setOpen(false)}
            onChanged={() => undefined}
            newId={newId}
          />
        </>
      );
    };
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()}
      renderAdvocates={({ rows }) => <Advocates rows={rows} />} />);
    await screen.findByText('$3.00 of $20.00 this month');

    await userEvent.type(screen.getByLabelText('Extra amount'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText(/Limit with extra: 5 → 8\./)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    expect(newId).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'Close drawer' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Open drawer' }));
    await userEvent.type(screen.getByLabelText('Extra amount'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText(/Limit with extra: 5 → 8\./)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(PENDING_CHANGE_TEXT);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(giveBonus).toHaveBeenCalledTimes(1);
    expect(newId).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'Close drawer' }));
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(overviewFn).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole('button', { name: 'Open drawer' }));
    await userEvent.type(screen.getByLabelText('Extra amount'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText(/Limit with extra: 5 → 8\./)).toBeInTheDocument();
    expect(screen.queryByText(PENDING_CHANGE_TEXT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(2));
    expect(giveBonus).toHaveBeenLastCalledWith({
      email: 'advocate@example.com', kind: 'drafts', amount: 3, idempotencyId: 'id-2',
    });
  });

  // Decision (SG3, SFR-opus N2 and SFR-deepseek item 4): an overview reload caused by another successful
  // change never drops a kept lost id; only Refresh does.
  it('keeps a lost give-extra id across another advocate change and its reload until an explicit Refresh', async () => {
    const P_EMAIL = 'advocate-p' + '@' + 'example.com';
    const Q_EMAIL = 'advocate-q' + '@' + 'example.com';
    const row = (email: string): AdvocateRow => ({
      email,
      bound: true,
      counts: {
        drafts: { used: 3, limit: 5, bonus: 0 },
        summaryReview: { used: 1, limit: 4, bonus: 0 },
        ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
        dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
      },
      refusedBy: { drafting: null, ik: null, dictation: null },
    });
    const rows = [row(P_EMAIL), row(Q_EMAIL)];
    const previewBonus = vi.fn(() => ok({ before: 5, after: 8, cap: 10, refusedByAfter: null, endsAt: NOW }));
    const giveBonus = vi.fn((req: { email: string }) => (
      req.email === P_EMAIL
        ? Promise.resolve({ ok: false as const, kind: 'network' as const })
        : Promise.resolve({ ok: true as const, value: { result: 'applied' as const, before: 5, after: 8 } })
    ));
    const overviewFn = vi.fn(() => ok({ ...overview, advocates: rows }));
    let n = 0;
    const newId = vi.fn(() => `id-${++n}`);
    const c = client({ overview: overviewFn, previewBonus, giveBonus });
    const Advocates = ({ rows: given, reload }: { rows: AdvocateRow[]; reload: () => void }) => {
      const [selected, setSelected] = useState<string | null>(P_EMAIL);
      const selectedRow = selected === null ? null : given.find((r) => r.email === selected) ?? null;
      return (
        <>
          <button type="button" onClick={() => setSelected(P_EMAIL)}>Open P</button>
          <button type="button" onClick={() => setSelected(Q_EMAIL)}>Open Q</button>
          <button type="button" onClick={() => setSelected(null)}>Close slot drawer</button>
          <AdvocateDrawer
            row={selectedRow}
            client={c}
            onClose={() => setSelected(null)}
            onChanged={reload}
            newId={newId}
          />
        </>
      );
    };
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()}
      renderAdvocates={({ rows: given, reload }) => <Advocates rows={given} reload={reload} />} />);
    await screen.findByText('$3.00 of $20.00 this month');

    // P: the answer is lost and its id is kept.
    await userEvent.type(screen.getByLabelText('Extra amount'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry is safe');
    expect(newId).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Close slot drawer' }));

    // Q: a successful grant, whose onChanged reload must not clear P's kept id.
    await userEvent.click(screen.getByRole('button', { name: 'Open Q' }));
    await userEvent.type(screen.getByLabelText('Extra amount'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(overviewFn).toHaveBeenCalledTimes(2));
    expect(giveBonus).toHaveBeenCalledTimes(2);
    expect(newId).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: 'Close slot drawer' }));

    // Reopen P with the same values: still blocked, and no request with a new id.
    await userEvent.click(screen.getByRole('button', { name: 'Open P' }));
    await userEvent.type(screen.getByLabelText('Extra amount'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText(/Limit with extra: 5 → 8\./)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(PENDING_CHANGE_TEXT);
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    expect(giveBonus).toHaveBeenCalledTimes(2);
    expect(newId).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: 'Close slot drawer' }));

    // Refresh reads the overview again and only then allows a new id for P.
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(overviewFn).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByRole('button', { name: /^refresh$/i })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: 'Open P' }));
    await userEvent.type(screen.getByLabelText('Extra amount'), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText(/Limit with extra: 5 → 8\./)).toBeInTheDocument();
    expect(screen.queryByText(PENDING_CHANGE_TEXT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(giveBonus).toHaveBeenCalledTimes(3));
    expect(giveBonus).toHaveBeenLastCalledWith({
      email: P_EMAIL, kind: 'drafts', amount: 3, idempotencyId: 'id-3',
    });
  });

  it('offers no Retry when the pause answer is lost after a Refresh cleared the kept id', async () => {
    const c = client();
    let resolvePause!: (value: unknown) => void;
    const pause = vi.fn(() => new Promise((resolve) => { resolvePause = resolve; }));
    c.pause = pause as unknown as AdminClient['pause'];
    render(<AdminApp client={c} now={() => NOW} onSignOut={vi.fn()} />);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: /pause drafting/i }));
    await userEvent.click(screen.getByRole('button', { name: /yes, pause drafting/i }));
    await waitFor(() => expect(pause).toHaveBeenCalledTimes(1));
    // Refresh while the pause is in flight clears the kept id.
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    resolvePause({ ok: false, kind: 'network' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not reach the relay. Try again.');
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });
});
