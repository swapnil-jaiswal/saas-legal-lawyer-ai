// AL-5 wiring tests: AdminApp's Errors and Announcement sections, the drawer's later block and main.tsx passing the
// later client. The v1 tests (AdminApp.test.tsx, AdvocateDrawer.test.tsx, main.test.tsx) stand unchanged.
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type {
  AdminAnnounceRequest, AdminAnnounceResponse, AdminErrorsResponse, AdminRefusalsResponse, AdminSetOverrideResponse,
} from '@arzi/core/apiAdminLater';
import type { AdminCall, AdminAppProps, AdminClient } from '../contractAdmin';
import type { AdminAppLaterProps, AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';
import { AdvocateDrawer } from './AdvocateDrawer';
import { ADMIN_SIGNIN_KEY } from './adminSignIn';
import { AdminAdvocates, AdminRoot, createAdminPage } from './main';

const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const EMAIL = 'advocate@example.com';
const ID = '0f0e0d0c-0b0a-4908-8706-050403020100';
const CONFIG = { relayUrl: 'https://relay.example', clientId: 'admin-client.apps.example.com' };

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

const ROW: AdvocateRow = {
  email: EMAIL,
  bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
};

const ERRORS: AdminErrorsResponse = {
  days: [
    { day: '2030-01-15', counts: { internal: 2 } },
    { day: '2030-01-14', counts: { quota_exceeded: 5 } },
  ],
};

const ANNOUNCED_UNTIL = Date.UTC(2030, 0, 16, 18, 29, 59, 999);
const ANNOUNCED_TEXT = 'Office closed on Monday.';
const NEW_TEXT = 'Court holiday on Friday.';
const NEW_UNTIL = Date.UTC(2030, 0, 20, 18, 29, 59, 999);
const ERRORS_ANNOUNCED: AdminErrorsResponse = {
  days: ERRORS.days,
  announcement: { text: ANNOUNCED_TEXT, until: ANNOUNCED_UNTIL },
};
const errorsAnnounced = (): Promise<AdminCall<AdminErrorsResponse>> => ok(ERRORS_ANNOUNCED);
const appliedAnnounce = (_req: AdminAnnounceRequest): Promise<AdminCall<AdminAnnounceResponse>> =>
  ok({ result: 'applied' as const, before: ANNOUNCED_TEXT, after: NEW_TEXT });
const repeatedAnnounce = (_req: AdminAnnounceRequest): Promise<AdminCall<AdminAnnounceResponse>> =>
  ok({ result: 'repeat' as const, before: ANNOUNCED_TEXT, after: NEW_TEXT });

const REFUSALS: AdminRefusalsResponse = {
  email: EMAIL,
  days: [
    { day: '2030-01-15', counts: { quota_exceeded: 3 } },
    { day: '2030-01-12', counts: { service_paused: 1, ik_cap_reached: 2 } },
  ],
  override: { draftsPerMonth: 20 },
  base: { draftsPerMonth: 10, summaryReviewPerMonth: 15, ikSpendCapMicroUsdPerAccount: 2_000_000,
    secondsPerDayPerAccount: 600 },
  overrideMaxFactor: 4,
  overrideAccountsMax: 25,
};

const REFUSALS_6_3: AdminRefusalsResponse = { ...REFUSALS, overrideMaxFactor: 6, overrideAccountsMax: 3 };

const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

const makeClient = (over: Partial<AdminClient> = {}): AdminClient => ({
  nonce: vi.fn(),
  overview: vi.fn(() => ok(OVERVIEW)),
  previewBonus: vi.fn(),
  giveBonus: vi.fn(),
  pause: vi.fn(),
  allowAdd: vi.fn(),
  allowRemove: vi.fn(),
  audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
  ...over,
});

const makeLater = (over: Partial<AdminLaterClient> = {}): AdminLaterClient => ({
  refusals: vi.fn((): Promise<AdminCall<AdminRefusalsResponse>> => ok(REFUSALS)),
  errors: vi.fn((): Promise<AdminCall<AdminErrorsResponse>> => ok(ERRORS)),
  setOverride: vi.fn((): Promise<AdminCall<AdminSetOverrideResponse>> =>
    ok({ result: 'applied' as const, before: {}, after: {} })),
  announce: vi.fn((): Promise<AdminCall<AdminAnnounceResponse>> =>
    ok({ result: 'applied' as const, before: '', after: '' })),
  ...over,
});

describe('AdminApp: later sections', () => {
  it('with the later client loads errors on mount and Refresh, and shows the Announcement form', async () => {
    const c = makeClient();
    const l = makeLater();
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    expect(await screen.findByRole('heading', { name: 'Errors' })).toBeInTheDocument();
    expect(await screen.findByText('internal × 2')).toBeInTheDocument();
    expect(screen.getByText('15 Jan 2030')).toBeInTheDocument();
    expect(screen.getByText('quota_exceeded × 5')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Announcement' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Announcement' })).toHaveAttribute('maxLength', '200');
    await waitFor(() => expect(l.errors).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(l.errors).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(c.overview).toHaveBeenCalledTimes(2));
  });

  it('opens the announcement editor with the stored text and end date from the errors read, with no extra request', async () => {
    const c = makeClient();
    const l = makeLater({ errors: vi.fn((): Promise<AdminCall<AdminErrorsResponse>> => ok(ERRORS_ANNOUNCED)) });
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    const input = await screen.findByRole('textbox', { name: 'Announcement' });
    await waitFor(() => expect(input).toHaveValue('Office closed on Monday.'));
    expect(screen.getByLabelText('Show until')).toHaveValue('2030-01-16');
    expect(screen.getByText(/Shown until 16 Jan 2030/)).toBeInTheDocument();
    expect(screen.queryByText('No announcement set')).toBeNull();
    expect(l.errors).toHaveBeenCalledTimes(1);
    expect(l.refusals).not.toHaveBeenCalled();
  });

  it('keeps the announcement editor closed while the errors read is pending, and after it fails until Try again works', async () => {
    const c = makeClient();
    let answer: (value: AdminCall<AdminErrorsResponse>) => void = () => undefined;
    const errors = vi.fn()
      .mockImplementationOnce((): Promise<AdminCall<AdminErrorsResponse>> => new Promise((done) => { answer = done; }))
      .mockImplementationOnce((): Promise<AdminCall<AdminErrorsResponse>> => ok(ERRORS_ANNOUNCED));
    const l = makeLater({ errors });
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    expect(await screen.findByText('Reading the current announcement…')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Announcement' })).toBeNull();
    answer({ ok: false, kind: 'refused', status: 503, code: 'internal' });
    expect(await screen.findByText(/The current announcement could not be read/)).toBeInTheDocument();
    // The 503 refused answer goes through codeMessage: its server-failure line shows under Errors.
    expect(screen.getByText('The change did not go through. Try again.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Announcement' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Set' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    const input = await screen.findByRole('textbox', { name: 'Announcement' });
    await waitFor(() => expect(input).toHaveValue('Office closed on Monday.'));
  });

  it('after Set, Audit then Back the editor shows the new text and end date (AH L1)', async () => {
    const c = makeClient();
    const announce = vi.fn(appliedAnnounce);
    const l = makeLater({ errors: vi.fn(errorsAnnounced), announce });
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    const input = await screen.findByRole('textbox', { name: 'Announcement' });
    await waitFor(() => expect(input).toHaveValue(ANNOUNCED_TEXT));
    expect(screen.getByLabelText('Show until')).toHaveValue('2030-01-16');
    fireEvent.change(input, { target: { value: NEW_TEXT } });
    fireEvent.change(screen.getByLabelText('Show until'), { target: { value: '2030-01-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
    expect(announce.mock.calls[0]?.[0]).toMatchObject({ text: NEW_TEXT, until: NEW_UNTIL });
    await userEvent.click(screen.getByRole('button', { name: 'Audit' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Back' }));
    const reopened = await screen.findByRole('textbox', { name: 'Announcement' });
    expect(reopened).toHaveValue(NEW_TEXT);
    expect(screen.getByLabelText('Show until')).toHaveValue('2030-01-20');
    expect(screen.getByText(/Shown until 20 Jan 2030/)).toBeInTheDocument();
    expect(screen.queryByText('Current: Office closed on Monday.')).toBeNull();
  });

  it('a repeated announce answer reads the stored announcement again instead of trusting its old text (RV L3)', async () => {
    const c = makeClient();
    const announce = vi.fn(repeatedAnnounce);
    const STORED = 'Stored by the latest change.';
    const errors = vi.fn(errorsAnnounced)
      .mockImplementationOnce(errorsAnnounced)
      .mockImplementationOnce(async () => {
        const first = await errorsAnnounced();
        return first.ok ? { ...first, value: { ...first.value, announcement: { text: STORED } } } : first;
      });
    const l = makeLater({ errors, announce });
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    const input = await screen.findByRole('textbox', { name: 'Announcement' });
    await waitFor(() => expect(input).toHaveValue(ANNOUNCED_TEXT));
    fireEvent.change(input, { target: { value: NEW_TEXT } });
    fireEvent.click(screen.getByRole('button', { name: 'Set' }));
    await waitFor(() => expect(announce).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(errors).toHaveBeenCalledTimes(2));
    await userEvent.click(screen.getByRole('button', { name: 'Audit' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Back' }));
    const reopened = await screen.findByRole('textbox', { name: 'Announcement' });
    await waitFor(() => expect(reopened).toHaveValue(STORED));
  });

  // Review B5: an older errors/announcement answer must not overwrite a newer one.
  it('an older errors answer arriving late does not overwrite the newer errors and announcement', async () => {
    const c = makeClient();
    let answerFirst: (value: AdminCall<AdminErrorsResponse>) => void = () => undefined;
    let answerSecond: (value: AdminCall<AdminErrorsResponse>) => void = () => undefined;
    const errors = vi.fn()
      .mockImplementationOnce((): Promise<AdminCall<AdminErrorsResponse>> => new Promise((done) => { answerFirst = done; }))
      .mockImplementationOnce((): Promise<AdminCall<AdminErrorsResponse>> => new Promise((done) => { answerSecond = done; }));
    const l = makeLater({ errors });
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} laterClient={l} />);
    expect(await screen.findByText('Reading the current announcement…')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^refresh$/i }));
    await waitFor(() => expect(errors).toHaveBeenCalledTimes(2));

    await act(async () => {
      answerSecond({ ok: true, value: { days: [{ day: '2030-01-15', counts: { internal: 7 } }],
        announcement: { text: NEW_TEXT } } });
    });
    expect(await screen.findByText('internal × 7')).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: 'Announcement' })).toHaveValue(NEW_TEXT);

    await act(async () => {
      answerFirst({ ok: true, value: ERRORS_ANNOUNCED });
    });
    await waitFor(() => expect(screen.queryByText('internal × 2')).toBeNull());
    expect(screen.getByText('internal × 7')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Announcement' })).toHaveValue(NEW_TEXT);
    expect(screen.queryByText(ANNOUNCED_TEXT)).toBeNull();
  });

  it('without the later client renders no Errors section, no Announcement form and asks for nothing', async () => {
    const c = makeClient();
    render(<AdminApp client={c} now={NOW_FN} onSignOut={vi.fn()} />);
    expect(await screen.findByText('$3.00 of $20.00 this month')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Errors' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Announcement' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Announcement' })).toBeNull();
  });
});

describe('AdvocateDrawer: later block', () => {
  it('reads refusals when opened and saves an override, reloading after', async () => {
    const c = makeClient();
    const l = makeLater();
    const onChanged = vi.fn();
    const newId = vi.fn(() => ID);
    render(
      <AdvocateDrawer row={ROW} client={c} onClose={vi.fn()} onChanged={onChanged} newId={newId} laterClient={l} />,
    );
    expect(await screen.findByRole('heading', { name: 'Refusals' })).toBeInTheDocument();
    expect(l.refusals).toHaveBeenCalledWith({ email: EMAIL });
    expect(screen.getByText(/quota_exceeded × 3/)).toBeInTheDocument();
    expect(screen.getByText('15 Jan 2030')).toBeInTheDocument();
    const drafts = screen.getByLabelText('Drafts a month');
    expect(drafts).toHaveValue('20');
    expect(drafts).toHaveAttribute('placeholder', '10');
    fireEvent.change(drafts, { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(l.setOverride).not.toHaveBeenCalled();
    expect(screen.getByText('Drafts a month: 20 → 25')).toBeInTheDocument();
    const confirm = within(screen.getByRole('dialog', { name: 'Confirm override' }));
    fireEvent.click(confirm.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(l.setOverride).toHaveBeenCalledWith({
      email: EMAIL, override: { draftsPerMonth: 25 }, idempotencyId: ID,
    }));
    await waitFor(() => expect(l.refusals).toHaveBeenCalledTimes(2));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('shows the live override limits from the server answer, never the 4x / 25 defaults', async () => {
    const c = makeClient();
    const l = makeLater({ refusals: vi.fn((): Promise<AdminCall<AdminRefusalsResponse>> => ok(REFUSALS_6_3)) });
    render(
      <AdvocateDrawer row={ROW} client={c} onClose={vi.fn()} onChanged={vi.fn()} newId={vi.fn(() => ID)} laterClient={l} />,
    );
    expect(await screen.findByText('Overrides may be up to 6× the base limit; at most 3 accounts can hold one.'))
      .toBeInTheDocument();
    expect(screen.queryByText(/4× the base limit/)).toBeNull();
    expect(screen.queryByText(/at most 25 accounts/)).toBeNull();
  });

  it('asks for nothing while closed and renders no later block without the later client', async () => {
    const c = makeClient();
    const l = makeLater();
    const view = render(
      <AdvocateDrawer row={null} client={c} onClose={vi.fn()} onChanged={vi.fn()} laterClient={l} />,
    );
    expect(l.refusals).not.toHaveBeenCalled();
    view.rerender(<AdvocateDrawer row={ROW} client={c} onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: EMAIL })).toBeInTheDocument();
    expect(l.refusals).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Refusals' })).toBeNull();
  });

  // Item 8: the shownEmail guard: a stale override save of advocate A must not reload A's part into advocate B.
  it('a late answer for advocate A never changes what is shown for advocate B', async () => {
    const B_EMAIL = 'other' + '@' + 'example.com';
    let finishOverride: (value: AdminCall<AdminSetOverrideResponse>) => void = () => undefined;
    const setOverride = vi.fn((): Promise<AdminCall<AdminSetOverrideResponse>> =>
      new Promise((done) => { finishOverride = done; }));
    const refusals = vi.fn((req: { email: string }): Promise<AdminCall<AdminRefusalsResponse>> => ok(
      req.email === EMAIL
        ? REFUSALS
        : { ...REFUSALS, email: B_EMAIL, days: [{ day: '2030-01-14', counts: { quota_exceeded: 7 } }] },
    ));
    const l = makeLater({ refusals, setOverride });
    const view = render(
      <AdvocateDrawer row={ROW} client={makeClient()} onClose={vi.fn()} onChanged={vi.fn()} newId={() => ID} laterClient={l} />,
    );
    expect(await screen.findByText(/quota_exceeded × 3/)).toBeInTheDocument();
    // Start an override save for A, then switch the drawer to B while that answer is still pending.
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Confirm override' })).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(setOverride).toHaveBeenCalledTimes(1));
    const rowB: AdvocateRow = { ...ROW, email: B_EMAIL };
    view.rerender(
      <AdvocateDrawer row={rowB} client={makeClient()} onClose={vi.fn()} onChanged={vi.fn()} newId={() => ID} laterClient={l} />,
    );
    expect(await screen.findByText(/quota_exceeded × 7/)).toBeInTheDocument();
    expect(refusals).toHaveBeenCalledWith({ email: B_EMAIL });

    // A's override answer arrives late and its onSaved reload must not load A's refusals over B.
    await act(async () => {
      finishOverride({ ok: true, value: { result: 'applied', before: {}, after: {} } });
      await Promise.resolve();
    });
    expect(refusals.mock.calls.map((call) => (call[0] as { email: string }).email)).toEqual([EMAIL, B_EMAIL]);
    expect(screen.getByText(/quota_exceeded × 7/)).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).toBeNull();
  });
});

describe('main.tsx: later client wiring', () => {
  it('hands the later client to the advocates drawer', async () => {
    const c = makeClient();
    const l = makeLater();
    render(<AdminAdvocates client={c} laterClient={l} rows={[ROW]} reload={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: EMAIL }));
    await waitFor(() => expect(l.refusals).toHaveBeenCalledWith({ email: EMAIL }));
    expect(await screen.findByRole('heading', { name: 'Refusals' })).toBeInTheDocument();
  });

  it('passes the page later client to AdminApp', () => {
    const store = new Map<string, string>([[
      ADMIN_SIGNIN_KEY, JSON.stringify({ state: 'state-1', nonce: 'nonce-1' }),
    ]]);
    const storage = {
      getItem: (key: string): string | null => store.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        store.set(key, value);
      },
      removeItem: (key: string): void => {
        store.delete(key);
      },
    };
    const page = createAdminPage(CONFIG, {
      sessionStorage: storage,
      location: { hash: '#state=state-1&id_token=token-abc', origin: 'https://arzi.example', pathname: '/admin.html',
        search: '' },
      replaceUrl: vi.fn(),
      assign: vi.fn(),
      fetchImpl: vi.fn(async () => new Response('{}', { status: 404 })) as unknown as typeof fetch,
    });
    page.start();
    let gotProp = false;
    let seen: AdminLaterClient | undefined;
    const App = (props: AdminAppProps & AdminAppLaterProps) => {
      gotProp = true;
      seen = props.laterClient;
      return <p>signed in</p>;
    };
    render(<AdminRoot page={page} App={App} />);
    expect(screen.getByText('signed in')).toBeInTheDocument();
    expect(gotProp).toBe(true);
    // The page builds a real later client, and AdminApp receives that same object (undefined === undefined is no proof).
    expect(page.laterClient).toBeDefined();
    expect(typeof page.laterClient?.errors).toBe('function');
    expect(typeof page.laterClient?.refusals).toBe('function');
    expect(typeof page.laterClient?.setOverride).toBe('function');
    expect(typeof page.laterClient?.announce).toBe('function');
    expect(seen).toBeDefined();
    expect(seen).toBe(page.laterClient);
  });
});
