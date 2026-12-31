// S-6 DRAWER WIRING: the reference papers switch in the advocate drawer (docs/REFERENCE_PAPERS.md, part S).
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminRefusalsResponse } from '@arzi/core/apiAdminLater';
import type { AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';
import { createPendingStore } from './adminPending';

const EMAIL = 'advocate@example.com';
const none = { used: 0, limit: 5, bonus: 0 };
const ROW: AdvocateRow = { email: EMAIL, bound: true, refusedBy: { drafting: null, ik: null, dictation: null },
  counts: { drafts: none, summaryReview: none, ikMicroUsd: none, dictationSeconds: none } };
type SetPapers = NonNullable<AdminLaterClient['setPapers']>;
const client = {} as AdminClient;

/** A small relay: it keeps the switch, and `referencePapers` undefined stands for an older one. */
const open = (referencePapers: boolean | undefined, set?: SetPapers) => {
  let on = referencePapers;
  const setPapers = vi.fn<SetPapers>(set ?? (async (req) => {
    const before = { on: on === true };
    on = req.on;
    return { ok: true, value: { result: 'applied', before, after: { on: req.on } } };
  }));
  const refusals = vi.fn(async () => ({ ok: true as const, value: { email: EMAIL, days: [], override: {}, base: {},
    overrideMaxFactor: 4, overrideAccountsMax: 25, ...(on === undefined ? {} : { referencePapers: on }) } satisfies AdminRefusalsResponse }));
  const later = { refusals, errors: vi.fn(), setOverride: vi.fn(), announce: vi.fn(), setPapers } as unknown as AdminLaterClient;
  const onChanged = vi.fn();
  let n = 0;
  render(<AdvocateDrawer row={ROW} client={client} onClose={vi.fn()} onChanged={onChanged} laterClient={later}
    newId={() => `id-${++n}`} pending={createPendingStore()} />);
  return { setPapers, onChanged };
};
const turnOn = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
  await userEvent.click(screen.getByRole('button', { name: 'Yes, turn on' }));
};
const pressSwitch = async (w: 'on' | 'off') => {
  await userEvent.click(await screen.findByRole('button', { name: `Turn ${w}` }));
  await userEvent.click(screen.getByRole('button', { name: `Yes, turn ${w}` }));
};

describe('the reference papers switch in the drawer', () => {
  it('an older relay does not send it, so there is no switch', async () => {
    open(undefined);
    await screen.findByRole('heading', { name: "This advocate's own limits" });
    expect(screen.queryByText(/Reference papers are/)).toBeNull();
  });

  it('turns it on, reads the advocate again and refreshes the page', async () => {
    const { setPapers, onChanged } = open(false);
    await turnOn();
    expect(await screen.findByText('Reference papers are on for this advocate.')).toBeInTheDocument();
    expect(setPapers.mock.calls).toEqual([[{ email: EMAIL, on: true, idempotencyId: 'id-1' }]]);
    expect(onChanged).toHaveBeenCalled();
  });

  it('a lost answer is sent again with the same id', async () => {
    const { setPapers } = open(false, async () => ({ ok: false, kind: 'network' }));
    await turnOn();
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(setPapers).toHaveBeenCalledTimes(2));
    expect(setPapers.mock.calls[1]).toEqual(setPapers.mock.calls[0]);
  });

  it('a relay that lost the path leaves the drawer open and says so', async () => {
    open(false, async () => ({ ok: false, kind: 'gone' }));
    await turnOn();
    expect(await screen.findByText('This page is not available. Nothing was changed.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "This advocate's own limits" })).toBeInTheDocument();
  });

  it('another advocate opened while an answer is on its way does not show the first switch', async () => {
    const OTHER = 'second advocate';
    const OTHER_ROW: AdvocateRow = { ...ROW, email: OTHER };
    // The first advocate's answer comes; the second advocate's answer never does, so it is still on its way.
    const laterFirst = {
      refusals: vi.fn(async ({ email }: { email: string }) => (email === EMAIL
        ? { ok: true as const, value: { email: EMAIL, days: [], override: {}, base: {}, overrideMaxFactor: 4,
          overrideAccountsMax: 25, referencePapers: false } satisfies AdminRefusalsResponse }
        : new Promise<never>(() => {}))),
      errors: vi.fn(), setOverride: vi.fn(), announce: vi.fn(),
      setPapers: vi.fn(async () => new Promise<never>(() => {})),
    } as unknown as AdminLaterClient;
    const shared = { client, onClose: vi.fn(), onChanged: vi.fn(), newId: () => 'id-1', pending: createPendingStore(),
      laterClient: laterFirst };
    const { rerender } = render(<AdvocateDrawer row={ROW} {...shared} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, turn on' }));
    rerender(<AdvocateDrawer row={OTHER_ROW} {...shared} />);
    expect(screen.queryByText(/Reference papers are/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Turn on' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull();
  });

  it('a change in one direction forgets the kept id of the other, so the next press sends a new id', async () => {
    // The first "on" is applied by the relay but its answer is lost; "off" then succeeds.
    let on = false; let lose = true; const seen = new Set<string>();
    const setPapers = vi.fn<SetPapers>(async (req) => {
      const repeat = seen.has(req.idempotencyId); seen.add(req.idempotencyId);
      const before = { on };
      if (!repeat) on = req.on;
      if (lose) { lose = false; return { ok: false, kind: 'network' }; }
      return { ok: true, value: { result: repeat ? 'repeat' : 'applied', before, after: { on } } };
    });
    const later = { errors: vi.fn(), setOverride: vi.fn(), announce: vi.fn(), setPapers,
      refusals: vi.fn(async () => ({ ok: true as const, value: { email: EMAIL, days: [], override: {}, base: {},
        overrideMaxFactor: 4, overrideAccountsMax: 25, referencePapers: on } satisfies AdminRefusalsResponse })) } as unknown as AdminLaterClient;
    let n = 0;
    const shared = { client, onClose: vi.fn(), onChanged: vi.fn(), laterClient: later, newId: () => `id-${++n}`,
      pending: createPendingStore() };
    const { rerender } = render(<AdvocateDrawer row={ROW} {...shared} />);
    await pressSwitch('on');
    await screen.findByRole('button', { name: 'Retry' });
    // Closing and opening the drawer again keeps the store, so the lost "on" id is still there.
    rerender(<AdvocateDrawer row={null} {...shared} />);
    rerender(<AdvocateDrawer row={ROW} {...shared} />);
    await pressSwitch('off');
    await screen.findByText('Reference papers are off for this advocate.');
    await pressSwitch('on');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirm reference papers' })).toBeNull());
    expect(setPapers.mock.calls.map((c) => [c[0].on, c[0].idempotencyId]))
      .toEqual([[true, 'id-1'], [false, 'id-2'], [true, 'id-3']]);
  });
});
