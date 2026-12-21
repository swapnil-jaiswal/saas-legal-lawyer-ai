// Review findings: Retry never mints a new request id, a refused resume says what to do and reloads the overview,
// a stale failure box clears on a successful reload, and the alert status region is mounted from the first render.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ErrorCode } from '@arzi/core/api';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminPauseAllResponse } from '@arzi/core/apiAdminLater';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;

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

const RESUMABLE: AdminOverviewResponse = {
  ...OVERVIEW,
  paused: { drafting: true, ik: true, dictation: true },
  pausedAll: true,
};

const ok = <T,>(value: T): Promise<AdminCall<T>> => Promise.resolve({ ok: true as const, value });
const refused = (status: number, code: ErrorCode): Promise<AdminCall<never>> =>
  Promise.resolve({ ok: false as const, kind: 'refused' as const, status, code });

const makeClient = (first: AdminOverviewResponse = OVERVIEW): AdminClient => ({
  nonce: vi.fn(),
  overview: vi.fn(() => ok(first)),
  previewBonus: vi.fn(),
  giveBonus: vi.fn(),
  pause: vi.fn(),
  allowAdd: vi.fn(),
  allowRemove: vi.fn(),
  audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

const makeLater = (over: Partial<AdminLaterClient> = {}): AdminLaterClient => ({
  refusals: vi.fn(),
  errors: vi.fn((): Promise<AdminCall<{ days: [] }>> => ok({ days: [] })),
  setOverride: vi.fn(),
  announce: vi.fn(),
  pauseAll: vi.fn((): Promise<AdminCall<AdminPauseAllResponse>> =>
    ok({ result: 'applied', before: OVERVIEW.paused, after: { drafting: true, ik: true, dictation: true } })),
  ...over,
});

describe('AdminApp review fixes', () => {
  it('a refused resume says nothing is there to put back and reads the overview again', async () => {
    const c = makeClient(RESUMABLE);
    const pauseAll = vi.fn(() => refused(400, 'bad_request'));
    const l = makeLater({ pauseAll });
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Resume as before' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, resume as before' }));
    expect(await screen.findByRole('alert'))
      .toHaveTextContent('Nothing to put back. Use the three switches one by one.');
    expect(pauseAll).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
  });

  it('Retry after a settled refusal sends nothing and asks for a Refresh; a reload clears the failure box', async () => {
    const c = makeClient();
    const pauseAll = vi.fn(() => refused(400, 'bad_request'));
    const l = makeLater({ pauseAll });
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause all AI' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, pause all AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The change did not go through.');
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    const before = vi.mocked(pauseAll).mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh before trying again.');
    expect(pauseAll).toHaveBeenCalledTimes(before);
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('a single switch retry with no kept id sends nothing', async () => {
    const c = makeClient();
    const pause = vi.fn(() => refused(400, 'bad_request'));
    const l = makeLater();
    const withPause = { ...c, pause } as AdminClient;
    render(<AdminApp client={withPause} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause drafting' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, pause drafting' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    const before = vi.mocked(pause).mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Refresh before trying again.');
    expect(pause).toHaveBeenCalledTimes(before);
  });

  it('mounts the alert status region from the first render, while the overview loads', async () => {
    let answer: (value: AdminCall<AdminOverviewResponse>) => void = () => undefined;
    const c = makeClient();
    c.overview = vi.fn(() => new Promise<AdminCall<AdminOverviewResponse>>((done) => { answer = done; }));
    const { container } = render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater()} />);
    const banner = container.querySelector('.admin-alert');
    expect(banner).not.toBeNull();
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner?.textContent).toBe('');
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    answer({ ok: true, value: OVERVIEW });
    await screen.findByText('$3.00 of $20.00 this month');
    fireEvent(window, new Event('noop'));
  });
});
