// S8 wiring: the "Change limit" buttons on the meter cards, the LimitForm under them (worker LE's component is
// mocked here with the agreed props), set-limit calls with one idempotency id per change, and the overview read
// again after a change so the cards show the new limit.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse } from '@arzi/core/apiAdmin';
import type { AdminSetLimitRequest, AdminSetLimitResponse, SharedLimitInfo } from '@arzi/core/apiAdminLimits';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { PENDING_CHANGE_TEXT } from './adminPending';
import { AdminApp } from './AdminApp';

const captured = vi.hoisted(() => ({
  props: null as null | {
    name: string;
    meter: { limit?: SharedLimitInfo };
    reloadKey?: number;
    onSave(value: number | null, aboveOwnerAmount: boolean, retry?: boolean): Promise<unknown>;
    onClose(): void;
  },
  results: [] as unknown[],
}));

vi.mock('./LimitForm', async () => {
  const React = await import('react');
  const button = (label: string, onClick: () => void) => React.createElement('button', { type: 'button', onClick }, label);
  return {
    LimitForm: (props: {
      name: string;
      meter: { limit?: SharedLimitInfo };
      onSave(value: number | null, aboveOwnerAmount: boolean, retry?: boolean): Promise<unknown>;
      onClose(): void;
    }) => {
      captured.props = props;
      const send = (value: number | null, aboveOwnerAmount: boolean, retry?: boolean): void => {
        void props.onSave(value, aboveOwnerAmount, retry).then((result) => { captured.results.push(result); });
      };
      return React.createElement(
        'div',
        { 'data-testid': 'limit-form', 'data-name': props.name },
        button('fake save', () => { send(10_000_000, false); }),
        button('fake default', () => { send(null, false); }),
        button('fake above', () => { send(5_000_000, true); }),
        button('fake over max', () => { send(200_000_000, false); }),
        button('fake retry', () => { send(10_000_000, false, true); }),
        button('fake close', () => { props.onClose(); }),
      );
    },
  };
});

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const UUID = /^[0-9a-f-]{36}$/;

const INFO: SharedLimitInfo = {
  default: 20_000_000, stored: null, min: 3_000_000, max: 100_000_000, ownerAmount: null, microUsdPerRupee: null,
  perAccount: null,
};
const IK_INFO: SharedLimitInfo = {
  default: 20_000_000, stored: null, min: 1_500_000, max: 80_000_000, ownerAmount: 5_000_000, microUsdPerRupee: 12_000,
  perAccount: 5_000_000,
};
const DICT_INFO: SharedLimitInfo = {
  default: 12_000, stored: null, min: 300, max: 48_000, ownerAmount: null, microUsdPerRupee: null, perAccount: 1_800,
};

const overview = (over: Partial<AdminOverviewResponse['meters']> = {}): AdminOverviewResponse => ({
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000, limit: INFO },
    ik: { used: 1_500_000, ceiling: 20_000_000, limit: IK_INFO },
    dictation: { used: 300, ceiling: 12_000, limit: DICT_INFO },
    ...over,
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [],
  advocates: [],
});

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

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

const APPLIED: AdminSetLimitResponse = {
  result: 'applied', before: { value: 20_000_000, stored: false }, after: { value: 10_000_000, stored: true },
};

const makeLater = (over: Partial<AdminLaterClient> = {}): AdminLaterClient => ({
  refusals: vi.fn(),
  errors: vi.fn((): Promise<AdminCall<{ days: [] }>> => ok({ days: [] })),
  setOverride: vi.fn(),
  announce: vi.fn(),
  setLimit: vi.fn((): Promise<AdminCall<AdminSetLimitResponse>> => ok(APPLIED)),
  ...over,
});

const renderApp = (c: AdminClient, l?: AdminLaterClient, onSignOut = vi.fn()) => {
  render(<AdminApp client={c} now={NOW_FN} onSignOut={onSignOut} {...(l === undefined ? {} : { laterClient: l })} />);
  return { onSignOut };
};

beforeEach(() => {
  captured.props = null;
  captured.results.length = 0;
});

describe('AdminApp: shared limits on the meter cards', () => {
  it('opens the form for the card clicked, saves, reads the overview again and the card shows the new limit', async () => {
    const next = overview({
      drafting: { used: 3_000_000, ceiling: 10_000_000, limit: { ...INFO, stored: 10_000_000 } },
    });
    const c = makeClient(overview(), next);
    const setLimit = vi.fn((_req: AdminSetLimitRequest) => ok(APPLIED));
    const l = makeLater({ setLimit });
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('This is the default.');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    const form = screen.getByTestId('limit-form');
    expect(form).toHaveAttribute('data-name', 'drafting');
    expect(captured.props?.meter.limit?.max).toBe(100_000_000);
    await userEvent.click(within(form).getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledTimes(1));
    const req = vi.mocked(setLimit).mock.calls[0]![0] as AdminSetLimitRequest;
    expect(req).toEqual({ limit: 'drafting', value: 10_000_000, idempotencyId: req.idempotencyId });
    expect(req.idempotencyId).toMatch(UUID);
    expect('aboveOwnerAmount' in req).toBe(false);
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('$3.00 of $10.00 this month')).toBeInTheDocument();
    expect(screen.getByTestId('meter-drafting')).toHaveTextContent('Set here on the admin page.');
    await waitFor(() => expect(captured.props?.meter.limit?.stored).toBe(10_000_000));
    await waitFor(() => expect(captured.results).toEqual([{ ok: true }]));
  });

  it('sends "back to the default" as value null with no aboveOwnerAmount key', async () => {
    const c = makeClient();
    const setLimit = vi.fn((_req: AdminSetLimitRequest) => ok(APPLIED));
    const l = makeLater({ setLimit });
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-dictation')).getByRole('button', { name: 'Change limit' }));
    expect(screen.getByTestId('limit-form')).toHaveAttribute('data-name', 'dictation');
    await userEvent.click(screen.getByRole('button', { name: 'fake default' }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledTimes(1));
    const req = vi.mocked(setLimit).mock.calls[0]![0] as AdminSetLimitRequest;
    expect(req).toEqual({ limit: 'dictation', value: null, idempotencyId: req.idempotencyId });
    expect('aboveOwnerAmount' in req).toBe(false);
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
  });

  it('sends aboveOwnerAmount only for an Indian Kanoon value above the owner amount', async () => {
    const c = makeClient();
    const setLimit = vi.fn((_req: AdminSetLimitRequest) => ok(APPLIED));
    const l = makeLater({ setLimit });
    renderApp(c, l);
    await screen.findByText('$1.50 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-ik')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake above' }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledTimes(1));
    const req = vi.mocked(setLimit).mock.calls[0]![0] as AdminSetLimitRequest;
    expect(req).toEqual({ limit: 'ik', value: 5_000_000, aboveOwnerAmount: true, idempotencyId: req.idempotencyId });
    // The same true flag on drafting is never sent: the relay accepts aboveOwnerAmount only for Indian Kanoon.
    await userEvent.click(screen.getByRole('button', { name: 'fake close' }));
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake above' }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledTimes(2));
    const draftReq = vi.mocked(setLimit).mock.calls[1]![0] as AdminSetLimitRequest;
    expect(draftReq).toEqual({ limit: 'drafting', value: 5_000_000, idempotencyId: draftReq.idempotencyId });
    expect('aboveOwnerAmount' in draftReq).toBe(false);
  });

  it('after a network failure Retry repeats the same idempotencyId, and a fresh tap asks for a Refresh instead', async () => {
    const c = makeClient();
    const setLimit = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'network' as const })
      .mockResolvedValueOnce({ ok: true as const, value: APPLIED });
    const l = makeLater({ setLimit });
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(captured.results).toHaveLength(1));
    expect(captured.results[0]).toEqual({ ok: false, message: 'Could not reach the relay. Try again.', retry: true });
    const first = vi.mocked(setLimit).mock.calls[0]![0] as AdminSetLimitRequest;
    // A second plain tap while that answer is unknown sends nothing.
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(captured.results).toHaveLength(2));
    expect(captured.results[1]).toEqual({ ok: false, message: PENDING_CHANGE_TEXT, retry: true });
    expect(setLimit).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'fake retry' }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledTimes(2));
    const second = vi.mocked(setLimit).mock.calls[1]![0] as AdminSetLimitRequest;
    expect(second.idempotencyId).toBe(first.idempotencyId);
    expect(second).toEqual({ limit: 'drafting', value: 10_000_000, idempotencyId: first.idempotencyId });
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
  });

  it('a refusal reads the numbers again: it names the newest used amount, says when they moved, and never guesses', async () => {
    const refused = { ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const };
    const more = overview({ drafting: { used: 12_004_000, ceiling: 20_000_000, limit: { ...INFO, min: 12_004_000 } } });
    const c = makeClient(overview(), more);
    renderApp(c, makeLater({ setLimit: vi.fn(() => Promise.resolve(refused)) }));
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(captured.results).toHaveLength(1));
    expect(captured.results[0]).toEqual({
      ok: false, message: 'That is less than what is already used ($12.01). Choose at least that.', retry: false,
    });
    vi.mocked(c.overview).mockImplementation(() => ok(overview()));
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(captured.results).toHaveLength(2));
    expect(captured.results[1]).toEqual({
      ok: false, message: 'The amount used has just changed. Check the numbers and try again.', retry: false,
    });
    vi.mocked(c.overview).mockImplementation(() => Promise.resolve({ ok: false as const, kind: 'network' as const }));
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(captured.results).toHaveLength(3));
    expect(captured.results[2]).toMatchObject({ ok: false, message: expect.stringContaining('Press Refresh') as unknown });
  });

  // Review B4 / Fable LOW4: a refused re-read overtaken by a newer successful overview still answers with the
  // newest numbers on screen instead of claiming they could not be read.
  it('a superseded re-read after a refusal still uses the latest applied overview', async () => {
    const refused = { ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const };
    let finish: (value: AdminCall<AdminOverviewResponse>) => void = () => undefined;
    const slow = new Promise<AdminCall<AdminOverviewResponse>>((done) => { finish = done; });
    const c = makeClient();
    c.overview = vi.fn()
      .mockReturnValueOnce(ok(overview()))
      .mockReturnValueOnce(slow)
      .mockReturnValueOnce(ok(overview({ drafting: { used: 3_500_000, ceiling: 20_000_000, limit: INFO } })));
    render(
      <AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater({ setLimit: vi.fn(() => Promise.resolve(refused)) })}
        renderAdvocates={({ reload }) => <button type="button" onClick={reload}>reload others</button>} />,
    );
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));

    // A newer reload answers first and is applied; the older re-read is then stale when it returns.
    await userEvent.click(screen.getByRole('button', { name: 'reload others' }));
    expect(await screen.findByText('$3.50 of $20.00 this month')).toBeInTheDocument();
    finish({ ok: true, value: overview() });
    await waitFor(() => expect(captured.results).toHaveLength(1));
    expect(captured.results[0]).toEqual({
      ok: false, message: 'The amount used has just changed. Check the numbers and try again.', retry: false,
    });
  });

  // scan5-31 review: an older failed read ignored because a newer read is in flight returns null, never the old
  // overview: the refusal's re-read must say the newest numbers could not be read instead of judging with old limits.
  it('an older failed re-read while a newer read is in flight says the numbers could not be read', async () => {
    const refused = { ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const };
    let failReRead: (value: AdminCall<AdminOverviewResponse>) => void = () => undefined;
    const reRead = new Promise<AdminCall<AdminOverviewResponse>>((done) => { failReRead = done; });
    let finishNewer: (value: AdminCall<AdminOverviewResponse>) => void = () => undefined;
    const newer = new Promise<AdminCall<AdminOverviewResponse>>((done) => { finishNewer = done; });
    const c = makeClient();
    c.overview = vi.fn()
      .mockReturnValueOnce(ok(overview()))
      .mockReturnValueOnce(reRead)
      .mockReturnValueOnce(newer);
    render(
      <AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={makeLater({ setLimit: vi.fn(() => Promise.resolve(refused)) })}
        renderAdvocates={({ reload }) => <button type="button" onClick={reload}>reload others</button>} />,
    );
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));

    // A newer read starts while the refusal's re-read is still on its way.
    await userEvent.click(screen.getByRole('button', { name: 'reload others' }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(3));

    // The older re-read fails: it is ignored and gives the refusal no numbers at all.
    await act(async () => {
      failReRead({ ok: false, kind: 'network' });
      await reRead;
    });
    await waitFor(() => expect(captured.results).toHaveLength(1));
    expect(captured.results[0]).toEqual({
      ok: false,
      message: 'The change was refused and the newest numbers could not be read. Press Refresh and try again.',
      retry: false,
    });

    // The newer read then answers: the page recovers with its good figures.
    await act(async () => {
      finishNewer({ ok: true, value: overview() });
      await newer;
    });
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();
    expect(captured.results).toHaveLength(1);
  });

  it('a 503 keeps the id for Retry and a 409 above the highest shows the page wording, never the settings name', async () => {
    const c = makeClient();
    const setLimit = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, kind: 'refused' as const, status: 409, code: 'bonus_cap_reached' as const })
      .mockResolvedValueOnce({ ok: false as const, kind: 'refused' as const, status: 503, code: 'internal' as const })
      .mockResolvedValueOnce({ ok: true as const, value: APPLIED });
    const l = makeLater({ setLimit });
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake over max' }));
    await waitFor(() => expect(captured.results).toHaveLength(1));
    expect(captured.results[0]).toEqual({
      ok: false, message: 'That is above the highest allowed ($100.00). The highest is a server setting.', retry: false,
    });
    expect(JSON.stringify(captured.results[0])).not.toContain('LIMITS_JSON');
    // A definite refusal settles the id: the next change mints a fresh one.
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledTimes(2));
    expect(captured.results[1]).toEqual({ ok: false, message: 'The change did not finish. Try again.', retry: true });
    // The 503 answer keeps its id: Retry of that change repeats it.
    await userEvent.click(screen.getByRole('button', { name: 'fake retry' }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledTimes(3));
    expect((vi.mocked(setLimit).mock.calls[2]![0] as AdminSetLimitRequest).idempotencyId)
      .toBe((vi.mocked(setLimit).mock.calls[1]![0] as AdminSetLimitRequest).idempotencyId);
    expect((vi.mocked(setLimit).mock.calls[0]![0] as AdminSetLimitRequest).idempotencyId)
      .not.toBe((vi.mocked(setLimit).mock.calls[1]![0] as AdminSetLimitRequest).idempotencyId);
  });

  it('a 404 on set-limit shows the page is not available and signs out', async () => {
    const c = makeClient();
    const l = makeLater({ setLimit: vi.fn(() => Promise.resolve({ ok: false as const, kind: 'gone' as const })) });
    const { onSignOut } = renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    expect(await screen.findByText('This page is not available.')).toBeInTheDocument();
    expect(onSignOut).toHaveBeenCalled();
  });

  it('hides every Change limit button while the page is busy and shows them again after', async () => {
    const c = makeClient();
    let finish: (value: AdminCall<AdminSetLimitResponse>) => void = () => undefined;
    const setLimit = vi.fn(() => new Promise<AdminCall<AdminSetLimitResponse>>((done) => { finish = done; }));
    const l = makeLater({ setLimit });
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(setLimit).toHaveBeenCalledTimes(1));
    expect(screen.queryAllByRole('button', { name: 'Change limit' })).toHaveLength(0);
    finish({ ok: true, value: APPLIED });
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Change limit' })).toHaveLength(3));
  });

  it('Close hides the form without sending anything', async () => {
    const c = makeClient();
    const l = makeLater();
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-ik')).getByRole('button', { name: 'Change limit' }));
    expect(screen.getByTestId('limit-form')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'fake close' }));
    expect(screen.queryByTestId('limit-form')).toBeNull();
    expect(l.setLimit).not.toHaveBeenCalled();
  });

  it('without the later client the cards are read-only: no Change limit button and no form', async () => {
    const c = makeClient();
    renderApp(c);
    await screen.findByText('$3.00 of $20.00 this month');
    expect(screen.queryAllByRole('button', { name: 'Change limit' })).toHaveLength(0);
    expect(screen.queryByTestId('limit-form')).toBeNull();
  });

  it('a later client built without set-limit leaves the cards read-only too', async () => {
    const c = makeClient();
    const older: AdminLaterClient = {
      refusals: vi.fn(),
      errors: vi.fn((): Promise<AdminCall<{ days: [] }>> => ok({ days: [] })),
      setOverride: vi.fn(),
      announce: vi.fn(),
    };
    renderApp(c, older);
    await screen.findByText('$3.00 of $20.00 this month');
    expect(screen.queryAllByRole('button', { name: 'Change limit' })).toHaveLength(0);
    expect(screen.queryByTestId('limit-form')).toBeNull();
  });

  it('without limit info on the meters (an older relay) no Change limit button shows', async () => {
    const plain = overview();
    const noLimits: AdminOverviewResponse = {
      ...plain,
      meters: {
        drafting: { used: 3_000_000, ceiling: 20_000_000 },
        ik: { used: 1_500_000, ceiling: 20_000_000 },
        dictation: { used: 300, ceiling: 12_000 },
      },
    };
    const c = makeClient(noLimits);
    const l = makeLater();
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    expect(screen.queryAllByRole('button', { name: 'Change limit' })).toHaveLength(0);
  });

  it('closes the form when a reload no longer carries that card\'s limit info', async () => {
    const first = overview();
    const second = overview({ drafting: { used: 3_000_000, ceiling: 20_000_000 } });
    const c = makeClient(first, second);
    const l = makeLater();
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    expect(screen.getByTestId('limit-form')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('limit-form')).toBeNull());
  });

  it('bumps reloadKey only for Refresh, never for a reload after a change', async () => {
    const c = makeClient();
    const setLimit = vi.fn((_req: AdminSetLimitRequest) => ok(APPLIED));
    const l = makeLater({ setLimit });
    renderApp(c, l);
    await screen.findByText('$3.00 of $20.00 this month');
    await userEvent.click(within(screen.getByTestId('meter-drafting')).getByRole('button', { name: 'Change limit' }));
    expect(captured.props?.reloadKey).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'fake save' }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
    // The overview read after the change does not clear a form's failure box and its Retry.
    expect(captured.props?.reloadKey).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(captured.props?.reloadKey).toBe(1));
  });
});
