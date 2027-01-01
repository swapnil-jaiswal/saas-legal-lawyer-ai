// Hostile tests for two people on one computer (project Arzi).
//
// One browser, two Google accounts, one after the other and at the same time in two tabs. The rule the tests
// attack: nothing that belongs to A is left on B's screen, in a request, or under a key B reads; an answer for A
// that arrives after the change is dropped; A's autosave never writes into B; A's token is not used after the
// sign-out; an expired sign-in loses no typed text and sends a body once; a backup of A restored in B's account
// asks B first and keeps B's drafts; storage that is blocked or full gives a plain message.
//
// Everything runs on the real code: App, MatterWorkspace, useDrafts, useMatterAutosave, useDrafting, the real
// draft store (IndexedDB through fake-indexeddb), the real relay client, the real device id and the real backup
// encryption. Only the network (fetch), Google sign-in (GoogleAuth), Drive (StartSync) and the clock are fakes.
//
// Every account key is new for each test, so one test can never read the database of another. The database name
// is derived from the key by the real store: two accounts never share it. Nothing here repeats an existing test:
// App.test.tsx covers a store that answers late, a renewal, and the backup's own merges; MatterWorkspace.test.tsx
// covers typing while a call runs. The cases below are about the account boundary.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MeResponse } from '@arzi/core/api';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { encryptBackup } from '@arzi/core/backup';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore, GoogleAuth, GoogleSession, RelayClient } from '../contract';
import { App } from './App';
import { createRelayClient } from '../lib/relayClient';
import { openDraftStore } from '../storage/draftStore';
import { getDeviceId } from './deviceId';
import { createApprovalStore } from './approval';
import { MatterWorkspace } from './MatterWorkspace';
import { subOfToken } from './accountBinding';
import { DEVICE, fakeAuth, fakeStartSync, record } from './appFakes';

const MAIL = 'advocate@example.com'; // the one address this repository allows
const NOW = '2026-12-12T10:00:00.000Z';
const TODAY = '2026-12-12';
const RELAY = 'https://relay.example.com';
const PASSWORD = 'invented-pass'; // invented, long enough for the panel

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const SEARCH_WORD = 'invented eviction notice';

// A busy machine must not fail a test that is only waiting for real work to finish: every wait in this file
// waits for a condition, and this is how long one may take before it counts as a failure.
configure({ asyncUtilTimeout: 4000 });

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'p2', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const matterBody = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });

// ---- accounts, tokens, storage -----------------------------------------------------------------------------

let counter = 0;
const nextOf = (prefix: string): string => `${prefix}-${++counter}`;
/** A new account key for every test: no test reads the store another test wrote. */
const subFor = (label: string): string => `sub-${label}-${++counter}`;

/** Base64url of a JSON value: an ID token is three of these, built from parts at run time. */
const b64url = (value: unknown): string =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** An ID token shaped like Google's, whose subject the account binding can read. */
const idTokenFor = (sub: string): string =>
  `${b64url({ alg: 'none' })}.${b64url({ sub, email: MAIL, email_verified: true })}.${b64url({ signature: 'invented' })}`;

const sessionOf = (sub: string): GoogleSession => ({
  idToken: idTokenFor(sub), email: MAIL, sub, expiresAtMs: 4_000_000_000_000,
});

/** One browser's localStorage: two tabs of one browser share one of these. */
interface Browser {
  map: Map<string, string>;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}
const browserStorage = (): Browser => {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    },
  };
};
const approve = (browser: Browser, ...subs: string[]): void => {
  for (const sub of subs) browser.storage.setItem(`arzi-approved:${sub}`, '1');
};

// ---- the one fake: the network -----------------------------------------------------------------------------

interface Call {
  url: string;
  method: string;
  authorization: string | null;
  body: string;
  signal: AbortSignal | undefined;
}
type Answer = { status: number; json: unknown };
const createWire = (answer: (call: Call) => Answer | Promise<Answer>) => {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      authorization: headers['Authorization'] ?? headers['authorization'] ?? null,
      body: typeof init?.body === 'string' ? init.body : '',
      signal: init?.signal ?? undefined,
    };
    calls.push(call);
    const a = await answer(call);
    return new Response(JSON.stringify(a.json), { status: a.status, headers: { 'content-type': 'application/json' } });
  });
  return { fetchImpl: fetchImpl as unknown as typeof fetch, calls };
};

/** The subject an Authorization header carries, or null. */
const subOf = (authorization: string | null): string | null =>
  authorization === null ? null : subOfToken(authorization.replace(/^Bearer /, ''));

const meResponse = (used: number): MeResponse => ({
  email: MAIL,
  month: '2026-12',
  usage: {
    month: '2026-12',
    drafts: { used, limit: 10, remaining: 10 - used },
    summaryReview: { used: 0, limit: 15, remaining: 15 },
  },
  limits: { pagesPerDocument: 40, followUpsPerDocument: 10, followUpWarnRemaining: 3 },
});
const okMe = (used: number): Answer => ({ status: 200, json: meResponse(used) });
const errorOf = (status: number, code: string): Answer => ({
  status,
  json: { error: { code, message: 'invented failure', retryable: false } },
});
/** /v1/me answers each account from the table; every other route is the caller's. */
const meFor =
  (used: Record<string, number>) =>
  (call: Call): Answer | null =>
    call.url.endsWith('/v1/me') ? okMe(used[subOf(call.authorization) ?? ''] ?? 0) : null;

// ---- one sign-in, mounted -----------------------------------------------------------------------------------

interface MountOptions {
  session: GoogleSession | null;
  browser: Browser;
  answer: (call: Call) => Answer | Promise<Answer>;
  openStore?: (key: string) => Promise<DraftStore>;
  deviceIdFor?: (key: string, storeIsEmpty: boolean) => string;
  container?: HTMLElement;
}

/** One App, wired as main.tsx wires it: the real relay client and the real store, one fake fetch for both. */
const mountSession = (o: MountOptions) => {
  const { auth, emit } = fakeAuth(o.session);
  const wire = createWire(o.answer);
  const openStore = vi.fn(o.openStore ?? ((key: string) => openDraftStore(key)));
  const approval = createApprovalStore(o.browser.storage);
  const sync = fakeStartSync();
  const deviceIdFor = vi.fn(
    o.deviceIdFor ?? ((key: string, storeIsEmpty: boolean) => getDeviceId(o.browser.storage, key, () => nextOf('device'), storeIsEmpty)),
  );
  const relay: RelayClient = createRelayClient({
    baseUrl: RELAY, getIdToken: () => auth.current()?.idToken ?? null, fetchImpl: wire.fetchImpl,
  });
  const view = render(
    <App
      auth={auth as GoogleAuth}
      relay={relay}
      openStore={openStore}
      deviceIdFor={deviceIdFor}
      startSync={sync.startSync}
      clientId="test-client-id"
      today={() => TODAY}
      now={() => NOW}
      newId={() => nextOf('id')}
      approval={approval}
      // The workspace wears the same wiring main.tsx gives it: the current session's token, one way out.
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: RELAY,
        getIdToken: () => auth.current()?.idToken ?? null,
        fetchImpl: wire.fetchImpl,
      }}
    />,
    o.container === undefined ? undefined : { container: o.container },
  );
  return { ...view, auth, emit, wire, openStore, deviceIdFor, sync };
};

const tabIn = async (container: HTMLElement | undefined, label: 'Dates due' | 'Drafts' | 'Backup' | 'Settings'): Promise<void> => {
  const scope = container === undefined ? screen : within(container);
  const nav = await scope.findByRole('navigation', { name: 'Main' });
  await userEvent.click(within(nav).getByRole('button', { name: label }));
};

const seed = async (sub: string, drafts: DraftRecord[]): Promise<DraftStore> => {
  const store = await openDraftStore(sub);
  for (const draft of drafts) await store.put(draft);
  return store;
};

const idsOf = async (store: DraftStore): Promise<string[]> =>
  (await store.all()).map((row) => row.meta.id).sort();

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // The place lives in the address (#/settings after a meter read in Settings): the next test starts at the front.
  window.history.replaceState(null, '', '/');
});

// ---- one tab at a time ---------------------------------------------------------------------------------------

describe('two people, one browser: one tab at a time', () => {
  it("shows nothing of A after B signs in: no draft, no name, no typed text, no usage number", async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    const typedA = `${NAME_A} paid the fee on 5 May 2026.`;
    const aStore = await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody({ bareFacts: typedA }))]);
    const bStore = await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);

    const tab = mountSession({ session: sessionOf(subA), browser, answer: (call) => meFor({ [subA]: 7, [subB]: 2 })(call) ?? errorOf(404, 'not_found') });
    // Review 20: the Continue card shows the newest draft's title too, so the draft's row is found by its button.
    expect(await screen.findByText('Invented A bail plea', { selector: 'button' })).toBeInTheDocument();
    // The usage numbers live in Settings (final polish): they are read there.
    await tabIn(undefined, 'Settings');
    expect(await screen.findByText(/7 of 10 drafts used, 3 left/)).toBeInTheDocument();
    await tabIn(undefined, 'Dates due');

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeInTheDocument();
    expect(screen.queryByText('Invented A bail plea')).not.toBeInTheDocument();

    // B signs in on the same browser, the same tab.
    await act(async () => {
      tab.emit(sessionOf(subB));
    });
    expect(await screen.findByText('Invented B eviction plea', { selector: 'button' })).toBeInTheDocument();

    for (const text of ['Invented A bail plea', typedA, NAME_A, '7 of 10 drafts used']) {
      expect(screen.queryByText(new RegExp(text))).not.toBeInTheDocument();
    }
    await tabIn(undefined, 'Settings');
    expect(await screen.findByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
    expect(screen.queryByText(/7 of 10 drafts used/)).not.toBeInTheDocument();

    // Nothing of A is under a key B reads: not in B's store, not in B's entries of the browser's storage.
    expect(JSON.stringify(await bStore.all())).not.toContain(NAME_A);
    expect(JSON.stringify(await bStore.all())).not.toContain('Invented A bail plea');
    for (const [key, value] of browser.map) {
      if (!key.includes(subB)) continue;
      expect(value).not.toContain('Invented A');
      expect(value).not.toContain(NAME_A);
    }
    // A's own draft is untouched by the whole visit of B.
    expect(await idsOf(aStore)).toEqual(['a1']);
    expect(JSON.stringify(await aStore.get('a1'))).toContain(typedA);
  });

  it('keeps the two tabs apart: A in one tab and B in the other read nothing of each other', async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    const typedA = `${NAME_A} paid the fee on 5 May 2026.`;
    await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody({ bareFacts: typedA }))]);
    await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);

    const one = document.createElement('div');
    const two = document.createElement('div');
    document.body.append(one, two);
    const answer = (call: Call): Answer => meFor({ [subA]: 7, [subB]: 2 })(call) ?? errorOf(404, 'not_found');
    mountSession({ session: sessionOf(subA), browser, answer, container: one });
    mountSession({ session: sessionOf(subB), browser, answer, container: two });

    await waitFor(() => expect(within(one).getByText('Invented A bail plea', { selector: 'button' })).toBeInTheDocument());
    await waitFor(() => expect(within(two).getByText('Invented B eviction plea', { selector: 'button' })).toBeInTheDocument());

    expect(within(one).queryByText('Invented B eviction plea')).toBeNull();
    expect(within(two).queryByText('Invented A bail plea')).toBeNull();
    expect(within(two).queryByText(typedA)).toBeNull();
    await tabIn(one, 'Settings');
    await tabIn(two, 'Settings');
    expect(await within(one).findByText(/7 of 10 drafts used, 3 left/)).toBeInTheDocument();
    expect(await within(two).findByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
    expect(within(one).queryByText(/2 of 10 drafts used/)).toBeNull();
    expect(within(two).queryByText(/7 of 10 drafts used/)).toBeNull();
    await tabIn(one, 'Dates due');
    await tabIn(two, 'Dates due');

    // The device ids are separate keys, one per account, and neither names a draft.
    expect(browser.storage.getItem(`arzi-device-id:${subA}`)).not.toBeNull();
    expect(browser.storage.getItem(`arzi-device-id:${subB}`)).not.toBeNull();
    expect(browser.storage.getItem(`arzi-device-id:${subA}`)).not.toBe(browser.storage.getItem(`arzi-device-id:${subB}`));

    // Signing out in the first tab leaves the second tab alone, and shows nothing of it.
    await userEvent.click(within(one).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(within(one).getByRole('heading', { name: 'Sign in to Arzi' })).toBeInTheDocument());
    expect(within(one).queryByText('Invented B eviction plea')).toBeNull();
    expect(within(two).getByText('Invented B eviction plea', { selector: 'button' })).toBeInTheDocument();
    expect(within(two).queryByText('Invented A bail plea')).toBeNull();
  });

  it("shows no draft of A while B's own list is still being read", async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody())]);
    const realB = await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slowB: DraftStore = {
      ...realB,
      list: async () => {
        await held;
        return realB.list();
      },
    };
    const tab = mountSession({
      session: sessionOf(subA), browser,
      answer: (call) => meFor({ [subA]: 7, [subB]: 2 })(call) ?? errorOf(404, 'not_found'),
      openStore: async (key) => (key === subA ? openDraftStore(subA) : slowB),
    });
    expect(await screen.findByText('Invented A bail plea', { selector: 'button' })).toBeInTheDocument();

    await act(async () => {
      tab.emit(sessionOf(subB));
    });
    // B's list is pending: A's rows must not stand in for it while B's are read.
    await waitFor(() => expect(screen.getByText('Loading drafts…')).toBeInTheDocument());
    expect(screen.queryByText('Invented A bail plea')).not.toBeInTheDocument();

    release();
    expect(await screen.findByText('Invented B eviction plea', { selector: 'button' })).toBeInTheDocument();
    expect(screen.queryByText('Invented A bail plea')).not.toBeInTheDocument();
  });

  it("never shows A's usage number to B when the relay cannot answer for B", async () => {
    // Another Google account is picked while A is signed in: auth.onChange reports B directly.
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody())]);
    await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);

    const answer = (call: Call): Answer => {
      if (!call.url.endsWith('/v1/me')) return errorOf(404, 'not_found');
      return subOf(call.authorization) === subA ? okMe(7) : errorOf(503, 'upstream_unavailable');
    };
    const tab = mountSession({ session: sessionOf(subA), browser, answer });
    // The usage numbers live in Settings (final polish): the check stands there, where a stale counter would show.
    await tabIn(undefined, 'Settings');
    expect(await screen.findByText(/7 of 10 drafts used, 3 left/)).toBeInTheDocument();

    await act(async () => {
      tab.emit(sessionOf(subB));
    });
    // The relay cannot check B: the screen says so, and it must not fall back to A's counter.
    expect(await screen.findByText(/cannot check your usage right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/7 of 10 drafts used/)).not.toBeInTheDocument();
  });
});

// ---- backup of another account -----------------------------------------------------------------------------

describe("a backup of A restored in B's account", () => {
  const uploadA = async (aStore: DraftStore): Promise<File> => {
    const file = await encryptBackup({ schemaVersion: 1, exportedAt: NOW, drafts: await aStore.all() }, PASSWORD, { iterations: 1000 });
    return new File([JSON.stringify(file)], 'arzi.backup.json');
  };
  const importFile = async (file: File): Promise<void> => {
    await tabIn(undefined, 'Backup');
    await userEvent.upload(await screen.findByLabelText('Backup file'), file);
    await userEvent.type(screen.getByLabelText('Backup password'), PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Import backup' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, add these drafts' }));
  };

  it("adds A's drafts to B's store and keeps every draft B already had", async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    const aStore = await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody())]);
    const bStore = await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);
    const file = await uploadA(aStore);

    const tab = mountSession({ session: sessionOf(subB), browser, answer: (call) => meFor({ [subB]: 2 })(call) ?? errorOf(404, 'not_found') });
    await importFile(file);
    await waitFor(async () => expect(await idsOf(bStore)).toEqual(['a1', 'b1']));
    expect(await idsOf(aStore)).toEqual(['a1']);

    await tabIn(undefined, 'Drafts');
    expect(await screen.findByText('Invented A bail plea')).toBeInTheDocument();
    expect(screen.getByText('Invented B eviction plea')).toBeInTheDocument();
    expect(tab.wire.calls.filter((call) => call.authorization !== null && subOf(call.authorization) === subA)).toHaveLength(0);
  });

  it("A's restore failure is not left on B's screen", async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    await seed(subA, [record({ id: 'a1', title: 'Invented A kept draft' }, matterBody())]);
    await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);
    // A backup holding one draft whose write will fail, so the restore is only in part.
    const backup = await encryptBackup({
      schemaVersion: 1, exportedAt: NOW, drafts: [record({ id: 'a9', title: 'Invented A backup draft' }, matterBody())],
    }, PASSWORD, { iterations: 1000 });
    const file = new File([JSON.stringify(backup)], 'arzi.backup.json');

    const realA = await openDraftStore(subA);
    const writesFail = (store: DraftStore): DraftStore => ({
      ...store,
      replaceIf: async (id, expected, next) => {
        if (id === 'a9') throw new Error('invented write failure');
        return store.replaceIf(id, expected, next);
      },
    });
    const openStore = async (key: string): Promise<DraftStore> =>
      key === subA ? writesFail(realA) : openDraftStore(subB);

    const tab = mountSession({ session: sessionOf(subA), browser, answer: (call) => meFor({ [subA]: 7, [subB]: 2 })(call) ?? errorOf(404, 'not_found'), openStore });
    await screen.findByText('Invented A kept draft', { selector: 'button' });
    await importFile(file);
    // The page banner and the Backup panel's own alert both say it, so the sentence is found twice.
    expect(await screen.findAllByText(/not every draft/i)).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { name: 'Sign in to Arzi' });
    await act(async () => {
      tab.emit(sessionOf(subB));
    });
    // B is signed in and has its own counter from the relay, in Settings (final polish).
    await tabIn(undefined, 'Settings');
    expect(await screen.findByText(/2 of 10 drafts used, 8 left/)).toBeInTheDocument();
    expect(screen.queryByText(/not every draft/i)).not.toBeInTheDocument();
    await tabIn(undefined, 'Drafts');
    // The failure belongs to the account that was left.
    expect(screen.queryByText(/not every draft/i)).not.toBeInTheDocument();
    expect(await screen.findByText('Invented B eviction plea')).toBeInTheDocument();
  });
});

// ---- storage that is blocked or full ------------------------------------------------------------------------

describe('browser storage that is blocked or full', () => {
  const closedStorage = () => ({
    getItem: (): string | null => {
      throw new DOMException('invented security error', 'SecurityError');
    },
    setItem: (): void => {
      throw new DOMException('invented security error', 'SecurityError');
    },
    removeItem: (): void => {
      throw new DOMException('invented security error', 'SecurityError');
    },
  });

  it('says plainly that the drafts could not be opened when the browser blocks its storage', async () => {
    const browser = browserStorage();
    const sub = subFor('a');
    await seed(sub, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody())]);
    approve(browser, sub);
    const closed = closedStorage();
    mountSession({
      session: sessionOf(sub), browser,
      answer: (call) => meFor({ [sub]: 1 })(call) ?? errorOf(404, 'not_found'),
      deviceIdFor: (key, storeIsEmpty) => getDeviceId(closed, key, () => nextOf('device'), storeIsEmpty),
    });
    expect(await screen.findByText('The drafts saved on this device could not be opened. Try again.')).toBeInTheDocument();
    // The list is not left saying it is still loading, and the draft itself never appears.
    expect(screen.queryByText('Loading drafts…')).not.toBeInTheDocument();
    expect(screen.queryByText('Invented A bail plea')).not.toBeInTheDocument();
  });

  it('says the same when the browser storage is full', async () => {
    const browser = browserStorage();
    const sub = subFor('a');
    await seed(sub, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody())]);
    approve(browser, sub);
    const full = {
      getItem: () => null,
      setItem: (): void => {
        throw new DOMException('invented quota error', 'QuotaExceededError');
      },
      removeItem: (): void => undefined,
    };
    mountSession({
      session: sessionOf(sub), browser,
      answer: (call) => meFor({ [sub]: 1 })(call) ?? errorOf(404, 'not_found'),
      deviceIdFor: (key, storeIsEmpty) => getDeviceId(full, key, () => nextOf('device'), storeIsEmpty),
    });
    expect(await screen.findByText('The drafts saved on this device could not be opened. Try again.')).toBeInTheDocument();
    expect(screen.queryByText('Loading drafts…')).not.toBeInTheDocument();
  });
});

// ---- the workspace: what A types -------------------------------------------------------------------------------
const sectionBody = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => matterBody({
  bareFacts: `${NAME_A} was dismissed on 3 March 2026.`,
  facts: [{ id: 'f1', text: `${NAME_A} was dismissed on 3 March 2026.`, source: 'bare_facts',
    status: 'confirmed', quote: null, createdAt: NOW }],
  ...over,
});
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const drafts = { used: 1, limit: 10, remaining: 9 };
const modelAnswer = (task: string, requestId: string): Answer => ({
  status: 200,
  json: {
    task, requestId, truncated: false, usage, drafts,
    output: { paragraphs: [{ id: 'mp1', text: 'A paragraph grounded in the confirmed fact.', factIds: ['f1'] }], questions: [] },
  },
});
const openDraftOf = async (container: HTMLElement | undefined, title: string): Promise<void> => {
  await tabIn(container, 'Drafts');
  const scope = container === undefined ? screen : within(container);
  await userEvent.click(await scope.findByRole('button', { name: title }));
  // The body, not only the tab list: the form is there once the record has been read.
  await waitFor(() => expect(scope.getByLabelText('Bare facts')).toBeInTheDocument());
};

/** A wait long enough for the autosave's own one-second idle to have run and its write to have landed. */
const pastTheAutosave = async (ms = 1600): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};

describe("the workspace keeps each account's work to that account", () => {
  it("leaves none of A's typed text, name or search word on B's screen, in B's store or in a request", async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    const typedA = `${NAME_A} paid the fee on 5 May 2026.`;
    const aStore = await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody({ bareFacts: 'A first line.' }))]);
    const bStore = await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);
    const attribution = { text: 'Source attribution', url: 'https://example.com/source' };
    const permissions = { allowModelTransfer: false, allowSessionCache: false };
    const tab = mountSession({
      session: sessionOf(subA), browser,
      answer: (call) => meFor({ [subA]: 3, [subB]: 2 })(call) ?? (call.url.endsWith('/v1/ik/search')
        ? { status: 200, json: { attribution, costMicroUsd: 1, permissions, hits: [] } }
        : errorOf(404, 'not_found')),
    });

    await openDraftOf(undefined, 'Invented A bail plea');
    const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement;
    fireEvent.change(facts, { target: { value: `${typedA} The order was served the next day.` } });

    // A search word of A's, kept in the panel while A works.
    await userEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
    await userEvent.type(screen.getByLabelText('Search Indian Kanoon'), SEARCH_WORD);
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(tab.wire.calls.filter((call) => call.url.endsWith('/v1/ik/search'))).toHaveLength(1));
    expect(screen.getByLabelText('Search Indian Kanoon')).toHaveValue(SEARCH_WORD);
    const beforeSwitch = tab.wire.calls.length;

    // B signs in on the same browser, the same tab.
    await act(async () => {
      tab.emit(sessionOf(subB));
    });
    expect(await screen.findByText('Invented B eviction plea')).toBeInTheDocument();

    const page = document.body.textContent ?? '';
    for (const text of [typedA, SEARCH_WORD, NAME_A, NAME_B]) expect(page).not.toContain(text);
    // Nothing after the change went out with A's word or name, whatever token it carried.
    for (const call of tab.wire.calls.slice(beforeSwitch)) {
      expect(call.body).not.toContain(SEARCH_WORD);
      expect(call.body).not.toContain(NAME_A);
      if (call.authorization !== null) expect(subOf(call.authorization)).toBe(subB);
    }
    expect(JSON.stringify(await bStore.all())).not.toContain(NAME_A);
    expect(JSON.stringify(await bStore.all())).not.toContain(typedA);
    // What A typed is kept, in A's own store, not lost and not moved.
    await waitFor(async () => expect(JSON.stringify(await aStore.get('a1'))).toContain(typedA));
  });

  it("saves A's last typed text into A's store when B signs in before the autosave ran", async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    const typed = `${NAME_A} paid the fee on 5 May 2026.`;
    const aStore = await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody({ bareFacts: 'A line.' }))]);
    const bStore = await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);
    const tab = mountSession({ session: sessionOf(subA), browser, answer: (call) => meFor({ [subA]: 3, [subB]: 2 })(call) ?? errorOf(404, 'not_found') });

    await openDraftOf(undefined, 'Invented A bail plea');
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: typed } });
    // Straight away, before the one-second idle: the account changes.
    await act(async () => {
      tab.emit(sessionOf(subB));
    });
    expect(await screen.findByText('Invented B eviction plea')).toBeInTheDocument();

    await waitFor(async () => {
      const stored = await aStore.get('a1');
      expect(JSON.stringify(stored?.body)).toContain(typed);
    });
    // B's store holds B's draft only, and not one word of A's.
    expect(await idsOf(bStore)).toEqual(['b1']);
    expect(JSON.stringify(await bStore.all())).not.toContain(typed);
    expect(JSON.stringify(await bStore.all())).not.toContain(NAME_A);
  });

  it("drops an answer for A that arrives after B has signed in, and writes nothing", async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    const aStore = await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, sectionBody())]);
    const bStore = await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);

    let release: (answer: Answer) => void = () => undefined;
    const held = new Promise<Answer>((resolve) => {
      release = resolve;
    });
    const tab = mountSession({
      session: sessionOf(subA), browser,
      answer: async (call) => {
        const me = meFor({ [subA]: 3, [subB]: 2 })(call);
        if (me !== null) return me;
        if (call.url.endsWith('/v1/model')) {
          const request = JSON.parse(call.body) as { requestId: string; task: string };
          return held.then(() => modelAnswer(request.task, request.requestId));
        }
        return errorOf(404, 'not_found');
      },
    });

    await openDraftOf(undefined, 'Invented A bail plea');
    await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await waitFor(() => expect(tab.wire.calls.filter((call) => call.url.endsWith('/v1/model'))).toHaveLength(1));

    // The change of account, then the answer that belongs to A arrives.
    await act(async () => {
      tab.emit(sessionOf(subB));
    });
    expect(await screen.findByText('Invented B eviction plea')).toBeInTheDocument();
    const beforeA = JSON.stringify(await aStore.get('a1'));

    await act(async () => {
      release(modelAnswer('draft_section', 'request-1'));
    });
    await pastTheAutosave();

    expect(JSON.stringify(await aStore.get('a1'))).toBe(beforeA);
    expect((await aStore.all()).some((row) => row.meta.title.includes('conflict copy'))).toBe(false);
    expect(JSON.stringify(await bStore.all())).not.toContain('A paragraph grounded in the confirmed fact.');
    expect(screen.queryByText('A paragraph grounded in the confirmed fact.')).not.toBeInTheDocument();
    // One press, one body: nothing was sent a second time.
    expect(tab.wire.calls.filter((call) => call.url.endsWith('/v1/model'))).toHaveLength(1);
  });
  it('shows no judgment text of A once B is signed in: not on screen, not under a key', async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    const DOC_TEXT = 'Invented judgment first line.\n\nThe order is void for want of notice.\n\nLast line.';
    const docMeta = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court',
      date: '2001-01-01', citations: ['(2001) 1 INV 1'] };
    const authority = { id: 'a1', ikDocId: '4242', title: docMeta.title, citation: docMeta.citations[0]!,
      court: docMeta.court, date: docMeta.date, fetchedAt: NOW };
    const aStore = await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody({
      authorities: [{ authority, identity: 'pending' as const, source: 'search' as const, addedAt: NOW, passages: [] }],
    }))]);
    const bStore = await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, emptyMatter())]);
    approve(browser, subA, subB);
    expect(await idsOf(aStore)).toEqual(['a1']); // A's own draft is where it was, before anything else runs
    const attribution = { text: 'Source attribution', url: 'https://example.com/source' };
    const permissions = { allowModelTransfer: false, allowSessionCache: true };
    const tab = mountSession({
      session: sessionOf(subA), browser,
      answer: (call) => {
        const me = meFor({ [subA]: 3, [subB]: 2 })(call);
        if (me !== null) return me;
        if (call.url.endsWith('/v1/ik/meta')) return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta } };
        if (call.url.endsWith('/v1/ik/doc')) {
          return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta, text: DOC_TEXT } };
        }
        if (call.url.endsWith('/v1/ik/fragment')) return { status: 200, json: { attribution, costMicroUsd: 1, permissions, found: true, fragments: [] } };
        return errorOf(404, 'not_found');
      },
    });

    await openDraftOf(undefined, 'Invented A bail plea');
    await userEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
    const list = await screen.findByRole('list', { name: 'Authorities' });
    await userEvent.click(within(list).getByRole('button', { name: 'Open' }));
    const viewer = await screen.findByRole('region', { name: 'Judgment text' });
    expect(viewer.textContent).toContain('void for want of notice');

    await act(async () => {
      tab.emit(sessionOf(subB));
    });
    expect(await screen.findByText('Invented B eviction plea')).toBeInTheDocument();

    const page = document.body.textContent ?? '';
    expect(page).not.toContain('void for want of notice');
    expect(page).not.toContain('Invented judgment first line');
    for (const [key, value] of browser.map) expect(`${key}=${value}`).not.toContain('want of notice');
    expect(JSON.stringify(await bStore.all())).not.toContain('want of notice');
  });

  it('keeps the other direction too: nothing of B is left for A', async () => {
    const browser = browserStorage();
    const subA = subFor('a');
    const subB = subFor('b');
    const typedB = `${NAME_B} signed the order on 6 June 2026.`;
    const aStore = await seed(subA, [record({ id: 'a1', title: 'Invented A bail plea' }, matterBody())]);
    const bStore = await seed(subB, [record({ id: 'b1', title: 'Invented B eviction plea' }, matterBody({ bareFacts: 'B line.' }))]);
    approve(browser, subA, subB);
    const tab = mountSession({ session: sessionOf(subB), browser, answer: (call) => meFor({ [subA]: 3, [subB]: 2 })(call) ?? errorOf(404, 'not_found') });

    await openDraftOf(undefined, 'Invented B eviction plea');
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: typedB } });
    await act(async () => {
      tab.emit(sessionOf(subA));
    });
    expect(await screen.findByText('Invented A bail plea')).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toContain(typedB);
    expect(document.body.textContent ?? '').not.toContain(NAME_B);
    expect(JSON.stringify(await aStore.all())).not.toContain(typedB);
    await waitFor(async () => expect(JSON.stringify(await bStore.get('b1'))).toContain(typedB));
  });

  it('says plainly that the change was not saved when the store is full while drafting', async () => {
    const sub = subFor('a');
    const real = await seed(sub, [record({ id: 'd1', title: 'Invented A bail plea' }, matterBody({ bareFacts: 'A line.' }))]);
    const full: DraftStore = {
      ...real,
      replaceIf: async () => {
        throw new DOMException('invented quota error', 'QuotaExceededError');
      },
    };
    const wire = createWire(() => modelAnswer('draft_section', 'request-1'));
    mountWorkspace({ store: full, idToken: () => null, accountKey: sub, fetchImpl: wire.fetchImpl });
    const typed = `${NAME_A} paid the fee late.`;
    fireEvent.change(await screen.findByLabelText('Bare facts'), { target: { value: typed } });
    expect(await screen.findByText('Your change was not saved. Your draft is as it was before. Try again.', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByLabelText('Bare facts')).toHaveValue(typed);
    expect(JSON.stringify(await real.get('d1'))).not.toContain(typed);
  });
});

// ---- tokens and expiry ---------------------------------------------------------------------------------------

/** The workspace alone, on the real store: the account boundary is what is under test. */
const mountWorkspace = (o: {
  store: DraftStore;
  idToken: () => string | null;
  accountKey: string;
  fetchImpl: typeof fetch;
}) => render(
  <MatterWorkspace
    draftId="d1"
    store={o.store}
    deviceId={DEVICE}
    templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl={RELAY}
    getIdToken={o.idToken}
    accountKey={o.accountKey}
    fetchImpl={o.fetchImpl}
    now={() => NOW}
    newId={() => nextOf('id')}
    onRelayCall={() => undefined}
    onClose={() => undefined}
  />,
);

const sendSection = async (): Promise<void> => {
  // The body, not only the tab strip: the strip is drawn while the record is still being read, and the body replaces it.
  await screen.findByLabelText('Bare facts');
  await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
  fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
  await screen.findByRole('region', { name: 'What will be sent' });
  fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
};

describe('the token of one account is never spent on another', () => {
  it("stops when another account's token replaces A's between the preview and the send", async () => {
    const subA = subFor('a');
    const subB = subFor('b');
    const store = await seed(subA, [record({ id: 'd1', title: 'Invented A bail plea' }, sectionBody())]);
    const wire = createWire(() => modelAnswer('draft_section', 'request-1'));
    // The token is read again for every request: this is the window between the change of account and the unmount.
    let token: string | null = sessionOf(subA).idToken;
    mountWorkspace({ store, idToken: () => token, accountKey: subA, fetchImpl: wire.fetchImpl });

    await screen.findByLabelText('Bare facts');
    await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    // B is signed in now, and this workspace's preview is still on screen.
    token = sessionOf(subB).idToken;
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);

    await waitFor(() => expect(screen.getAllByText(/sign in again/i).length).toBeGreaterThan(0));
    expect(wire.calls).toHaveLength(0);
    expect(JSON.stringify((await store.get('d1'))?.body)).not.toContain('A paragraph grounded in the confirmed fact.');
  });

  it("sends nothing with a token of another account, and says so in plain words", async () => {
    const subA = subFor('a');
    const subB = subFor('b');
    const store = await seed(subA, [record({ id: 'd1', title: 'Invented A bail plea' }, sectionBody())]);
    const wire = createWire(() => modelAnswer('draft_section', 'request-1'));
    // A workspace opened while another account's token is current: it sends nothing at all.
    mountWorkspace({ store, idToken: () => sessionOf(subB).idToken, accountKey: subA, fetchImpl: wire.fetchImpl });

    await sendSection();
    // The same sentence stands in the workspace's notice and in the sections screen.
    await waitFor(() => expect(screen.getAllByText(/sign in again/i).length).toBeGreaterThan(0));
    expect(wire.calls).toHaveLength(0);
    const stored = await store.get('d1');
    expect(JSON.stringify(stored?.body)).not.toContain('A paragraph grounded in the confirmed fact.');
  });

  it("sends nothing and keeps the typed text when the sign-in has expired in the middle of drafting", async () => {
    const subA = subFor('a');
    const store = await seed(subA, [record({ id: 'd1', title: 'Invented A bail plea' }, sectionBody())]);
    const wire = createWire(() => modelAnswer('draft_section', 'request-1'));
    // The auth module answers no token once the session has expired; the screen is not told until it acts.
    mountWorkspace({ store, idToken: () => null, accountKey: subA, fetchImpl: wire.fetchImpl });

    fireEvent.change(await screen.findByLabelText('Bare facts'), { target: { value: `${NAME_A} paid the fee late.` } });
    await sendSection();
    await waitFor(() => expect(screen.getAllByText(/sign in again/i).length).toBeGreaterThan(0));
    expect(wire.calls).toHaveLength(0);
    // No text was lost: the autosave put the last typed words in the store.
    await waitFor(async () => expect(JSON.stringify(await store.get('d1'))).toContain('paid the fee late.'));
  });

  it("keeps the typed text and sends the body once when the relay says the token has expired", async () => {
    const browser = browserStorage();
    const sub = subFor('a');
    const store = await seed(sub, [record({ id: 'd1', title: 'Invented A bail plea' }, sectionBody())]);
    approve(browser, sub);
    let meCalls = 0;
    const tab = mountSession({
      session: sessionOf(sub), browser,
      answer: (call) => {
        if (call.url.endsWith('/v1/me')) {
          meCalls += 1;
          return meCalls === 1 ? okMe(4) : errorOf(401, 'unauthenticated');
        }
        if (call.url.endsWith('/v1/model')) return errorOf(401, 'unauthenticated');
        return errorOf(404, 'not_found');
      },
    });
    await openDraftOf(undefined, 'Invented A bail plea');
    fireEvent.change(screen.getByLabelText('Bare facts'), { target: { value: `${NAME_A} paid the fee late.` } });
    await sendSection();

    // The relay refuses the expired token and the app signs out; the workspace leaves.
    expect(await screen.findByRole('heading', { name: 'Sign in to Arzi' })).toBeInTheDocument();
    await waitFor(async () => expect(JSON.stringify(await store.get('d1'))).toContain('paid the fee late.'));
    expect(tab.wire.calls.filter((call) => call.url.endsWith('/v1/model'))).toHaveLength(1);
    // Nothing of A's goes out after the sign-out, with any token.
    const afterModel = tab.wire.calls.slice(tab.wire.calls.findIndex((call) => call.url.endsWith('/v1/model')) + 1);
    for (const call of afterModel) {
      if (call.authorization === null) continue;
      expect(subOf(call.authorization)).toBe(sub);
      expect(call.url).not.toContain('/v1/model');
    }
  });

  it("aborts A's open request at the sign-out and starts nothing afterwards", async () => {
    const browser = browserStorage();
    const sub = subFor('a');
    await seed(sub, [record({ id: 'd1', title: 'Invented A bail plea' }, sectionBody())]);
    approve(browser, sub);
    let release: (answer: Answer) => void = () => undefined;
    const held = new Promise<Answer>((resolve) => {
      release = resolve;
    });
    const tab = mountSession({
      session: sessionOf(sub), browser,
      answer: async (call) => {
        const me = meFor({ [sub]: 4 })(call);
        if (me !== null) return me;
        if (call.url.endsWith('/v1/model')) return held;
        return errorOf(404, 'not_found');
      },
    });
    await openDraftOf(undefined, 'Invented A bail plea');
    await sendSection();
    await waitFor(() => expect(tab.wire.calls.filter((call) => call.url.endsWith('/v1/model'))).toHaveLength(1));
    const modelCall = tab.wire.calls.find((call) => call.url.endsWith('/v1/model'))!;
    expect(modelCall.signal?.aborted).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { name: 'Sign in to Arzi' });
    // The request in flight is stopped where it stands: its signal is aborted.
    await waitFor(() => expect(modelCall.signal?.aborted).toBe(true));
    const callsAtSignOut = tab.wire.calls.length;
    await act(async () => {
      release(modelAnswer('draft_section', 'request-1'));
    });
    await pastTheAutosave(300);
    // No new request left with A's token after the sign-out.
    for (const call of tab.wire.calls.slice(callsAtSignOut)) {
      if (call.authorization === null) continue;
      expect(subOf(call.authorization)).not.toBe(sub);
    }
  });
});
