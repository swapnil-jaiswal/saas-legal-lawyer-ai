// S-6 DRAWER WIRING. Every it.fails case waits for its piece, which takes each `.fails` away
// (docs/REFERENCE_PAPERS.md, part S).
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

describe('the reference papers switch in the drawer', () => {
  it('an older relay does not send it, so there is no switch', async () => {
    open(undefined);
    await screen.findByRole('heading', { name: 'Extra for this month' });
    expect(screen.queryByText(/Reference papers are/)).toBeNull();
  });

  it.fails('turns it on, reads the advocate again and refreshes the page', async () => {
    const { setPapers, onChanged } = open(false);
    await turnOn();
    expect(await screen.findByText('Reference papers are on for this advocate.')).toBeInTheDocument();
    expect(setPapers.mock.calls).toEqual([[{ email: EMAIL, on: true, idempotencyId: 'id-1' }]]);
    expect(onChanged).toHaveBeenCalled();
  });

  it.fails('a lost answer is sent again with the same id', async () => {
    const { setPapers } = open(false, async () => ({ ok: false, kind: 'network' }));
    await turnOn();
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(setPapers).toHaveBeenCalledTimes(2));
    expect(setPapers.mock.calls[1]).toEqual(setPapers.mock.calls[0]);
  });

  it.fails('a relay that lost the path leaves the drawer open and says so', async () => {
    open(false, async () => ({ ok: false, kind: 'gone' }));
    await turnOn();
    expect(await screen.findByText('This page is not available. Nothing was changed.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Extra for this month' })).toBeInTheDocument();
  });
});
