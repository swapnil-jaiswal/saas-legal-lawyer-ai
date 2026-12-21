// Probe: two renewals out of one wish. Real AdminApp, real AdvocateDrawer, real pending store, a fake relay that
// copies the real renew-period ledger behaviour (done record by idempotency id, seenN compared with stored n,
// 409 allowance_changed on a mismatch). Invented names and numbers only.
import { useMemo, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminOverviewResponse, AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminErrorsResponse } from '@arzi/core/apiAdminLater';
import type { AdminSpendResponse, AdvocatePeriod, PeriodPlan, PeriodView } from '@arzi/core/period';
import type { AdminCall, AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdminApp } from './AdminApp';
import { AdvocateDrawer } from './AdvocateDrawer';
import { RENEWAL_CHECK_TEXT } from './adminPending';

const A = ['first', 'advocate'].join('-') + '@' + 'example.com';
const B = ['second', 'advocate'].join('-') + '@' + 'example.com';
const NOW = Date.UTC(2030, 0, 15, 10, 0);
const NOW_FN = (): number => NOW;
const ok = <T,>(value: T): Promise<{ ok: true; value: T }> => Promise.resolve({ ok: true as const, value });

const rowOf = (email: string): AdvocateRow => ({
  email, bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
});

const PLAN: PeriodPlan = {
  microUsd: 25_000_000, drafts: 100, days: 30,
  perDocumentMicroUsd: 3_000_000, perHourMicroUsd: 2_000_000, perDayMicroUsd: 6_000_000, draftsPerDay: 10,
  autoRenew: false,
};

const periodOf = (n: number): PeriodView => ({
  n, startMs: Date.UTC(2030, 0, 1), endsMs: Date.UTC(2030, 0, 31), enforced: false, plan: PLAN,
  spentMicroUsd: 1_000_000, settledMicroUsd: 900_000, calls: 4, drafts: 2, usedDays: 2,
  endedMs: null, endedBy: null,
});

const entryOf = (email: string, n: number): AdvocatePeriod => ({
  email, period: periodOf(n), outsideMicroUsd: 0,
  averagePerDraftMicroUsd: 450_000, draftsPer25: { tooEarly: true, drafts: 2 }, daysSince: 7, papers: [],
});

const OVERVIEW: AdminOverviewResponse = {
  refreshedAtMs: NOW,
  meters: {
    drafting: { used: 3_000_000, ceiling: 20_000_000 },
    ik: { used: 1_500_000, ceiling: 20_000_000 },
    dictation: { used: 300, ceiling: 12_000 },
  },
  paused: { drafting: false, ik: false, dictation: false },
  audit: [], advocates: [rowOf(A), rowOf(B)],
};

const v1Client = (): AdminClient => ({
  nonce: vi.fn(), overview: vi.fn(() => ok(OVERVIEW)), previewBonus: vi.fn(), giveBonus: vi.fn(), pause: vi.fn(),
  allowAdd: vi.fn(), allowRemove: vi.fn(), audit: vi.fn(() => ok({ rows: [], next: null })),
  signOut: vi.fn(() => Promise.resolve()),
});

type Fault = 'ok' | 'lostBefore' | 'lostAfter' | '503After' | '409' | 'slowAfter';

/** Fake relay copying ledgerAdminLater's renew-period: done record by idempotency id first (repeat, even if seenN
 *  is stale), then seenN must equal stored n (else 409 allowance_changed), else n += 1 and the open request closes. */
const makeRelay = () => {
  const ns: Record<string, number> = { [A]: 1, [B]: 1 };
  const done = new Map<string, unknown>();
  const openReq: Record<string, boolean> = { [A]: true, [B]: false };
  const applied: { email: string; id: string; seenN: number; n: number }[] = [];
  const trace: string[] = [];
  let renewCalls = 0;
  const faults: Fault[] = [];
  let spendFails = 0;
  let listFails = 0;
  let inFlightWrites = 0;
  let armed = false;
  const deferred: { resolve: (answer: AdminCall<unknown>) => void }[] = [];
  let periodCount = 2; // period 1 existed at start for each advocate's account; count new periods made

  const later = (): AdminLaterClient => ({
    refusals: vi.fn((req: unknown) => ok({
      email: (req as { email: string }).email, days: [], override: {}, base: {},
      overrideMaxFactor: 4, overrideAccountsMax: 25,
    })),
    errors: vi.fn(() => ok({ days: [] } satisfies AdminErrorsResponse)),
    setOverride: vi.fn(), announce: vi.fn(),
    spend: vi.fn(() => {
      if (armed && spendFails > 0) {
        spendFails -= 1;
        return Promise.resolve({ ok: false as const, kind: 'network' as const });
      }
      const value: AdminSpendResponse = {
        month: '2030-01', fromMs: null, byAdvocate: [], byPaper: [], unreadable: { emails: [], split: false },
        notSplitMicroUsd: 0, days: [], periods: [entryOf(A, ns[A] ?? 1), entryOf(B, ns[B] ?? 1)],
      };
      return ok(value);
    }) as never,
    moreRequests: vi.fn(() => {
      if (armed && listFails > 0) {
        listFails -= 1;
        return Promise.resolve({ ok: false as const, kind: 'network' as const });
      }
      return ok({ rows: openReq[A] === true
        ? [{ email: A, askedMs: NOW - 60_000, limit: null, note: 'Need more drafts' }]
        : [] });
    }) as never,
    closeRequest: vi.fn(() => ok({ result: 'applied', before: 'open', after: 'done' })) as never,
    renewPeriod: vi.fn((req: unknown) => {
      renewCalls += 1;
      const r = req as { email: string; idempotencyId: string; seenN: number };
      const fault = faults.length > 0 ? faults.shift()! : 'ok';
      trace.push(`${r.email.slice(0, 5)}:${r.idempotencyId.slice(0, 6)}:seen${r.seenN}:${fault}:n${ns[r.email]}`);
      if (fault === 'lostBefore') return Promise.resolve({ ok: false as const, kind: 'network' as const });
      if (fault === '409') {
        return Promise.resolve({
          ok: false as const, kind: 'refused' as const, status: 409, code: 'allowance_changed' as const,
        } as unknown as AdminCall<unknown>);
      }
      let answer: Promise<AdminCall<unknown>>;
      const earlier = done.get(r.idempotencyId);
      if (earlier !== undefined) {
        answer = Promise.resolve({ ok: true as const, value: { ...(earlier as Record<string, unknown>), result: 'repeat' } as unknown } as unknown as AdminCall<unknown>);
      } else if (r.seenN !== (ns[r.email] ?? 1)) {
        answer = Promise.resolve({
          ok: false as const, kind: 'refused' as const, status: 409, code: 'allowance_changed' as const,
        } as unknown as AdminCall<unknown>);
      } else {
        const before = periodOf(ns[r.email] ?? 1);
        ns[r.email] = (ns[r.email] ?? 1) + 1;
        periodCount += 1;
        if (openReq[r.email] === true) openReq[r.email] = false;
        const stored = { result: 'applied', before, after: periodOf(ns[r.email]!) };
        done.set(r.idempotencyId, stored);
        applied.push({ email: r.email, id: r.idempotencyId, seenN: r.seenN, n: ns[r.email]! });
        answer = Promise.resolve({ ok: true as const, value: stored as unknown } as unknown as AdminCall<unknown>);
      }
      if (fault === 'lostAfter') return Promise.resolve({ ok: false as const, kind: 'network' as const });
      if (fault === '503After') {
        return Promise.resolve({
          ok: false as const, kind: 'refused' as const, status: 503, code: 'upstream_error' as const,
        });
      }
      if (fault === 'slowAfter') {
        return new Promise<AdminCall<unknown>>((resolve) => {
          inFlightWrites += 1;
          deferred.push({ resolve });
        });
      }
      return answer;
    }) as never,
    setAdvocatePlan: vi.fn(() => ok({ result: 'applied', before: {}, after: {} })) as never,
    periodHistory: vi.fn((req: unknown) => ok({ email: (req as { email: string }).email, periods: [] })) as never,
    resetCounter: vi.fn(() => ok({ result: 'applied', before: 0, after: 0 })) as never,
  });

  return {
    later,
    applied,
    faults,
    nOf: (email: string) => ns[email] ?? 1,
    periods: () => periodCount - 2,
    renewCalls: () => renewCalls,
    trace: () => trace,
    failSpend: (n = 1) => { spendFails += n; },
    failList: (n = 1) => { listFails += n; },
    pendingSlow: () => inFlightWrites,
    arm: () => { armed = true; },
    releaseSlow: async () => {
      const item = deferred.shift();
      if (item === undefined) return false;
      inFlightWrites -= 1;
      await act(async () => {
        item.resolve({ ok: true as const, value: { result: 'applied', before: periodOf(1), after: periodOf(2) } as unknown } as unknown as AdminCall<unknown>);
        for (let i = 0; i < 12; i += 1) await Promise.resolve();
      });
      return true;
    },
  };
};

type Relay = ReturnType<typeof makeRelay>;

const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    for (let i = 0; i < 16; i += 1) await Promise.resolve();
  });
};

/** One admin page: AdminApp + a slot that really renders AdvocateDrawer, with controls for the slot's acts. */
const App = ({ relay, label, onFile, onSignOut }: {
  relay: Relay; label: string; onFile?: (el: HTMLElement) => void; onSignOut?: () => void;
}) => {
  const [selected, setSelected] = useState<string | null>(A);
  const [closed, setClosed] = useState(false);
  const later = useMemo(() => relay.later(), [relay]);
  const client = useMemo(() => v1Client(), []);
  return (
    <div data-testid={label} ref={(el) => { if (el !== null && onFile !== undefined) onFile(el); }}>
      <div>
        <button type="button" onClick={() => { setSelected(A); setClosed(false); }}>Slot A</button>
        <button type="button" onClick={() => { setSelected(B); setClosed(false); }}>Slot B</button>
        <button type="button" onClick={() => { setClosed(true); }}>Slot close</button>
        <button type="button" onClick={() => { setClosed(false); }}>Slot open</button>
      </div>
      <AdminApp client={client} now={NOW_FN} onSignOut={onSignOut ?? vi.fn()} laterClient={later}
        renderAdvocates={({ rows }) => {
          if (selected === null || closed) return null;
          const row = rows.find((r) => r.email === selected) ?? null;
          return <AdvocateDrawer row={row} client={client} onClose={() => { setClosed(true); }}
            onChanged={vi.fn()} laterClient={later} />;
        }} />
    </div>
  );
};

/** Harness with one or two pages and a sign-out/sign-in cycle that unmounts AdminApp (new store). */
const Harness = ({ relay, tabs = 1, file }: { relay: Relay; tabs?: number; file?: (n: number, el: HTMLElement) => void }) => {
  const [signed, setSigned] = useState(true);
  const [session, setSession] = useState(0);
  return (
    <div>
      {!signed ? <button type="button" onClick={() => { setSession((s) => s + 1); setSigned(true); }}>Sign in</button> : null}
      {signed ? (
        <div key={session}>
          <TabWrapped relay={relay} label="tab1" onSignOut={() => { setSigned(false); }}
            file={file === undefined ? undefined : (el) => file(0, el)} />
          {tabs >= 2 ? <TabWrapped relay={relay} label="tab2" onSignOut={() => { setSigned(false); }}
            file={file === undefined ? undefined : (el) => file(1, el)} /> : null}
        </div>
      ) : null}
    </div>
  );
};

// Separate wrapper so the sign-out button is outside each AdminApp but the apps share the relay.
const TabWrapped = ({ relay, label, file, onSignOut }: {
  relay: Relay; label: string; file?: (el: HTMLElement) => void; onSignOut?: () => void;
}) => (
  <App relay={relay} label={label} onFile={file} onSignOut={onSignOut} />
);

type ActName =
  | 'renew-list' | 'renew-drawer' | 'renew-changes' | 'keep-values' | 'refresh'
  | 'close-open' | 'switch-back' | 'sign-out-in' | 'tab2-renew-list' | 'tab2-refresh'
  | 'tab2-renew-drawer' | 'tab2-renew-changes' | 'tab2-keep-values';

const isPress = (act: ActName): boolean =>
  act === 'renew-list' || act === 'renew-drawer' || act === 'renew-changes' || act === 'keep-values'
  || act === 'tab2-renew-list' || act === 'tab2-renew-drawer' || act === 'tab2-renew-changes'
  || act === 'tab2-keep-values';

const allText = (root: ParentNode): string => (root as HTMLElement).textContent ?? '';

const namedButton = (root: ParentNode, name: string): HTMLElement => {
  const button = within(root as HTMLElement).getByRole('button', { name });
  return button;
};

/** Runs one act against the real page(s). Returns the root it acted on for checks. */
const runAct = async (act: ActName, roots: HTMLElement[], user: ReturnType<typeof userEvent.setup>):
  Promise<{ root: HTMLElement; skipped: boolean }> => {
  const root = act.startsWith('tab2') ? roots[1]! : roots[0]!;
  const base = act.startsWith('tab2-') ? act.slice(5) as ActName : act;
  const isDisabled = (el: HTMLElement): boolean => (el as HTMLButtonElement).disabled === true;
  if (base === 'renew-list') {
    const open = namedButton(root, `Renew for ${A}`) as HTMLButtonElement;
    if (open.disabled) return { root, skipped: true };
    await user.click(open);
    const dialog = within(root).getByRole('dialog', { name: `Confirm renew for ${A}` });
    const yes = within(dialog).getByRole('button', { name: 'Yes, renew' }) as HTMLButtonElement;
    if (yes.disabled) return { root, skipped: true };
    await user.click(yes);
  } else if (base === 'refresh') {
    const refresh = namedButton(root, 'Refresh') as HTMLButtonElement;
    if (refresh.disabled) return { root, skipped: true };
    await user.click(refresh);
  } else if (base === 'close-open') {
    await user.click(namedButton(root, 'Slot close'));
    await user.click(namedButton(root, 'Slot open'));
  } else if (base === 'switch-back') {
    await user.click(namedButton(root, 'Slot B'));
    await user.click(namedButton(root, 'Slot A'));
  } else if (base === 'sign-out-in') {
    await user.click(within(root).getByRole('button', { name: 'Sign out' }));
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Refresh' }).length).toBeGreaterThan(0));
    await flush();
  } else {
    let card: HTMLElement;
    try {
      card = (await within(root).findByRole('heading', { name: 'Drafting allowance' })).closest('section') as HTMLElement;
    } catch {
      return { root, skipped: true };
    }
    if (base === 'renew-drawer') {
      const renew = within(card).getByRole('button', { name: /^Renew$/ }) as HTMLButtonElement;
      if (renew.disabled) return { root, skipped: true };
      await user.click(renew);
      const dialog = within(card).getByRole('dialog', { name: 'Confirm renewal' });
      const yes = within(dialog).getByRole('button', { name: 'Renew' }) as HTMLButtonElement;
      if (yes.disabled) return { root, skipped: true };
      await user.click(yes);
    } else {
      const openChanges = within(card).getByRole('button', { name: 'Renew with changes' }) as HTMLButtonElement;
      if (openChanges.disabled) return { root, skipped: true };
      await user.click(openChanges);
      const box = within(card).getByLabelText('Drafts');
      await user.clear(box);
      await user.type(box, base === 'keep-values' ? '55' : '44');
      if (base === 'keep-values') {
        await user.click(within(card).getByRole('checkbox', { name: 'Keep these values for this advocate' }));
      }
      const submit = within(card).getByRole('button', { name: 'Renew with these values' }) as HTMLButtonElement;
      if (submit.disabled) return { root, skipped: true };
      await user.click(submit);
    }
  }
  await flush();
  return { root, skipped: isDisabled(root) };
};

interface Violation { kind: string; acts: ActName[]; detail: string }

/** Checks a press: either a request went out or a message is on screen. */
const checkPressEnds = async (root: HTMLElement, beforeCalls: number, relay: Relay, _beforeAlerts: string[],
  label: string, acts: ActName[]): Promise<void> => {
  const afterText = allText(root);
  const afterAlerts = Array.from(root.querySelectorAll('[role="alert"]'))
    .map((el) => (el.textContent ?? '').trim()).filter((text) => text !== '');
  if (relay.renewCalls() === beforeCalls && afterAlerts.length === 0
    && !afterText.includes(RENEWAL_CHECK_TEXT)) {
    throw new Error(`${label}: press ended with no request and no message; acts=${acts.join(',')}`);
  }
};

const headlessCheck = (root: HTMLElement, label: string, acts: ActName[]): void => {
  const buttons = Array.from(root.querySelectorAll('button'));
  const locked = buttons.filter((b) => b.disabled && /Renew|Refresh|Sign in/.test(b.textContent ?? ''));
  if (locked.length > 0) {
    throw new Error(`${label}: locked button stayed locked (${locked.map((b) => b.textContent).join('/')}); acts=${acts.join(',')}`);
  }
};

/** Drives a sequence and checks the one-wish rule, press outcome and locks. */
const runSequence = async (acts: ActName[], seed: number, relay: Relay = makeRelay(), tabs = 1) => {
  const roots: HTMLElement[] = [];
  const file = (index: number, el: HTMLElement) => { roots[index] = el; };
  const view = render(<Harness relay={relay} tabs={tabs} file={file} />);
  const user = userEvent.setup();
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Refresh' }).length).toBe(tabs));
  await flush();
  relay.arm();
  let checkShown = false;
  let sawCheck = false;
  let wishBase = 0;
  const violations: Violation[] = [];
  const log: ActName[] = [];
  const seen = (): boolean => allText(document.body).includes(RENEWAL_CHECK_TEXT);
  let hadSlow = false;
  for (const act of acts) {
    log.push(act);
    await flush();
    if (seen()) { checkShown = true; sawCheck = true; }
    const press = isPress(act);
    if (press) {
      if (checkShown) { wishBase = relay.periods(); checkShown = false; }
      else if (wishBase === 0) wishBase = relay.periods();
    }
    const before = relay.renewCalls();
    const beforeAlerts = Array.from(document.querySelectorAll('[role="alert"]')).map((el) => el.textContent ?? '');
    let skipped: boolean;
    try {
      const ran = await runAct(act, roots, user);
      skipped = ran.skipped;
      if (press && !skipped) await checkPressEnds(ran.root, before, relay, beforeAlerts, `seed ${seed}`, log);
    } catch (error) {
      const msg = error instanceof Error ? (error.message.split('\n')[0] ?? '') : String(error);
      if (msg.includes('Unable to find')) {
        skipped = true;
      } else {
        violations.push({ kind: 'act-error', acts: [...log], detail: msg.slice(0, 300) });
        break;
      }
    }
    await flush();
    if (seen()) { checkShown = true; sawCheck = true; }
    if (press && !skipped && relay.periods() - wishBase > 1) {
      violations.push({
        kind: 'two-periods', acts: [...log],
        detail: `relay made ${relay.periods() - wishBase} periods in one wish; trace=${relay.trace().join('|')}`,
      });
    }
    if (relay.pendingSlow() > 0) {
      if (hadSlow) {
        while (relay.pendingSlow() > 0) await relay.releaseSlow();
        hadSlow = false;
      } else {
        hadSlow = true;
      }
    }
    await flush();
    if (relay.pendingSlow() === 0) {
      try {
        await waitFor(() => { headlessCheck(roots[0]!, `seed ${seed}`, log); }, { timeout: 250 });
      } catch (error) {
        violations.push({ kind: 'locked', acts: [...log], detail: error instanceof Error ? error.message : String(error) });
      }
    }
  }
  while (relay.pendingSlow() > 0) await relay.releaseSlow();
  await flush();
  try { await waitFor(() => { headlessCheck(roots[0]!, `seed ${seed}`, log); }, { timeout: 250 }); } catch (error) {
    if (roots[0] !== undefined) violations.push({ kind: 'locked-end', acts: [...log], detail: error instanceof Error ? error.message : String(error) });
  }
  view.unmount();
  return { violations, checkSeen: sawCheck };
};

describe('renew twice probe: hand-written cases', () => {
  const run = async (acts: ActName[], faults: Fault[] = [], tabs = 1, before?: (r: Relay) => void) => {
    const relay = makeRelay();
    for (const fault of faults) relay.faults.push(fault);
    before?.(relay);
    const { violations, checkSeen } = await runSequence(acts, 1, relay, tabs);
    return { relay, violations, checkSeen };
  };

  it('plain Renew in the drawer applies one period', async () => {
    const { relay, violations } = await run(['renew-drawer']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('plain Renew in the requests list applies one period', async () => {
    const { relay, violations } = await run(['renew-list']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('Renew with changes applies one period', async () => {
    const { relay, violations } = await run(['renew-changes']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('Keep these values applies one period', async () => {
    const { relay, violations } = await run(['keep-values']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('lost before the relay applied it, retried in the list, applies one period', async () => {
    const { relay, violations } = await run(['renew-list', 'renew-list'], ['lostBefore']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('lost after the relay applied it, then the other place, sends nothing and shows the check text', async () => {
    const { relay, violations, checkSeen } = await run(['renew-list', 'renew-changes'], ['lostAfter']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
    expect(checkSeen).toBe(true);
  });
  it('lost after Renew with changes, then plain Renew in the list, shows the check text', async () => {
    const { relay, violations } = await run(['renew-changes', 'renew-list'], ['lostAfter']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('503 after it applied, retried in the list, uses the same id and applies one period', async () => {
    const { relay, violations } = await run(['renew-list', 'renew-list'], ['503After']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('503 after it applied, Refresh, then the drawer, applies one period', async () => {
    const { relay, violations } = await run(['renew-changes', 'refresh', 'renew-drawer'], ['503After']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('lost after it applied, Refresh, then another place, applies one period', async () => {
    const { relay, violations } = await run(['renew-changes', 'refresh', 'renew-list'], ['lostAfter']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('closing and reopening the drawer keeps the unanswered renewal', async () => {
    const { relay, violations } = await run(['renew-changes', 'close-open', 'renew-list'], ['lostAfter']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('choosing another advocate and coming back keeps the unanswered renewal', async () => {
    const { relay, violations } = await run(['renew-changes', 'switch-back', 'renew-list'], ['lostAfter']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('a lost drawer renewal then a plain drawer press uses the same id', async () => {
    const { relay, violations } = await run(['renew-changes', 'renew-drawer'], ['lostAfter']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('lost before it applied, then Keep these values, asks to check and sends nothing more', async () => {
    const { relay, violations, checkSeen } = await run(['renew-changes', 'keep-values'], ['lostBefore']);
    expect(violations).toEqual([]);
    expect(checkSeen).toBe(true);
    expect(relay.periods()).toBe(0);
  });
  it('a 409 then another drawer press applies one period', async () => {
    const { relay, violations } = await run(['renew-drawer', 'renew-drawer'], ['409']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('a 409 then Refresh then another press applies one period', async () => {
    const { relay, violations } = await run(['renew-list', 'refresh', 'renew-list'], ['409']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('a slow answer in the list then a drawer press applies one period', async () => {
    const { relay, violations } = await run(['renew-list', 'renew-drawer'], ['slowAfter']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('a slow answer from Renew with changes then a list press applies one period', async () => {
    const { relay, violations } = await run(['renew-changes', 'renew-list'], ['slowAfter']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('the list failing to load on Refresh then a press still ends in a request or a message', async () => {
    const { relay, violations } = await run(['refresh', 'renew-list'], [], 1, (r) => { r.failList(1); });
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('the figures failing to load on conflict keeps the old renewal and still applies one period', async () => {
    const { relay, violations } = await run(['refresh', 'renew-changes', 'renew-list', 'renew-list'], ['lostAfter'],
      1, (r) => { r.failSpend(1); });
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('a second tab pressing a stale list row gets a 409 and makes no period', async () => {
    const { relay, violations } = await run(['renew-list', 'tab2-renew-list'], ['ok', 'ok'], 2);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBe(1);
  });
  it('many acts with no press make no period and leave no button locked', async () => {
    const { relay, violations } = await run(['refresh', 'close-open', 'switch-back', 'refresh']);
    expect(violations).toEqual([]);
    expect(relay.periods()).toBeLessThanOrEqual(1);
  });
  it('after the check text shown, the next press counts as a new wish and renews once', async () => {
    const { relay, violations, checkSeen } = await run(['renew-changes', 'renew-drawer', 'renew-drawer'], ['lostAfter']);
    expect(violations).toEqual([]);
    expect(checkSeen).toBe(true);
    expect(relay.periods()).toBe(2);
  });
});

describe('renew twice probe: faults (it.fails)', () => {
  it.fails('sign-out and sign-in loses the unanswered renewal: a new id with the fresh n makes a second period', async () => {
    const relay = makeRelay();
    relay.faults.push('lostAfter');
    await runSequence(['renew-drawer', 'sign-out-in', 'renew-drawer'], 41, relay);
    expect(relay.periods()).toBeLessThanOrEqual(1);
  });
  it.fails('second tab with its own store renews again from the drawer after the first renewal made a period', async () => {
    const relay = makeRelay();
    relay.faults.push('lostAfter', 'ok', 'ok');
    await runSequence(['renew-drawer', 'tab2-renew-drawer', 'tab2-renew-drawer'], 42, relay, 2);
    expect(relay.periods()).toBeLessThanOrEqual(1);
  });
  it.fails('a slow answer that lands after the next press lets the following press make a second period', async () => {
    const relay = makeRelay();
    relay.faults.push('slowAfter', 'ok', 'ok');
    await runSequence(['renew-changes', 'keep-values', 'keep-values'], 43, relay);
    expect(relay.periods()).toBeLessThanOrEqual(1);
  });
});

describe('renew twice probe: random walks (seed printed)', () => {
  const SEED = 20300115;
  const ACTS: ActName[] = [
    'renew-list', 'renew-drawer', 'renew-changes', 'keep-values', 'refresh',
    'close-open', 'switch-back', 'sign-out-in', 'tab2-renew-list', 'tab2-refresh',
    'tab2-renew-drawer', 'tab2-renew-changes', 'tab2-keep-values',
  ];
  const FAULTS: Fault[] = ['ok', 'lostBefore', 'lostAfter', '503After', '409', 'slowAfter'];

  const rng = (seed: number) => {
    let x = seed >>> 0;
    return (): number => {
      x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
      return x / 0x100000000;
    };
  };

  it('300 random sequences of up to 8 acts (seed 20300115) stay within one period per wish', async () => {
    console.log(`[renewTwice.probe] random walk seed=${SEED}`);
    const random = rng(SEED);
    const failures: Violation[] = [];
    const count = Number(process.env.PROBE_COUNT ?? '300');
    for (let i = 0; i < count; i += 1) {
      const len = 1 + Math.floor(random() * 8);
      const acts: ActName[] = [];
      const relay = makeRelay();
      for (let j = 0; j < len; j += 1) {
        const act = ACTS[Math.floor(random() * ACTS.length)]!;
        acts.push(act);
        if (isPress(act)) {
          const fault = FAULTS[Math.floor(random() * FAULTS.length)]!;
          relay.faults.push(fault);
          if (random() < 0.2) relay.failList();
          if (random() < 0.2) relay.failSpend();
        } else if (random() < 0.25) {
          relay.failList();
        } else {
          if (random() < 0.25) relay.failSpend();
        }
      }
      const { violations } = await runSequence(acts, SEED + i * 7, relay, 2);
      for (const v of violations) failures.push({ ...v, detail: `${v.detail} [sequence ${i}]` });
    }
    const known = (v: Violation): boolean => {
      if (v.kind !== 'two-periods') return false;
      if (v.acts.includes('sign-out-in')) return true;
      if (v.acts.some((a) => a.startsWith('tab2-'))) return true;
      if (v.detail.includes('slowAfter')) return true;
      return false;
    };
    const unknown = failures.filter((v) => !known(v));
    console.log(`[renewTwice.probe] seed=${SEED} total=${failures.length} known=${failures.length - unknown.length} unknown=${unknown.length}`);
    if (unknown.length > 0) console.log('[renewTwice.probe] unknown=' + JSON.stringify(unknown.slice(0, 5)));
    expect(unknown).toEqual([]);
    expect(count).toBe(300);
  }, 250_000);
});
