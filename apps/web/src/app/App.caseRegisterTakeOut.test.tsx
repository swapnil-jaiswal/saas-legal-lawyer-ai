// The case register in the real App, for a paper taken out of its case right after its links were written, and for a
// new paper made from a paper that was taken out. Each test signs in with its own account, so its case database is
// empty. Each walks many screens of the whole app, so it gets the longer limit of the other long App tests.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matterOf, paperFact } from '@arzi/core/caseFixtures';
import type { CaseRegisterDeps } from '../contractCaseRegister';
import { openCaseStore } from '../storage/caseStore';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import type { ApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, settle } from './appFakes';
import type { GoogleSession } from '../contract';

const openStore = vi.fn(openCaseStore);
const deps: CaseRegisterDeps = { openStore };
const fetchImpl = vi.fn(async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
const SHOP = 'The shop was sealed.';

// One account per test: the case store is keyed by the sub, so a new sub starts with no cases.
let accountNo = 0;
const newAccount = (): GoogleSession => {
  accountNo += 1;
  return { ...sessionA, idToken: `fake-id-token-takeout-${accountNo}`, sub: `sub-takeout-${accountNo}` };
};

const approvalFor = (session: GoogleSession): ApprovalStore => {
  const allowed = new Map([[session.sub, '1']]);
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

/** The app for one account, with the given drafts stored. Returns the drafts' store and its rows. */
const renderFor = (session: GoogleSession, drafts: ReturnType<typeof record>[], caseRegister: CaseRegisterDeps | undefined) => {
  const fake = fakeStore(drafts);
  let next = 0;
  // Spread as an object, so this file compiles whichever way the App names the prop (AppCaseRegisterProps).
  const extra: object = caseRegister === undefined ? {} : { caseRegister };
  render(<App auth={fakeAuth(session).auth} relay={fakeRelay({ ok: true, data: meOk })} openStore={async () => fake.store}
    deviceIdFor={() => DEVICE} startSync={fakeStartSync().startSync} clientId="test-client-id" today={() => '2026-12-12'}
    now={() => NOW} newId={() => `new-${++next}`}
    approval={approvalFor(session)}
    workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com', getIdToken: () => session.idToken,
      fetchImpl }} {...extra} />);
  return fake;
};

const openDraft = async (title: string): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  await userEvent.click(await screen.findByRole('button', { name: title }));
  const more = await screen.findByRole('button', { name: 'More' });
  await settle(20);
  if (more.getAttribute('aria-expanded') !== 'true') fireEvent.click(more);
};

const twoDrafts = () => [
  record({ id: 'd1', title: 'Invented petition' }, matterOf({ docTypeId: 'petition', facts: [paperFact('f1', SHOP)] })),
  record({ id: 'd2', title: 'Invented second paper' }, matterOf({ docTypeId: 'petition' })),
];

/** Step 1: d1 starts "Invented case" and gives its fact to the register; d2 joins it and takes the fact. */
const joinedWithFact = async (session: GoogleSession) => {
  const fake = renderFor(session, twoDrafts(), deps);
  await openDraft('Invented petition');
  fireEvent.click(await screen.findByRole('button', { name: 'Add to a case' }));
  fireEvent.change(await screen.findByLabelText('Name of the case'), { target: { value: 'Invented case' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start a new case' }));
  await waitFor(() => expect(fake.rows.get('d1')?.body).toMatchObject({ caseRegister: { state: 'in' } }));
  fireEvent.click(await screen.findByRole('button', { name: 'Add to case register' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(SHOP) }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to case register' }));
  await waitFor(() => expect(fake.rows.get('d1')?.body).toMatchObject({ caseRegister: { links: [{ itemId: 'f1' }] } }), { timeout: 4000 });
  fireEvent.click(await screen.findByRole('button', { name: 'Back to this paper' }));

  await openDraft('Invented second paper');
  fireEvent.click(await screen.findByRole('button', { name: 'Add to a case' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Invented case' }));
  fireEvent.click(screen.getByRole('button', { name: /^Join/ }));
  await waitFor(() => expect(screen.queryByRole('radio', { name: 'Invented case' })).toBeNull(), { timeout: 4000 });
  // The offers of this paper come first; it holds none, so the way back to the case is Cancel.
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
  const offer = await screen.findByRole('checkbox', { name: new RegExp(SHOP) }) as HTMLInputElement;
  fireEvent.click(offer);
  fireEvent.click(screen.getByRole('button', { name: 'Put these into this paper' }));
  await waitFor(() => expect(fake.rows.get('d2')?.body.facts).toHaveLength(1), { timeout: 4000 });
  return fake;
};

beforeEach(() => { localStorage.clear(); openStore.mockClear(); window.history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe('the case register: taking a paper out', () => {
  it('keeps the links of a paper that is taken out right after its entries were put in', async () => {
    const fake = await joinedWithFact(newAccount());
    const caseRegister = () => (fake.rows.get('d2')?.body as { caseRegister: { state: string; links: unknown[] } }).caseRegister;
    expect(caseRegister().links).toHaveLength(1);
    const rows = await screen.findAllByRole('button', { name: 'Take out of this case' });
    fireEvent.click(rows[rows.length - 1]!);
    await waitFor(() => expect(caseRegister().state).toBe('taken_out'), { timeout: 4000 });
    expect(caseRegister().links).toHaveLength(1);
  }, 20_000);

  it('a new paper made from a paper taken out of its case starts a case of its own', async () => {
    const fake = await joinedWithFact(newAccount());
    const rows = await screen.findAllByRole('button', { name: 'Take out of this case' });
    fireEvent.click(rows[rows.length - 1]!);
    await waitFor(() => expect(fake.rows.get('d2')?.body).toMatchObject({ caseRegister: { state: 'taken_out' } }), { timeout: 4000 });
    await openDraft('Invented second paper');
    fireEvent.click(await screen.findByRole('button', { name: 'New paper from this case' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create and open draft' }));
    await waitFor(() => expect(fake.rows.size).toBe(3), { timeout: 4000 });
    const created = [...fake.rows.values()].find((r) => r.meta.id !== 'd1' && r.meta.id !== 'd2');
    expect((created?.body as { caseLink?: { root: string } }).caseLink?.root).toBe('d2');
  }, 20_000);
});
