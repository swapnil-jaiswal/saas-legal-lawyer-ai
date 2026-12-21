// PLAN3 3a: the requests for more list on the admin page. Rows come from moreRequests with the spend figures;
// Renew sends renew-period, Not now sends close-request, each with one idempotency id; the list is read again after
// every act, so a renewed request row is gone. A failed call keeps the question open and shows the reason.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import type { MoreRequestsResponse } from '@arzi/core/limits';
import { AdminApp } from './AdminApp';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const ASKER = ['asker', 'advocate'].join('-') + '@' + 'example.com';
const UUID = /^[0-9a-f-]{36}$/;

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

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

const ERRORS: AdminErrorsResponse = { days: [] };

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const PERIOD: PeriodView = {
  n: 1, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_500_000, settledMicroUsd: 1_400_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
};

const SPEND: AdminSpendResponse = {
  month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
  notSplitMicroUsd: 0, days: [],
  periods: [{
    email: ASKER, period: PERIOD, outsideMicroUsd: 0, averagePerDraftMicroUsd: 450_000,
    draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
  }],
};

const makeClient = (): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(() => ok(OVERVIEW)), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

interface LaterOptions {
  renewPeriod?: (req: unknown) => Promise<AdminCall<unknown>>;
  closeRequest?: (req: unknown) => Promise<AdminCall<unknown>>;
}

const makeLater = (
  rows: Array<{ email: string; askedMs: number; limit: 'hour_dollars' | 'period_drafts' | null; note: string }>,
  o: LaterOptions = {},
) => {
  const moreRequests = vi.fn(() => ok({ rows }));
  const renewPeriod = vi.fn(o.renewPeriod ?? (() => ok({ result: 'applied', before: null, after: PERIOD })));
  const closeRequest = vi.fn(o.closeRequest ?? (() => ok({ result: 'applied', before: 'open', after: 'done' })));
  const later: AdminLaterClient = {
    refusals: vi.fn(), errors: vi.fn(() => ok(ERRORS)), setOverride: vi.fn(), announce: vi.fn(),
    spend: vi.fn(() => ok(SPEND)), moreRequests, renewPeriod: renewPeriod as never, closeRequest: closeRequest as never,
  };
  return { later, moreRequests, renewPeriod, closeRequest };
};

const renderApp = (later: AdminLaterClient) =>
  render(<AdminApp client={makeClient()} now={NOW_FN} onSignOut={vi.fn()} laterClient={later} />);

describe('AdminApp: requests for more', () => {
  it('shows the rows with spend figures, renews one and the row is gone after the list is read again', async () => {
    let open = [{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' }];
    const { later, renewPeriod } = makeLater(open);
    later.moreRequests = vi.fn(() => ok({ rows: open }));
    renderApp(later);

    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    expect(screen.getByText(ASKER)).toBeInTheDocument();
    expect(screen.getByText('Need more drafts')).toBeInTheDocument();
    expect(screen.getByText('2 drafts, $1.50')).toBeInTheDocument();
    // The requests sit directly under the alerts: before the meters, pauses and advocates.
    const requestsSection = screen.getByRole('heading', { name: 'Requests for more (1)' }).closest('section');
    const metersSection = document.querySelector('section[aria-label="Meters and pauses"]');
    expect(requestsSection).not.toBeNull();
    expect(metersSection).not.toBeNull();
    expect(requestsSection!.compareDocumentPosition(metersSection!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const alert = document.querySelector('.admin-banner, [class*="alert"]');
    if (alert !== null) {
      expect(alert.compareDocumentPosition(requestsSection!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Nothing but the requests sits between the alert line and the requests section.
      const main = document.querySelector('.admin-main') as HTMLElement;
      const children = Array.from(main.children);
      const alertAt = children.findIndex((child) => child.contains(alert));
      const requestsAt = children.findIndex((child) => child.contains(requestsSection!));
      expect(requestsAt).toBe(alertAt + 1);
    }

    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    expect(dialog).toHaveTextContent(`Start a new allowance for ${ASKER} with their saved limits? The current one ends now.`);
    renewPeriod.mockImplementationOnce(async () => {
      open = [];
      return { ok: true as const, value: { result: 'applied', before: null, after: PERIOD } };
    });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));

    expect(renewPeriod).toHaveBeenCalledWith({ email: ASKER, idempotencyId: expect.stringMatching(UUID), seenN: 1 });
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Requests for more/ })).toBeNull());
    expect(later.moreRequests).toHaveBeenCalledTimes(2);
  });

  it('says not now: sends close-request and the row goes', async () => {
    let open = [{ email: ASKER, askedMs: NOW - 60_000, limit: null as null, note: 'Note' }];
    const { later, closeRequest } = makeLater(open);
    later.moreRequests = vi.fn(() => ok({ rows: open }));
    renderApp(later);

    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Not now for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm not now for ${ASKER}` });
    closeRequest.mockImplementationOnce(async () => {
      open = [];
      return { ok: true as const, value: { result: 'applied', before: 'open', after: 'done' } };
    });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, not now' }));

    expect(closeRequest).toHaveBeenCalledWith({ email: ASKER, idempotencyId: expect.stringMatching(UUID) });
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Requests for more/ })).toBeNull());
  });

  it('a renewal refused with 409 says the allowance has changed since the page was read', async () => {
    const { later, renewPeriod } = makeLater([{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Note' }], {
      renewPeriod: () => Promise.resolve({ ok: false, kind: 'refused', status: 409, code: 'bonus_cap_reached' }),
    });
    renderApp(later);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    expect(await screen.findByRole('alert'))
      .toHaveTextContent('This allowance has changed since the page was read. Refresh and look again.');
    expect(renewPeriod).toHaveBeenCalledTimes(1);
  });

  it('a failed renew rejects, keeps the question open and shows the reason', async () => {
    const { later } = makeLater([{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Note' }], {
      renewPeriod: () => Promise.resolve({ ok: false, kind: 'refused', status: 500, code: 'internal' }),
    });
    renderApp(later);

    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The change did not go through. Try again.');
    expect(screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` })).toBeInTheDocument();
    expect(screen.getByText(ASKER)).toBeInTheDocument();
  });

  it.each([
    { name: 'a refusal is tried again as a new change', first: { ok: false, kind: 'refused', status: 500, code: 'internal' }, same: false },
    { name: 'a lost answer is tried again under the same id', first: { ok: false, kind: 'network' }, same: true },
  ])('$name, from the question that stayed open', async ({ first, same }) => {
    let calls = 0;
    const { later, renewPeriod } = makeLater([{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Note' }], {
      renewPeriod: () => {
        calls += 1;
        return calls === 1 ? Promise.resolve(first as AdminCall<unknown>)
          : ok({ result: 'applied', before: null, after: PERIOD });
      },
    });
    renderApp(later);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    await screen.findByRole('alert');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));
    await waitFor(() => expect(renewPeriod).toHaveBeenCalledTimes(2));
    const ids = renewPeriod.mock.calls.map((call) => ((call as unknown[])[0] as { idempotencyId: string }).idempotencyId);
    expect(ids[1] === ids[0]).toBe(same);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: `Confirm renew for ${ASKER}` })).toBeNull());
  });

  it('a refused re-read keeps the rows and shows the error', async () => {
    const row = { email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' };
    let open = [row];
    const { later } = makeLater(open);
    later.moreRequests = vi.fn(async (): Promise<AdminCall<{ rows: typeof open }>> => (
      open.length > 0
        ? { ok: true, value: { rows: open } }
        : { ok: false, kind: 'refused', status: 500, code: 'internal' }
    ));
    renderApp(later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();

    open = [];
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(later.moreRequests).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('The change did not go through. Try again.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
  });

  it('a failed spend read says No figures yet, never 0 drafts and $0.00 or dashes, for the requester', async () => {
    const later: AdminLaterClient = {
      refusals: vi.fn(), errors: vi.fn(() => ok(ERRORS)), setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(async (): Promise<AdminCall<AdminSpendResponse>> => ({ ok: false, kind: 'refused', status: 500, code: 'internal' })),
      moreRequests: vi.fn(() => ok({ rows: [{ email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' }] })),
    };
    renderApp(later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    expect(screen.queryByText('0 drafts, $0.00')).toBeNull();
    expect(screen.queryByText('— drafts, —')).toBeNull();
    expect(screen.getByText('No figures yet')).toBeInTheDocument();
  });

  it('shows the limit the advocate named and judges the days end at the clock, not the day count', async () => {
    // endsMs is 10 Jan 2030, before NOW (15 Jan): the days end is reached at the clock even though daysSince is 7.
    const ended: PeriodView = { ...PERIOD, endsMs: Date.UTC(2030, 0, 10) };
    const spend: AdminSpendResponse = {
      ...SPEND,
      periods: [{ ...SPEND.periods[0]!, period: ended }],
    };
    const { later } = makeLater([{ email: ASKER, askedMs: NOW - 60_000, limit: 'hour_dollars', note: 'Need more' }]);
    later.spend = vi.fn(() => ok(spend));
    renderApp(later);

    expect(await screen.findByText('Limit named: Dollars in one hour')).toBeInTheDocument();
    expect(screen.getByText('Days')).toBeInTheDocument();
  });

  it('reads the requests again after a change in the drawer, so a request the relay closed disappears', async () => {
    let open: Array<{ email: string; askedMs: number; limit: null; note: string }> = [
      { email: ASKER, askedMs: NOW - 60_000, limit: null, note: 'Note' },
    ];
    const { later } = makeLater(open);
    later.moreRequests = vi.fn(() => ok({ rows: open }));
    render(
      <AdminApp
        client={makeClient()}
        now={NOW_FN}
        onSignOut={vi.fn()}
        laterClient={later}
        renderAdvocates={({ reload }) => <button type="button" onClick={reload}>Drawer changed</button>}
      />,
    );
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();

    open = []; // the renewal in the drawer closed the request inside the relay
    await userEvent.click(screen.getByRole('button', { name: 'Drawer changed' }));
    await waitFor(() => expect(later.moreRequests).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Requests for more/ })).toBeNull());
  });

  it('sends no spend request when no request is open', async () => {
    const { later, moreRequests } = makeLater([]);
    renderApp(later);
    await screen.findByRole('heading', { name: 'Errors' });
    await waitFor(() => expect(moreRequests).toHaveBeenCalledTimes(1));
    expect(later.spend).not.toHaveBeenCalled();
  });

  it('reads the requests list once, even when the clock prop is a new function on a later render', async () => {
    const { later, moreRequests } = makeLater([]);
    const client = makeClient();
    const view = render(<AdminApp client={client} now={() => NOW} onSignOut={vi.fn()} laterClient={later} />);
    await waitFor(() => expect(moreRequests).toHaveBeenCalledTimes(1));
    // A parent that passes an inline clock makes a new function on every render; the list must not be read again.
    view.rerender(<AdminApp client={client} now={() => NOW + 1} onSignOut={vi.fn()} laterClient={later} />);
    expect(moreRequests).toHaveBeenCalledTimes(1);
  });

  it('shows each unreadable request as one line, and Not now sends close-request like a normal row', async () => {
    let unreadable: string[] = [ASKER];
    const closeRequest = vi.fn(async () => {
      unreadable = [];
      return { ok: true as const, value: { result: 'applied' as const, before: 'open' as const, after: 'done' as const } };
    });
    const later: AdminLaterClient = {
      refusals: vi.fn(), errors: vi.fn(() => ok(ERRORS)), setOverride: vi.fn(), announce: vi.fn(),
      spend: vi.fn(() => ok(SPEND)),
      moreRequests: vi.fn(() => ok({ rows: [], unreadable } as unknown as MoreRequestsResponse)),
      closeRequest: closeRequest as never,
    };
    renderApp(later);
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    expect(screen.getByText(`The request of ${ASKER} could not be read.`)).toBeInTheDocument();
    // Nothing is asked of the figures for a request that could not be read.
    expect(screen.queryByRole('button', { name: `Renew for ${ASKER}` })).toBeNull();
    expect(later.spend).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: `Not now for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm not now for ${ASKER}` });
    expect(dialog).toHaveTextContent(`Say not now to ${ASKER}?`);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, not now' }));
    expect(closeRequest).toHaveBeenCalledWith({ email: ASKER, idempotencyId: expect.stringMatching(UUID) });
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Requests for more/ })).toBeNull());
  });

  it('reads the spend figures only after the requests came, and only when one is open', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { later } = makeLater([]);
    const gated = vi.fn(async () => {
      await gate;
      return { ok: true as const, value: { rows: [{ email: ASKER, askedMs: NOW - 1_000, limit: null, note: 'Open' }] } };
    });
    later.moreRequests = gated;
    renderApp(later);
    await waitFor(() => expect(gated).toHaveBeenCalledTimes(1));
    expect(later.spend).not.toHaveBeenCalled();

    release();
    expect(await screen.findByRole('heading', { name: 'Requests for more (1)' })).toBeInTheDocument();
    expect(later.spend).toHaveBeenCalledTimes(1);
  });

  it('when the last request is renewed, focus moves to the status line, never to the page top', async () => {
    let open = [{ email: ASKER, askedMs: NOW - 60_000, limit: null as null, note: 'Need more drafts' }];
    const { later, renewPeriod } = makeLater(open);
    later.moreRequests = vi.fn(() => ok({ rows: open }));
    renderApp(later);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Renew for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm renew for ${ASKER}` });
    renewPeriod.mockImplementationOnce(async () => {
      open = [];
      return { ok: true as const, value: { result: 'applied', before: null, after: PERIOD } };
    });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, renew' }));

    await waitFor(() => expect(screen.queryByRole('heading', { name: /Requests for more/ })).toBeNull());
    const status = await screen.findByText('No requests for more.');
    await waitFor(() => expect(status).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
    expect(status).toHaveAttribute('role', 'status');
  });

  it('when the last request is declined, focus moves to the status line, never to the page top', async () => {
    let open = [{ email: ASKER, askedMs: NOW - 60_000, limit: null as null, note: 'Need more drafts' }];
    const { later, closeRequest } = makeLater(open);
    later.moreRequests = vi.fn(() => ok({ rows: open }));
    renderApp(later);
    await screen.findByRole('heading', { name: 'Requests for more (1)' });
    await userEvent.click(screen.getByRole('button', { name: `Not now for ${ASKER}` }));
    const dialog = screen.getByRole('dialog', { name: `Confirm not now for ${ASKER}` });
    closeRequest.mockImplementationOnce(async () => {
      open = [];
      return { ok: true as const, value: { result: 'applied', before: 'open', after: 'done' } };
    });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Yes, not now' }));

    await waitFor(() => expect(screen.queryByRole('heading', { name: /Requests for more/ })).toBeNull());
    const status = await screen.findByText('No requests for more.');
    await waitFor(() => expect(status).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
    expect(status).toHaveAttribute('role', 'status');
  });
});
