// The case register in the real App, in the steps the flow file leaves out: the restore notice of a backup whose register is
// off, the paper list of a case, the register flags in the download checks, a register that cannot be read, and the
// version of the backup file. Each test signs in with its own account, so its case database is
// empty and no test sees another's case. Each walks many screens of the whole app, so it gets the longer limit.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matterOf, paperFact } from '@arzi/core/caseFixtures';
import { decryptBackup } from '@arzi/core/backup';
import { translate } from '@arzi/core/i18n';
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
const en = (key: string, params?: Record<string, string | number>): string => translate('en', key, params);
const NOT_RESTORED = en('case_register.not_restored_off');
const DOWNLOAD = en('stagesix_check.download_button');
// A blocking check is named in the open verdict above the download, under this list's name.
const BLOCKERS = en('design_m.blockers_label');
const PAPERS = en('case_register.papers_heading');

// One account per test: the case store is keyed by the sub, so a new sub starts with no cases.
let accountNo = 0;
const newAccount = (): GoogleSession => {
  accountNo += 1;
  return { ...sessionA, idToken: `fake-id-token-more-${accountNo}`, sub: `sub-more-${accountNo}` };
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

// The backup file the app makes, read from the blob it hands to the browser to download.
const blobs: Blob[] = [];
const exportBackup = async (): Promise<File> => {
  const before = blobs.length;
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
  await userEvent.type(await screen.findByLabelText('Password'), PASSWORD);
  await userEvent.type(screen.getByLabelText('Confirm password'), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: 'Export backup' }));
  await vi.waitFor(() => expect(blobs).toHaveLength(before + 1));
  return new File([await (blobs[before] as Blob).text()], 'arzi.backup.json');
};

const restoreFrom = async (file: File): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Backup' }));
  await userEvent.upload(await screen.findByLabelText('Backup file'), file);
  await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
  await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Yes, add these drafts' }));
};

/** The article of one paper in the paper list of the case page. */
const paperRow = async (title: string): Promise<HTMLElement> => {
  const heading = await screen.findByRole('heading', { name: PAPERS });
  return within(heading.closest('section') as HTMLElement).getByRole('heading', { name: title }).closest('article') as HTMLElement;
};

beforeEach(() => {
  localStorage.clear();
  openStore.mockClear();
  blobs.length = 0;
  window.history.replaceState(null, '', '/');
  URL.createObjectURL = vi.fn((b: Blob) => {
    blobs.push(b);
    return 'blob:test';
  });
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe('the case register in the app, beyond the flow', () => {
  it('says the case register of a backup was not restored when the switch is off, and not when it is on', async () => {
    const source = newAccount();
    await joinedWithFact(source);
    const withCases = await exportBackup();
    cleanup();

    // The switch is off: the drafts come back, the cases stay in the file, and that is said.
    const off = renderFor(newAccount(), [], undefined);
    await restoreFrom(withCases);
    expect(await screen.findByText(NOT_RESTORED)).toBeInTheDocument();
    expect([...off.rows.values()].map((one) => one.meta.title).sort()).toEqual(['Invented petition', 'Invented second paper']);
    cleanup();

    // The switch is on: the case comes back, and the notice is not shown.
    renderFor(newAccount(), [], deps);
    await restoreFrom(withCases);
    expect(await screen.findByText(en('case_register.restored', { count: 1 }))).toBeInTheDocument();
    expect(screen.queryByText(NOT_RESTORED)).toBeNull();
    cleanup();

    // A backup with no case never shows the notice, even with the switch off.
    renderFor(newAccount(), twoDrafts(), deps);
    const withoutCases = await exportBackup();
    cleanup();
    const plain = renderFor(newAccount(), [], undefined);
    await restoreFrom(withoutCases);
    await waitFor(() => expect(plain.rows.size).toBe(2));
    await settle(50);
    expect(screen.queryByText(NOT_RESTORED)).toBeNull();
  }, 60_000);

  it('names both papers on the case page, and pressing the other paper opens it', async () => {
    await joinedWithFact(newAccount());
    await openDraft('Invented petition');
    fireEvent.click(await screen.findByRole('button', { name: 'Case register' }));
    expect(within(await paperRow('Invented petition')).getByRole('button', { name: en('authorities.open') })).toBeInTheDocument();
    expect(await paperRow('Invented second paper')).toBeInTheDocument();

    fireEvent.click(within(await paperRow('Invented second paper')).getByRole('button', { name: en('authorities.open') }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: PAPERS })).toBeNull());
    await openDraft('Invented second paper');
    expect(await screen.findByRole('button', { name: 'Case register' })).toBeInTheDocument();
  }, 20_000);

  it('shows an undecided register change in the download checks, and drops it once the advocate answers', async () => {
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
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    const checks = await screen.findByRole('list', { name: BLOCKERS });
    expect(within(checks).getByText(en('export_panel.check.register_undecided'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: DOWNLOAD })).toBeDisabled();

    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    fireEvent.click(await screen.findByRole('button', { name: en('case_register.flags_heading') }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use the new words' }));
    await waitFor(() => expect((fake.rows.get('d2')?.body as { facts: { text: string }[] }).facts[0]?.text)
      .toBe('The shop was sealed by order.'));

    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await waitFor(() => {
      const list = screen.queryByRole('list', { name: BLOCKERS });
      if (list !== null) expect(within(list).queryByText(en('export_panel.check.register_undecided'))).toBeNull();
    });
  }, 25_000);

  it('holds the download and offers no file when the case register cannot be read', async () => {
    const session = newAccount();
    const fake = await joinedWithFact(session);
    cleanup();

    const unreadable: CaseRegisterDeps = { openStore: vi.fn(async () => { throw new Error('unreadable'); }) };
    renderFor(session, [...fake.rows.values()], unreadable);
    await openDraft('Invented petition');
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    const checks = await screen.findByRole('list', { name: BLOCKERS });
    expect(within(checks).getByText(en('export_panel.check.register_unread'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: DOWNLOAD })).toBeDisabled();
    expect(screen.getByText(en('export_panel.download_off_blocked'))).toBeInTheDocument();
  }, 20_000);

  it('writes the cases into the backup file as version 2, and a backup with no case as version 1', async () => {
    await joinedWithFact(newAccount());
    const withCases = await exportBackup();
    const withCasesJson = JSON.parse(await withCases.text()) as Record<string, unknown>;
    expect(withCasesJson.version).toBe(2);
    const held = await decryptBackup(withCasesJson, PASSWORD);
    expect(held.cases).toHaveLength(1);
    cleanup();

    renderFor(newAccount(), twoDrafts(), deps);
    const plain = await exportBackup();
    const plainJson = JSON.parse(await plain.text()) as Record<string, unknown>;
    expect(plainJson.version).toBe(1);
    expect((await decryptBackup(plainJson, PASSWORD)).cases).toBeUndefined();
  }, 30_000);

  it('takes a paper out of the case and puts it back, and its entries keep their links', async () => {
    const fake = await joinedWithFact(newAccount());
    const linksBefore = structuredClone(fake.rows.get('d2')?.body);
    await openDraft('Invented petition');
    fireEvent.click(await screen.findByRole('button', { name: 'Case register' }));

    fireEvent.click(within(await paperRow('Invented second paper')).getByRole('button', { name: en('case_register.take_out') }));
    fireEvent.click(await within(await paperRow('Invented second paper'))
      .findByRole('button', { name: en('case_register.take_out_undo') }));
    expect(await within(await paperRow('Invented second paper'))
      .findByRole('button', { name: en('case_register.take_out') })).toBeInTheDocument();

    const body = fake.rows.get('d2')?.body as Record<string, unknown>;
    expect(body.caseRegister).toEqual((linksBefore as Record<string, unknown>).caseRegister);
    expect(body.caseLink).toEqual((linksBefore as Record<string, unknown>).caseLink);
    expect(body.facts).toEqual((linksBefore as Record<string, unknown>).facts);
  }, 20_000);
});
