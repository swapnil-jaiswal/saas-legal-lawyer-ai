// PR 2a wiring: the alert banner sits under the last-actions strip and above the meters; "Pause all AI" /
// "Resume as before" sits before the three pause switches (worker MD's components are mocked here with the agreed
// props). One idempotency id per change, kept only while its answer is unknown, and the overview is read again
// after every applied change.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminMeters, AdminOverviewResponse, PauseFlags } from '@arzi/core/apiAdmin';
import type { AdminPauseAllRequest, AdminPauseAllResponse } from '@arzi/core/apiAdminLater';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { PENDING_CHANGE_TEXT } from './adminPending';
import { AdminApp } from './AdminApp';

const captured = vi.hoisted(() => ({
  banner: null as null | { meters: AdminMeters },
  pauseAll: null as null | {
    paused: PauseFlags;
    pausedAll: boolean;
    onPauseAll(paused: boolean, retry?: boolean): Promise<unknown>;
  },
  results: [] as unknown[],
}));

vi.mock('./AlertBanner', async () => {
  const React = await import('react');
  return {
    AlertBanner: (props: { meters: AdminMeters }) => {
      captured.banner = props;
      return React.createElement('div', { 'data-testid': 'alert-banner' }, 'fake banner');
    },
  };
});

vi.mock('./PauseAll', async () => {
  const React = await import('react');
  const button = (label: string, onClick: () => void) =>
    React.createElement('button', { type: 'button', onClick }, label);
  return {
    PauseAll: (props: {
      paused: PauseFlags;
      pausedAll: boolean;
      onPauseAll(paused: boolean, retry?: boolean): Promise<unknown>;
    }) => {
      captured.pauseAll = props;
      const send = (paused: boolean, retry?: boolean): void => {
        void props.onPauseAll(paused, retry).then((result) => { captured.results.push(result); });
      };
      return React.createElement(
        'div',
        { 'data-testid': 'pause-all', 'data-paused-all': String(props.pausedAll) },
        button('fake pause all', () => { send(true); }),
        button('fake resume', () => { send(false); }),
        button('fake retry', () => { send(true, true); }),
      );
    },
  };
});

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const UUID = /^[0-9a-f-]{36}$/;

const METERS: AdminMeters = {
  drafting: { used: 3_000_000, ceiling: 20_000_000 },
  ik: { used: 1_500_000, ceiling: 20_000_000 },
  dictation: { used: 300, ceiling: 12_000 },
};

const overview = (o: Partial<AdminOverviewResponse> = {}): AdminOverviewResponse => ({
  refreshedAtMs: NOW,
  meters: METERS,
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
  ...o,
});

const ok = <T,>(value: T): Promise<AdminCall<T>> => Promise.resolve({ ok: true as const, value });

const makeClient = (first: AdminOverviewResponse = overview(), second: AdminOverviewResponse = first): AdminClient => {
  let calls = 0;
  return {
    nonce: vi.fn(),
    overview: vi.fn(() => {
      calls += 1;
      return ok(calls === 1 ? first : second);
    }),
    previewBonus: vi.fn(),
    giveBonus: vi.fn(),
    pause: vi.fn(),
    allowAdd: vi.fn(),
    allowRemove: vi.fn(),
    audit: vi.fn(() => ok({ rows: [], next: null })),
    signOut: vi.fn(() => Promise.resolve()),
  };
};

const APPLIED: AdminPauseAllResponse = {
  result: 'applied',
  before: { drafting: false, ik: true, dictation: false },
  after: { drafting: true, ik: true, dictation: true },
};

const makeLater = (over: Partial<AdminLaterClient> = {}): AdminLaterClient => ({
  refusals: vi.fn(),
  errors: vi.fn((): Promise<AdminCall<{ days: [] }>> => ok({ days: [] })),
  setOverride: vi.fn(),
  announce: vi.fn(),
  pauseAll: vi.fn((): Promise<AdminCall<AdminPauseAllResponse>> => ok(APPLIED)),
  ...over,
});

const renderApp = (c: AdminClient, l?: AdminLaterClient, onSignOut = vi.fn()) => {
  render(<AdminApp client={c} now={NOW_FN} onSignOut={onSignOut} {...(l === undefined ? {} : { laterClient: l })} />);
  return { onSignOut };
};

beforeEach(() => {
  captured.banner = null;
  captured.pauseAll = null;
  captured.results.length = 0;
});

describe('AdminApp: alert banner and pause all', () => {
  it('puts the banner right under the last-actions strip and above the meters, given the overview meters', async () => {
    const c = makeClient();
    const l = makeLater();
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    const banner = screen.getByTestId('alert-banner');
    const strip = screen.getByRole('region', { name: 'Last actions' });
    const meters = screen.getByRole('region', { name: 'Meters and pauses' });
    expect(captured.banner?.meters).toEqual(METERS);
    // Banner after the strip: the strip precedes it in document order.
    expect(strip.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // Banner before the meters: the banner precedes the meters section.
    expect(banner.compareDocumentPosition(meters) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it('shows the banner even without a later client (it is pure from the meters)', async () => {
    const c = makeClient();
    renderApp(c);
    await screen.findByText('$3.00 of $20.00 this month');
    expect(screen.getByTestId('alert-banner')).toBeInTheDocument();
    expect(captured.banner?.meters).toEqual(METERS);
  });

  it('puts Pause all before the three pause switches, with the paused flags and pausedAll', async () => {
    const pausedAll = overview({
      paused: { drafting: true, ik: true, dictation: true },
      pausedAll: true,
    });
    const c = makeClient(pausedAll);
    renderApp(c, makeLater());
    await screen.findByText('$3.00 of $20.00 this month');
    const pauseAll = screen.getByTestId('pause-all');
    const pauseIk = screen.getByRole('button', { name: /indian kanoon/i });
    expect(captured.pauseAll?.paused).toEqual({ drafting: true, ik: true, dictation: true });
    expect(captured.pauseAll?.pausedAll).toBe(true);
    expect(pauseAll.compareDocumentPosition(pauseIk) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it('reads pausedAll as false when the overview does not carry it', async () => {
    const c = makeClient();
    renderApp(c, makeLater());
    await screen.findByText('$3.00 of $20.00 this month');
    expect(captured.pauseAll?.pausedAll).toBe(false);
  });

  it('pauses all with one id, reads the overview again and the switches show it', async () => {
    const next = overview({
      paused: { drafting: true, ik: true, dictation: true },
      pausedAll: true,
    });
    const c = makeClient(overview(), next);
    const pauseAll = vi.fn((_req: AdminPauseAllRequest) => ok(APPLIED));
    const l = makeLater({ pauseAll });
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: 'fake pause all' }));
    await waitFor(() => expect(pauseAll).toHaveBeenCalledTimes(1));
    const req = vi.mocked(pauseAll).mock.calls[0]![0] as AdminPauseAllRequest;
    expect(req).toEqual({ paused: true, idempotencyId: req.idempotencyId });
    expect(req.idempotencyId).toMatch(UUID);
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(captured.pauseAll?.pausedAll).toBe(true));
    expect(captured.pauseAll?.paused).toEqual({ drafting: true, ik: true, dictation: true });
    await waitFor(() => expect(captured.results).toEqual([{ ok: true }]));
  });

  it('resumes as before with paused false', async () => {
    const pausedAll = overview({
      paused: { drafting: true, ik: true, dictation: true },
      pausedAll: true,
    });
    const c = makeClient(pausedAll);
    const pauseAll = vi.fn((_req: AdminPauseAllRequest) => ok(APPLIED));
    renderApp(c, makeLater({ pauseAll }));
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: 'fake resume' }));
    await waitFor(() => expect(pauseAll).toHaveBeenCalledTimes(1));
    const req = vi.mocked(pauseAll).mock.calls[0]![0] as AdminPauseAllRequest;
    expect(req).toEqual({ paused: false, idempotencyId: req.idempotencyId });
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
  });

  it('after a network failure Retry repeats the same id, and a fresh tap asks for a Refresh instead', async () => {
    const c = makeClient();
    const pauseAll = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce({ ok: true as const, value: APPLIED });
    renderApp(c, makeLater({ pauseAll }));
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: 'fake pause all' }));
    await waitFor(() => expect(captured.results).toHaveLength(1));
    expect(captured.results[0]).toEqual({ ok: false, message: 'Could not reach the relay. Try again.', retry: true });
    const first = vi.mocked(pauseAll).mock.calls[0]![0] as AdminPauseAllRequest;
    await userEvent.click(screen.getByRole('button', { name: 'fake pause all' }));
    await waitFor(() => expect(captured.results).toHaveLength(2));
    expect(captured.results[1]).toEqual({ ok: false, message: PENDING_CHANGE_TEXT, retry: true });
    expect(pauseAll).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'fake retry' }));
    await waitFor(() => expect(pauseAll).toHaveBeenCalledTimes(2));
    const second = vi.mocked(pauseAll).mock.calls[1]![0] as AdminPauseAllRequest;
    expect(second).toEqual({ paused: true, idempotencyId: first.idempotencyId });
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
  });

  it('keeps the id on a 503 and lets it go on a 409', async () => {
    const c = makeClient();
    const pauseAll = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'refused' as const, status: 503, code: 'internal' as const })
      .mockResolvedValueOnce({ ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const })
      .mockResolvedValueOnce({ ok: true as const, value: APPLIED });
    renderApp(c, makeLater({ pauseAll }));
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: 'fake pause all' }));
    await waitFor(() => expect(captured.results).toHaveLength(1));
    expect(captured.results[0]).toEqual({ ok: false, message: 'The change did not go through. Try again.', retry: true });
    // The 503 answer kept the id: Retry of that change repeats it.
    await userEvent.click(screen.getByRole('button', { name: 'fake retry' }));
    await waitFor(() => expect(pauseAll).toHaveBeenCalledTimes(2));
    expect((vi.mocked(pauseAll).mock.calls[1]![0] as AdminPauseAllRequest).idempotencyId)
      .toBe((vi.mocked(pauseAll).mock.calls[0]![0] as AdminPauseAllRequest).idempotencyId);
    await waitFor(() => expect(captured.results).toHaveLength(2));
    // The 409 is a definite answer: the next change mints a fresh id.
    await userEvent.click(screen.getByRole('button', { name: 'fake pause all' }));
    await waitFor(() => expect(pauseAll).toHaveBeenCalledTimes(3));
    expect((vi.mocked(pauseAll).mock.calls[2]![0] as AdminPauseAllRequest).idempotencyId)
      .not.toBe((vi.mocked(pauseAll).mock.calls[0]![0] as AdminPauseAllRequest).idempotencyId);
  });

  it('a 404 on pause-all shows the page is not available and signs out', async () => {
    const c = makeClient();
    const l = makeLater({ pauseAll: vi.fn(() => Promise.resolve({ ok: false as const, kind: 'gone' as const })) });
    const { onSignOut } = renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(screen.getByRole('button', { name: 'fake pause all' }));
    expect(await screen.findByText('This page is not available.')).toBeInTheDocument();
    expect(onSignOut).toHaveBeenCalled();
  });

  it('renders no Pause all button without a later client, or one built without pause-all', async () => {
    const c = makeClient();
    renderApp(c);
    await screen.findByText('$3.00 of $20.00 this month');
    expect(screen.queryByTestId('pause-all')).toBeNull();
    const older: AdminLaterClient = {
      refusals: vi.fn(),
      errors: vi.fn((): Promise<AdminCall<{ days: [] }>> => ok({ days: [] })),
      setOverride: vi.fn(),
      announce: vi.fn(),
    };
    const view = render(
      <AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={older} />,
    );
    await screen.findByText('$3.00 of $20.00 this month');
    expect(screen.queryByTestId('pause-all')).toBeNull();
    view.unmount();
  });
});
