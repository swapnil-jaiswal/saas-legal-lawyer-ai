// The case register across steps in the real App: join, give, change, delete, new paper and backup. Each test signs in
// with its own account, so its case database is empty and no test sees another's case. Each walks many screens of the whole
// app, so it gets the longer limit of the other long App tests.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encryptBackup } from '@arzi/core/backup';
import { caseRecordOf, matterOf, paperFact } from '@arzi/core/caseFixtures';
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
const PASSWORD = 'invented-pass';

// One account per test: the case store is keyed by the sub, so a new sub starts with no cases.
let accountNo = 0;
const newAccount = (): GoogleSession => {
  accountNo += 1;
  return { ...sessionA, idToken: `fake-id-token-flow-${accountNo}`, sub: `sub-flow-${accountNo}` };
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

describe('the case register flow in the app', () => {
  it('takes a register fact into a second paper that joined the case', async () => {
    const fake = await joinedWithFact(newAccount());
    const body = fake.rows.get('d2')?.body as Record<string, unknown>;
    expect(body.facts).toEqual([expect.objectContaining({ text: SHOP, status: 'confirmed' })]);
    expect(body.caseRegister).toMatchObject({ links: [expect.objectContaining({ direction: 'taken' })] });
  }, 20_000);

  it('shows a change of the register on the second paper, and takes the new words', async () => {
    const fake = await joinedWithFact(newAccount());
    await openDraft('Invented petition');
    fireEvent.click(await screen.findByRole('button', { name: 'Case register' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Change this entry' }));
    fireEvent.change(await screen.findByLabelText('Words'), { target: { value: 'The shop was sealed by order.' } });
    fireEvent.change(screen.getByLabelText('Reason for the change'), { target: { value: 'corrected' } });
    fireEvent.click(within(screen.getByLabelText('Words').closest('form')!).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByLabelText('Words')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Back to this paper' }));

    await openDraft('Invented second paper');
    const line = await screen.findByRole('button', { name: 'Changed in the case register' });
    fireEvent.click(line);
    fireEvent.click(await screen.findByRole('button', { name: 'Use the new words' }));
    await waitFor(() => expect((fake.rows.get('d2')?.body as { facts: { text: string }[] }).facts[0]?.text)
      .toBe('The shop was sealed by order.'));
    expect(screen.queryByRole('button', { name: 'Changed in the case register' })).toBeNull();
  }, 20_000);

  it('deletes the case from both papers, and the second paper can start a new case', async () => {
    const fake = await joinedWithFact(newAccount());
    await openDraft('Invented petition');
    fireEvent.click(await screen.findByRole('button', { name: 'Case register' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this case' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this case' }));
    await waitFor(() => expect(fake.rows.get('d1')?.body).not.toHaveProperty('caseRegister'));
    expect(fake.rows.get('d1')?.body).not.toHaveProperty('caseLink');
    expect(fake.rows.get('d2')?.body).not.toHaveProperty('caseRegister');
    expect(fake.rows.get('d2')?.body).not.toHaveProperty('caseLink');

    await openDraft('Invented second paper');
    fireEvent.click(await screen.findByRole('button', { name: 'Add to a case' }));
    fireEvent.change(await screen.findByLabelText('Name of the case'), { target: { value: 'Invented second case' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start a new case' }));
    await waitFor(() => expect(fake.rows.get('d2')?.body).toMatchObject({ caseRegister: { state: 'in' } }));
  }, 20_000);

  it('starts a new paper from the register, carrying the ticked entry once and linked to the case', async () => {
    const fake = await joinedWithFact(newAccount());
    await openDraft('Invented petition');
    fireEvent.click(await screen.findByRole('button', { name: 'New paper from this case' }));
    expect(await screen.findByText('From the case register')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /^Facts/ })).toBeNull();
    fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(SHOP) }));
    fireEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    await waitFor(() => expect(fake.rows.size).toBe(3));
    const created = [...fake.rows.values()].find((r) => r.meta.id !== 'd1' && r.meta.id !== 'd2');
    const body = created?.body as { facts: { text: string; status: string }[]; caseLink: { root: string } };
    expect(body.facts.filter((f) => f.text === SHOP)).toEqual([expect.objectContaining({ status: 'confirmed' })]);
    expect(body.caseLink.root).toBe('d1');
  }, 20_000);

  it('shows the plain ticks and no register when the register is off', async () => {
    renderFor(newAccount(), twoDrafts(), undefined);
    await openDraft('Invented petition');
    fireEvent.click(await screen.findByRole('button', { name: 'New paper from this case' }));
    expect(await screen.findByRole('checkbox', { name: /^Facts/ })).toBeInTheDocument();
    expect(screen.queryByText('From the case register')).toBeNull();
  }, 20_000);

  it('restores the case from a backup into an account with no cases', async () => {
    const source = newAccount();
    const sourceFake = await joinedWithFact(source);
    expect(sourceFake.rows.get('d1')?.body).toHaveProperty('caseRegister');

    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      created.push(b);
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.type(await screen.findByLabelText('Password'), PASSWORD);
    await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    const file = new File([await (created[0] as Blob).text()], 'arzi.backup.json');

    // The same device, another account: its case store holds no case, so the restore must bring it back.
    cleanup();
    const other = newAccount();
    renderFor(other, [], deps);
    const nav2 = await screen.findByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav2).getByRole('button', { name: 'Backup' }));
    await userEvent.upload(await screen.findByLabelText('Backup file'), file);
    await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
    expect(await screen.findByText('Restored 1 case registers from the backup')).toBeInTheDocument();
    const cases = await openCaseStore(other.sub);
    try {
      expect(await cases.all()).toEqual([expect.objectContaining({ name: expect.objectContaining({ value: 'Invented case' }) })]);
    } finally {
      cases.close();
    }
  }, 20_000);

  it('shows the restored case at once on a draft that was open when the backup was imported', async () => {
    const session = newAccount();
    const draft = record({ id: 'd1', title: 'Invented petition' },
      matterOf({ docTypeId: 'petition', caseLink: { root: 'c1', sourceDraftId: 'c1' } }));
    renderFor(session, [draft], deps);
    await openDraft('Invented petition');
    fireEvent.click(await screen.findByRole('button', { name: 'Case register' }));
    expect(await screen.findByText('The register of this case is not on this device. Sync first.')).toBeInTheDocument();

    const backup = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: [draft], cases: [caseRecordOf({ id: 'c1' })] },
      PASSWORD, { iterations: 1000 });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
    await userEvent.upload(await screen.findByLabelText('Backup file'), new File([JSON.stringify(backup)], 'arzi.backup.json'));
    await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
    fireEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
    await screen.findByText('Restored 1 case registers from the backup');

    await openDraft('Invented petition');
    fireEvent.click(await screen.findByRole('button', { name: 'Case register' }));
    expect(await screen.findByRole('button', { name: 'Delete this case' })).toBeInTheDocument();
    expect(screen.queryByText('The register of this case is not on this device. Sync first.')).toBeNull();
  }, 20_000);
});
