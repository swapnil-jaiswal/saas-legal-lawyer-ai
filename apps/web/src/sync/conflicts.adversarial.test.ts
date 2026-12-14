// Adversarial plays for Drive sync. A fake Google Drive sits behind a fake network; the Drive client, the sync, the
// merge and the draft store are the real code. Only the network, the clock and the new ids are fakes.
//
// The plays: two devices editing one draft offline, a deletion meeting an edit, a third device that synced days ago,
// three devices at once, clocks hours apart, a sign-out and an account change in the middle of a run, a damaged file,
// a full storage, an upload answered twice, an upload whose answer was lost after it stored the file, every refusal
// Drive can answer with, and one account never seeing another's drafts.
//
// After every play: every text typed offline is still there (in the draft or in a conflict copy), the devices hold the
// same records after one more sync, each record has exactly one Drive file, and a further round writes nothing.
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { bumpVersion, mergeDrafts } from '@arzi/core/drafts';
import { DriveAccountError, type DraftStore, type SyncReport } from '../contract';
import { openDraftStore } from '../storage/draftStore';
import { useMatterAutosave } from '../app/useMatterAutosave';
import { createDriveApi } from './drive';
import { syncDrafts } from './sync';

const EXPECTED = 'advocate@example.com';
// Any other address is assembled at run time so the repository holds only the one placeholder address.
const OTHER_EMAIL = ['other.advocate', 'example.org'].join('@');

/** The Drive call a refusal or a pause belongs to. */
type Op = 'about' | 'list' | 'download' | 'upload' | 'remove';

const BASE_AT = '2026-12-01T10:00:00.000Z';
const CLOCK = '2026-12-12T10:00:00.000Z';
// One play may not make more requests than this: a run that never stops fails the test instead of hanging it.
const CALL_LIMIT = 4000;

const rec = (id: string, versions: Record<string, number>, text: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title: `Invented draft ${id}`,
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: BASE_AT,
    updatedAt: BASE_AT,
    versions,
    revision: Object.values(versions).reduce((total, count) => total + count, 0),
    deleted: false,
  },
  body: { text },
});

/** The same draft saved once more on `device`, holding `text`. */
const edit = (record: DraftRecord, device: string, text: string, at: string): DraftRecord => ({
  ...record,
  meta: bumpVersion(record.meta, device, at),
  body: { text },
});

/** The same draft deleted on `device`; the body stays, as the store keeps a tombstone whole. */
const tombstone = (record: DraftRecord, device: string, at: string): DraftRecord => ({
  ...record,
  meta: { ...bumpVersion(record.meta, device, at), deleted: true },
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** One file of the fake Drive: the properties Drive lists and the bytes it downloads. */
interface StoredFile {
  draftId: string;
  revision: number;
  updatedAt: string;
  payload: string;
}

/** The last JSON object in a multipart part. */
const partJson = (part: string): unknown => {
  const start = part.indexOf('{');
  const end = part.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('a multipart part held no JSON');
  return JSON.parse(part.slice(start, end + 1));
};

/**
 * A fake Google Drive: files kept in memory, immutable (an upload always creates a new one), one hidden folder per
 * Google account. It can be slow, offline, refuse with any status, answer a listing with the same page twice, store an
 * upload twice, store an upload and then lose the answer, and serve a damaged file.
 */
const driveServer = () => {
  const folders = new Map<string, Map<string, StoredFile>>();
  const calls: string[] = [];
  const faults: { op: Op; status: number; left: number }[] = [];
  const damaged = new Set<string>();
  const holds: { op: Op; entered: () => void; release: Promise<void>; used: boolean }[] = [];
  const emails: Record<string, string> = { 'token-one': EXPECTED, 'token-two': OTHER_EMAIL };
  let seq = 0;
  let offline = false;
  let samePageTwice = false;
  let uploadStoredTwice = false;
  let uploadLosesAnswer = false;

  const folder = (account: string): Map<string, StoredFile> => {
    const found = folders.get(account);
    if (found !== undefined) return found;
    const created = new Map<string, StoredFile>();
    folders.set(account, created);
    return created;
  };

  const accountOf = (token: string): string => (token === 'token-two' ? 'two' : 'one');
  const idOf = (record: DraftRecord): string => record.meta.id;

  const store = (account: string, record: DraftRecord): string => {
    seq += 1;
    const fileId = `file-${String(seq).padStart(4, '0')}`;
    folder(account).set(fileId, {
      draftId: idOf(record),
      revision: record.meta.revision,
      updatedAt: record.meta.updatedAt,
      payload: JSON.stringify(record),
    });
    return fileId;
  };

  const resource = (fileId: string, file: StoredFile) => ({
    id: fileId,
    name: `draft-${file.draftId}.json`,
    appProperties: {
      draftId: file.draftId,
      revision: String(file.revision),
      updatedAt: file.updatedAt,
    },
  });

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const headers = new Headers(input instanceof Request ? input.headers : init?.headers);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const op: Op = url.pathname.endsWith('/about')
      ? 'about'
      : method === 'POST'
        ? 'upload'
        : method === 'DELETE'
          ? 'remove'
          : url.searchParams.get('alt') === 'media'
            ? 'download'
            : 'list';
    const target = decodeURIComponent(url.pathname.split('/').pop() ?? '');
    calls.push(op === 'download' || op === 'remove' ? `${op}:${target}` : op);
    if (calls.length > CALL_LIMIT) throw new Error('the fake Drive was asked too often: the run does not stop');

    const hold = holds.find((candidate) => candidate.op === op && !candidate.used);
    if (hold !== undefined) {
      hold.used = true;
      hold.entered();
      await hold.release;
    }

    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (signal?.aborted === true) {
      const stopped = new Error('the request was stopped');
      stopped.name = 'AbortError';
      throw stopped;
    }
    if (offline) throw new TypeError('fetch failed');

    const fault = faults.find((candidate) => candidate.op === op && candidate.left > 0);
    if (fault !== undefined) {
      fault.left -= 1;
      return json({ error: { message: 'an invented refusal' } }, fault.status);
    }

    const token = (headers.get('Authorization') ?? '').replace(/^Bearer /, '');
    const account = accountOf(token);
    const files = folder(account);

    if (op === 'about') return json({ user: { emailAddress: emails[token] ?? '' } });

    if (op === 'list') {
      const body: { files: unknown[]; nextPageToken?: string } = {
        files: [...files.entries()].map(([fileId, file]) => resource(fileId, file)),
      };
      // The same page with the same token forever: a client that does not notice lists forever.
      if (samePageTwice) body.nextPageToken = 'the-same-page-again';
      return json(body);
    }

    if (op === 'download') {
      const file = files.get(target);
      if (file === undefined) return json({ error: { message: 'no such file' } }, 404);
      // A damaged file: the bytes are not a draft record, though the properties still look right.
      if (damaged.has(target)) return json({ schemaVersion: 1, meta: { id: 'd1' } });
      return new Response(file.payload, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    if (op === 'upload') {
      const boundary = /boundary=(.+)$/.exec(headers.get('Content-Type') ?? '')?.[1] ?? '';
      const body = typeof init?.body === 'string' ? init.body : '';
      const record = partJson(body.split(`--${boundary}`)[2] ?? '') as DraftRecord;
      const stored = store(account, record);
      const answer = resource(stored, folder(account).get(stored) as StoredFile);
      // The answer to one request made twice: the same record lands in two files.
      if (uploadStoredTwice) {
        uploadStoredTwice = false;
        store(account, record);
      }
      // The file is stored, then the answer is lost on the way back.
      if (uploadLosesAnswer) {
        uploadLosesAnswer = false;
        throw new TypeError('fetch failed');
      }
      return json(answer);
    }

    // remove
    if (!files.has(target)) return json({ error: { message: 'no such file' } }, 404);
    files.delete(target);
    return new Response(null, { status: 204 });
  };

  return {
    fetch: fetchImpl,
    calls,
    /** Puts a record on Drive and answers the id of the file that holds it. */
    add: (record: DraftRecord, account = 'one'): string => store(account, record),
    /** Makes a file's bytes unreadable while its properties stay valid. */
    damage: (fileId: string): void => void damaged.add(fileId),
    /** Puts readable bytes back into a damaged file. */
    repair: (fileId: string, record: DraftRecord): void => {
      damaged.delete(fileId);
      const file = folder('one').get(fileId);
      if (file !== undefined) {
        file.payload = JSON.stringify(record);
        file.draftId = record.meta.id;
        file.revision = record.meta.revision;
        file.updatedAt = record.meta.updatedAt;
      }
    },
    records: (account = 'one'): DraftRecord[] =>
      [...folder(account).values()].map((file) => JSON.parse(file.payload) as DraftRecord),
    texts: (account = 'one'): string[] =>
      [...folder(account).values()]
        .map((file) => (JSON.parse(file.payload) as DraftRecord).body.text)
        .filter((text): text is string => typeof text === 'string'),
    count: (account = 'one'): number => folder(account).size,
    fault: (op: Op, status: number, times = 1): void => void faults.push({ op, status, left: times }),
    clearFaults: (): void => void faults.splice(0, faults.length),
    /** Back to a healthy Drive: no refusal, no outage, no doubled or lost answer (a one-shot nobody used). */
    reset: (): void => {
      faults.splice(0, faults.length);
      offline = false;
      samePageTwice = false;
      uploadStoredTwice = false;
      uploadLosesAnswer = false;
      holds.splice(0, holds.length);
    },
    setOffline: (value: boolean): void => void (offline = value),
    repeatListPage: (): void => void (samePageTwice = true),
    answerUploadTwice: (): void => void (uploadStoredTwice = true),
    loseUploadAnswer: (): void => void (uploadLosesAnswer = true),
    /**
     * Holds the next request of that kind until released, so a run can be caught in flight. The entered promise
     * resolves when the request arrives; the ten-second failure guard only keeps a wrong test from hanging.
     */
    hold: (op: Op): { entered: Promise<void>; release: () => void } => {
      let enter: () => void = () => undefined;
      const entered = new Promise<void>((resolve) => {
        enter = resolve;
      });
      let letGo: () => void = () => undefined;
      const release = new Promise<void>((resolve) => {
        letGo = resolve;
      });
      holds.push({ op, entered: enter, release, used: false });
      return { entered, release: () => letGo() };
    },
  };
};

type DriveServer = ReturnType<typeof driveServer>;

let storeSeq = 0;
const newStore = (): Promise<DraftStore> => openDraftStore(`conflicts-adversarial-${(storeSeq += 1)}`);

/** The store the browser gives a signed-in account, holding `records`. */
const storeWith = async (records: DraftRecord[]): Promise<DraftStore> => {
  const store = await newStore();
  for (const record of records) await store.put(structuredClone(record));
  return store;
};

let copySeq = 0;

/** One device: its real local store, its own Drive client and the real sync. */
const device = (
  name: string,
  store: DraftStore,
  server: DriveServer,
  options: { email?: string; now?: string; token?: () => string } = {},
) => {
  const clock = options.now ?? CLOCK;
  const email = options.email ?? EXPECTED;
  const token = options.token ?? (() => 'token-one');
  return {
    name,
    store,
    async sync(run: { signal?: AbortSignal; token?: () => string } = {}): Promise<SyncReport> {
      const api = createDriveApi({
        getAccessToken: async () => (run.token ?? token)(),
        expectedEmail: email,
        fetchImpl: server.fetch,
        signal: run.signal,
      });
      return syncDrafts(store, api, mergeDrafts, () => clock, () => `${name}-copy-${(copySeq += 1)}`, {
        deviceId: name,
        signal: run.signal,
      });
    },
  };
};

type Play = ReturnType<typeof device>;

const recordsOf = async (store: DraftStore): Promise<string[]> =>
  (await store.all()).map((record) => JSON.stringify(record)).sort();

const liveTexts = async (store: DraftStore): Promise<string[]> =>
  (await store.all())
    .filter((record) => !record.meta.deleted)
    .map((record) => String(record.body.text));

const allTexts = async (store: DraftStore): Promise<string[]> =>
  (await store.all()).map((record) => String(record.body.text)).sort();

const expectSameRecords = async (plays: Play[]): Promise<void> => {
  const first = await recordsOf(plays[0]!.store);
  for (const play of plays.slice(1)) expect(await recordsOf(play.store)).toEqual(first);
};

/** Syncs every device in turn until a whole round changes nothing. A copy loop never becomes quiet and fails here. */
const settle = async (plays: Play[], rounds = 6): Promise<number> => {
  let previous = await Promise.all(plays.map((play) => recordsOf(play.store)));
  for (let round = 1; round <= rounds; round += 1) {
    for (const play of plays) await play.sync();
    const current = await Promise.all(plays.map((play) => recordsOf(play.store)));
    if (JSON.stringify(current) === JSON.stringify(previous)) return round;
    previous = current;
  }
  throw new Error(`the devices did not agree after ${rounds} rounds: a loop of copies`);
};

/** Every record of the store has exactly one Drive file, and that file holds exactly that record. */
const expectDriveMatchesStore = async (server: DriveServer, store: DraftStore, account = 'one'): Promise<void> => {
  const local = (await store.all()).map((record) => JSON.stringify(record)).sort();
  const remote = server
    .records(account)
    .map((record) => JSON.stringify(record))
    .sort();
  expect(remote).toEqual(local);
};

const expectTextsKept = async (store: DraftStore, texts: string[]): Promise<void> => {
  const held = await liveTexts(store);
  for (const text of texts) expect(held).toContain(text);
};

/** The text the draft id `id` holds locally, tombstone or not, or null. */
const draftText = async (store: DraftStore, id: string): Promise<string | null> => {
  const record = await store.get(id);
  return record === null ? null : String(record.body.text);
};

describe('two devices and one draft', () => {
  it('keeps both texts when both devices edit the same draft offline and sync in turn', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const a = await storeWith([edit(base, 'A', 'text typed on A', '2026-12-02T10:00:00.000Z')]);
    const b = await storeWith([edit(base, 'B', 'text typed on B', '2026-12-02T10:05:00.000Z')]);
    const A = device('A', a, server);
    const B = device('B', b, server);

    await B.sync();
    await A.sync();
    await settle([A, B]);

    await expectSameRecords([A, B]);
    await expectTextsKept(a, ['text typed on A', 'text typed on B']);
    expect(server.texts()).toEqual(expect.arrayContaining(['text typed on A', 'text typed on B']));
    // One record for the draft and one for the losing edit: one file each, never a growing pile of copies.
    expect(await a.all()).toHaveLength(2);
    await expectDriveMatchesStore(server, a);
  });

  it('keeps the typed text when one device deletes the draft offline and the other edits it', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const a = await storeWith([tombstone(base, 'A', '2026-12-02T10:00:00.000Z')]);
    const b = await storeWith([edit(base, 'B', 'text typed on B', '2026-12-02T10:00:30.000Z')]);
    const A = device('A', a, server);
    const B = device('B', b, server);

    await A.sync();
    await B.sync();
    await settle([A, B]);

    await expectSameRecords([A, B]);
    // A deletion never beats an edit it has not seen: the draft is live again, holding the typed text.
    const live = await a.get('d1');
    expect(live?.meta.deleted).toBe(false);
    expect(String(live?.body.text)).toBe('text typed on B');
    expect(await liveTexts(a)).toEqual(['text typed on B']);
    expect(server.texts()).toEqual(['text typed on B']);
    await expectDriveMatchesStore(server, a);
  });

  it('brings a third device that synced days ago up to date without resurrecting a text or making a copy', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const a = await storeWith([edit(base, 'A', 'text typed on A', '2026-12-02T10:00:00.000Z')]);
    const b = await storeWith([edit(base, 'B', 'text typed on B', '2026-12-02T11:00:00.000Z')]);
    // The third device still holds the copy from before both edits.
    const c = await storeWith([base]);
    const A = device('A', a, server);
    const B = device('B', b, server);
    const C = device('C', c, server);

    await A.sync();
    await B.sync();
    await settle([A, B]);

    const report = await C.sync();
    await settle([A, B, C]);

    expect(report.conflictCopies).toEqual([]);
    await expectSameRecords([A, B, C]);
    await expectTextsKept(c, ['text typed on A', 'text typed on B']);
    expect(await liveTexts(c)).not.toContain('the base text');
    await expectDriveMatchesStore(server, c);
  });
});

describe('three devices at once', () => {
  /** Three devices, three edits from one base, clocks hours apart; returns the play and its outcome. */
  const threeWay = async (order: Play['name'][]): Promise<{ plays: Play[]; texts: string[]; winner: string | null }> => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const typed: Record<string, string> = {
      A: 'text typed on A',
      B: 'text typed on B',
      C: 'text typed on C',
    };
    // A sits six hours behind B, C is in the evening of the next day: nothing depends on whose clock is right.
    const stores: Record<string, DraftStore> = {
      A: await storeWith([edit(base, 'A', typed.A ?? '', '2026-12-02T10:00:00.000Z')]),
      B: await storeWith([edit(base, 'B', typed.B ?? '', '2026-12-02T04:00:00.000Z')]),
      C: await storeWith([edit(base, 'C', typed.C ?? '', '2026-12-03T20:00:00.000Z')]),
    };
    const plays: Play[] = ['A', 'B', 'C'].map((name) =>
      device(name, stores[name] as DraftStore, server, {
        now: name === 'A' ? '2026-12-02T10:00:00.000Z' : name === 'B' ? '2026-12-02T04:00:00.000Z' : '2026-12-03T20:00:00.000Z',
      }),
    );
    for (const name of order) {
      const play = plays.find((candidate) => candidate.name === name);
      await play?.sync();
    }
    await settle(plays);
    return { plays, texts: await allTexts(plays[0]!.store), winner: await draftText(plays[0]!.store, 'd1') };
  };

  it('keeps all three typed texts and settles the same way whatever order the devices sync in', async () => {
    const first = await threeWay(['A', 'C', 'B']);
    const second = await threeWay(['B', 'A', 'C']);

    for (const outcome of [first, second]) {
      expect(outcome.texts).toHaveLength(3);
      expect(outcome.texts).toEqual(expect.arrayContaining(['text typed on A', 'text typed on B', 'text typed on C']));
      await expectSameRecords(outcome.plays);
    }
    // The same winner on both runs: a wrong clock changes which text wins, never whether a text is lost.
    expect(first.winner).toBe(second.winner);
    expect(first.texts).toEqual(second.texts);
  });
});

describe('a session that stops in the middle', () => {
  it('stops a sign-out in flight, writes nothing more and keeps every text for the next session', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const store = await storeWith([edit(base, 'A', 'text typed offline', '2026-12-02T10:00:00.000Z')]);
    const A = device('A', store, server);
    const controller = new AbortController();
    const held = server.hold('upload');

    const run = A.sync({ signal: controller.signal });
    await held.entered;
    controller.abort();
    held.release();
    const report = await run;

    expect(report.uploaded).toBe(0);
    expect(server.calls.filter((call) => call.startsWith('remove'))).toEqual([]);
    expect(server.texts()).toEqual(['the base text']);
    await expectTextsKept(store, ['text typed offline']);

    await settle([A]);
    await expectTextsKept(store, ['text typed offline']);
    await expectDriveMatchesStore(server, store);
  });

  it('stops an account change in the middle, sends nothing to the other account and keeps the text', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const store = await storeWith([edit(base, 'A', 'text typed offline', '2026-12-02T10:00:00.000Z')]);
    const A = device('A', store, server);
    const held = server.hold('upload');
    let switched = false;

    const run = A.sync({ token: () => (switched ? 'token-two' : 'token-one') });
    await held.entered;
    // The advocate signed out of one account and into another while the run was in flight.
    switched = true;
    held.release();
    const error = await run.then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(DriveAccountError);
    expect((error as DriveAccountError).reason).toBe('mismatch');
    // Nothing was removed once the token turned out to belong to another account, and nothing reached it.
    expect(server.calls.filter((call) => call.startsWith('remove'))).toEqual([]);
    expect(server.count('two')).toBe(0);
    expect(server.calls.filter((call) => call === 'about').length).toBe(2);
    await expectTextsKept(store, ['text typed offline']);

    await settle([A]);
    await expectDriveMatchesStore(server, store);
    await expectTextsKept(store, ['text typed offline']);
  });

  it('stops a run when the account check itself is refused, before any file is listed', async () => {
    const server = driveServer();
    server.add(rec('d1', { A: 1 }, 'the base text'));
    const store = await storeWith([rec('d1', { A: 1 }, 'the base text')]);
    const A = device('A', store, server);
    server.fault('about', 429);

    const error = await A.sync().then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(DriveAccountError);
    expect((error as DriveAccountError).reason).toBe('check_failed');
    expect(server.calls).toEqual(['about']);
  });
});

describe('a Drive that misbehaves', () => {
  it('fails only the draft of a damaged file, never removes it and catches up after a repair', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    const damagedFile = server.add(base);
    server.damage(damagedFile);
    const other = rec('d2', { A: 1 }, 'another base text');
    server.add(other);
    const store = await storeWith([
      edit(base, 'A', 'text typed on d1', '2026-12-02T10:00:00.000Z'),
      edit(other, 'A', 'text typed on d2', '2026-12-02T10:01:00.000Z'),
    ]);
    const A = device('A', store, server);

    const error = await A.sync().then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(String(error)).toContain('d1');
    expect(String(error)).toContain('does not hold a draft record');
    // The damaged file is left where it is, and its draft is not uploaded beside it: one file for d1, one for d2.
    expect(server.calls).not.toContain(`remove:${damagedFile}`);
    expect(server.count()).toBe(2);
    expect(server.records().filter((record) => record.meta.id === 'd1')).toHaveLength(1);
    await expectTextsKept(store, ['text typed on d1', 'text typed on d2']);
    expect(await draftText(store, 'd1')).toBe('text typed on d1');

    // The other draft finished normally in the same run: one file, holding the merged record.
    const filesForTwo = server.records().filter((record) => record.meta.id === 'd2');
    expect(filesForTwo).toHaveLength(1);
    expect(String(filesForTwo[0]?.body.text)).toBe('text typed on d2');

    // Once the bytes are readable again the next run keeps the edit and cleans up.
    server.repair(damagedFile, edit(base, 'A', 'text typed on d1', '2026-12-02T10:00:00.000Z'));
    await settle([A]);
    await expectDriveMatchesStore(server, store);
    await expectTextsKept(store, ['text typed on d1', 'text typed on d2']);
  });

  it('deletes nothing and keeps every text when the storage of the browser is full', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const real = await storeWith([edit(base, 'A', 'text typed on A', '2026-12-02T10:00:00.000Z')]);
    const B = device('B', await storeWith([edit(base, 'B', 'text typed on B', '2026-12-02T11:00:00.000Z')]), server);
    await B.sync();
    let full = true;
    // The browser refuses every write while the quota is used up; reads still work.
    const store: DraftStore = {
      list: () => real.list(),
      get: (id) => real.get(id),
      all: () => real.all(),
      put: async (record) => {
        if (full) throw new DOMException('the quota is used up', 'QuotaExceededError');
        await real.put(record);
      },
      replaceIf: async (id, expected, next) => {
        if (full) throw new DOMException('the quota is used up', 'QuotaExceededError');
        return real.replaceIf(id, expected, next);
      },
      remove: (id, expected, deviceId, now) => real.remove(id, expected, deviceId, now),
    };
    const A = device('A', store, server);

    const before = server.calls.length;
    const error = await A.sync().then(
      () => null,
      (reason: unknown) => reason,
    );

    // The merged record has no room to land: the run says so instead of reporting a sync that did not happen.
    expect(String(error)).toContain('QuotaExceededError');
    expect(server.calls.slice(before).filter((call) => call.startsWith('remove'))).toEqual([]);
    expect(server.texts()).toEqual(['text typed on B']);
    await expectTextsKept(store, ['text typed on A']);

    full = false;
    await settle([A, B]);
    await expectSameRecords([A, B]);
    await expectDriveMatchesStore(server, real);
    await expectTextsKept(real, ['text typed on A', 'text typed on B']);
  });

  it('keeps the losing text when the storage refuses to write the conflict copy', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const real = await storeWith([edit(base, 'A', 'text typed on A', '2026-12-02T10:00:00.000Z')]);
    let full = false;
    const store: DraftStore = {
      list: () => real.list(),
      get: (id) => real.get(id),
      all: () => real.all(),
      put: (record) => real.put(record),
      replaceIf: async (id, expected, next) => {
        // A write to a fresh id is the conflict copy; a full storage refuses it without saying so.
        if (full && expected === null) return false;
        return real.replaceIf(id, expected, next);
      },
      remove: (id, expected, deviceId, now) => real.remove(id, expected, deviceId, now),
    };
    const A = device('A', store, server);
    const B = device('B', await storeWith([edit(base, 'B', 'text typed on B', '2026-12-02T10:05:00.000Z')]), server);

    await B.sync();
    full = true;
    await expect(A.sync()).rejects.toThrow(/skipped/i);
    full = false;

    // Nothing was written for the draft here, so the losing text lives on in this store and the other device's.
    await expectTextsKept(store, ['text typed on A']);
    const known = new Set([...server.texts(), ...(await liveTexts(store))]);
    expect(known).toContain('text typed on A');
    expect(known).toContain('text typed on B');

    await settle([A, B]);
    await expectSameRecords([A, B]);
    await expectTextsKept(real, ['text typed on A', 'text typed on B']);
    await expectDriveMatchesStore(server, real);
  });

  it('cleans up after an upload answered twice, without making a copy for it', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const store = await storeWith([edit(base, 'A', 'text typed offline', '2026-12-02T10:00:00.000Z')]);
    const A = device('A', store, server);
    server.answerUploadTwice();

    await A.sync();
    // The one request was answered twice: the same record landed in two files, and the older file was cleaned up.
    expect(server.count()).toBe(2);
    expect(server.records().map((record) => String(record.body.text))).toEqual(['text typed offline', 'text typed offline']);
    expect(await A.sync()).toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });

    expect(await store.all()).toHaveLength(1);
    expect(server.count()).toBe(1);
    await expectDriveMatchesStore(server, store);
    await expectTextsKept(store, ['text typed offline']);
  });

  it('retries an upload whose answer was lost after the file was stored, with no duplicate', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const store = await storeWith([edit(base, 'A', 'text typed offline', '2026-12-02T10:00:00.000Z')]);
    const A = device('A', store, server);
    server.loseUploadAnswer();

    const error = await A.sync().then(
      () => null,
      (reason: unknown) => reason,
    );

    expect(String(error)).toContain('failed draft');
    // The file was stored before the answer was lost, and the local edit was not touched.
    expect(server.count()).toBe(2);
    await expectTextsKept(store, ['text typed offline']);

    await settle([A]);
    expect(server.count()).toBe(1);
    await expectDriveMatchesStore(server, store);
    await expectTextsKept(store, ['text typed offline']);
  });

  it('stops a listing that answers the same page forever and keeps the records whole', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const store = await storeWith([edit(base, 'A', 'text typed offline', '2026-12-02T10:00:00.000Z')]);
    const A = device('A', store, server);
    server.repeatListPage();

    await A.sync();
    await settle([A]);

    expect(server.calls.filter((call) => call === 'list').length).toBeLessThan(CALL_LIMIT);
    await expectDriveMatchesStore(server, store);
    await expectTextsKept(store, ['text typed offline']);
  });

  it('keeps every text when the network is down for a whole run and another device edits meanwhile', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const a = await storeWith([edit(base, 'A', 'text typed on A', '2026-12-02T10:00:00.000Z')]);
    const b = await storeWith([edit(base, 'B', 'text typed on B', '2026-12-02T11:00:00.000Z')]);
    const A = device('A', a, server);
    const B = device('B', b, server);

    server.setOffline(true);
    const error = await A.sync().then(
      () => null,
      (reason: unknown) => reason,
    );
    server.setOffline(false);

    // Offline, the account check itself cannot answer, so the session treats the account as lost: nothing is written.
    expect(error).toBeInstanceOf(DriveAccountError);
    expect(server.texts()).toEqual(['the base text']);
    await expectTextsKept(a, ['text typed on A']);

    await B.sync();
    await settle([A, B]);
    await expectSameRecords([A, B]);
    await expectTextsKept(a, ['text typed on A', 'text typed on B']);
    await expectDriveMatchesStore(server, a);
  });
});

describe('every refusal of Drive', () => {
  const STATUSES = [401, 403, 404, 429, 500];
  const OPS: Op[] = ['list', 'download', 'upload', 'remove'];

  /**
   * The statuses the client reads as done rather than as an error: a file that is gone.
   */
  const excused = (op: Op, status: number): boolean =>
    status === 404 && (op === 'download' || op === 'remove');

  for (const status of STATUSES) {
    for (const op of OPS) {
      it(`keeps the typed text after a ${status} on ${op} and catches up on the next run`, async () => {
        const server = driveServer();
        const base = rec('d1', { A: 1 }, 'the base text');
        server.add(base);
        const store = await storeWith([edit(base, 'A', 'text typed offline', '2026-12-02T10:00:00.000Z')]);
        const A = device('A', store, server);
        server.fault(op, status);

        const error = await A.sync().then(
          () => null,
          (reason: unknown) => reason,
        );

        if (excused(op, status)) expect(error).toBeNull();
        else expect(String(error)).toContain('Drive');
        // A refusal never takes a text away: it is still in the draft or already on Drive.
        const known = new Set([...server.texts(), ...(await liveTexts(store))]);
        expect(known).toContain('text typed offline');
        expect(known).toContain('the base text');

        server.clearFaults();
        await settle([A]);
        await expectDriveMatchesStore(server, store);
        await expectTextsKept(store, ['text typed offline']);
      });
    }
  }
});

describe('two accounts on one browser', () => {
  it('shows account B nothing of account A, even for the same draft id', async () => {
    const server = driveServer();
    const mine = rec('d1', { A: 1 }, 'text typed in account A');
    const yours = rec('d1', { B: 1 }, 'text typed in account B');
    const a = await storeWith([mine]);
    const b = await storeWith([yours]);
    const A = device('A', a, server);
    const B = device('B', b, server, { email: OTHER_EMAIL, token: () => 'token-two' });

    await A.sync();
    await B.sync();
    await settle([A, B]);

    expect(server.texts('one')).toEqual(['text typed in account A']);
    expect(server.texts('two')).toEqual(['text typed in account B']);
    await expectTextsKept(a, ['text typed in account A']);
    expect(await liveTexts(a)).not.toContain('text typed in account B');
    expect(await liveTexts(b)).not.toContain('text typed in account A');
    expect(await recordsOf(a)).toHaveLength(1);
    expect(await recordsOf(b)).toHaveLength(1);
    await expectDriveMatchesStore(server, a, 'one');
    await expectDriveMatchesStore(server, b, 'two');
  });
});

describe('once the devices agree', () => {
  it('writes and removes nothing in a further round, so no loop of copies can start', async () => {
    const server = driveServer();
    const base = rec('d1', { A: 1 }, 'the base text');
    server.add(base);
    const a = await storeWith([tombstone(base, 'A', '2026-12-02T10:00:00.000Z')]);
    const b = await storeWith([edit(base, 'B', 'text typed on B', '2026-12-02T13:00:00.000Z')]);
    const A = device('A', a, server);
    const B = device('B', b, server);

    const rounds = await settle([A, B]);
    expect(rounds).toBeLessThanOrEqual(3);

    const before = server.calls.length;
    const reports = [await A.sync(), await B.sync()];
    const after = server.calls.slice(before);

    for (const report of reports) {
      expect(report).toEqual({ uploaded: 0, downloaded: 0, conflictCopies: [] });
    }
    expect(after.filter((call) => !call.startsWith('download') && call !== 'list' && call !== 'about')).toEqual([]);
    await expectSameRecords([A, B]);
    await expectDriveMatchesStore(server, a);
  });

  it('keeps every typed text through twenty seeded plays of edits, refusals, outages and doubled answers', async () => {
    for (let run = 1; run <= 20; run += 1) {
      // A fixed seed per play: the same plays run on every machine, and both kinds of fault fall on both sides.
      let state = 7919 * run;
      const pick = (bound: number): number => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return state % bound;
      };

      const server = driveServer();
      const base = rec('d1', { A: 1 }, 'the base text');
      server.add(base);
      // Each device types once, offline, from the same base: no device has seen another's text, so nothing may be lost.
      const typed: string[] = [];
      const plays: Play[] = [];
      for (const name of ['A', 'B', 'C']) {
        const text = `text of play ${run} on ${name}`;
        typed.push(text);
        const at = `2026-12-0${1 + pick(3)}T0${pick(9)}:${String(pick(60)).padStart(2, '0')}:00.000Z`;
        plays.push(device(name, await storeWith([edit(base, name, text, at)]), server));
      }

            const faults: Op[] = ['list', 'download', 'upload', 'remove'];
      const statuses = [401, 403, 404, 429, 500];
      for (let round = 0; round < 5; round += 1) {
        const play = plays[pick(plays.length)] as Play;
        const move = pick(5);
        // The refusal, the outage and the doubled answer are all in place before the run starts.
        if (move === 1) server.fault(faults[pick(faults.length)] as Op, statuses[pick(statuses.length)] as number);
        if (move === 2) server.setOffline(true);
        if (move === 3) server.answerUploadTwice();
        if (move === 4) server.loseUploadAnswer();
        await play.sync().catch(() => null);
        server.setOffline(false);
      }

      // A transient refusal may have stopped a run: a healthy Drive and a settle is what the advocate does next.
      server.reset();
      await settle(plays);
      await expectSameRecords(plays);
      await expectDriveMatchesStore(server, plays[0]!.store);

      for (const play of plays) await expectTextsKept(play.store, typed);
      const held = new Set([...server.texts(), ...(await allTexts(plays[0]!.store))]);
      for (const text of typed) expect(held).toContain(text);
    }
  });
});

// A conflict in the editor itself, then a sync: the reviewer's case, carried all the way to Drive.
//
// Two tabs of one device have the same draft open. The first saves the Tuesday wording. The second, opened before
// that save, saves the "by hand" wording and meets the refused save, so the rule keeps the saved record as it is and
// stores the tab's own version as one conflict copy. The device then syncs. Both texts must still exist afterwards,
// in the store and on Drive: neither the sync nor the copy may leave one of them behind.
describe('a conflict in two tabs of one editor, then a sync', () => {
  afterEach(cleanup);

  /** The body of a draft holding one line of bare facts, as the workspace stores it. */
  const matter = (bareFacts: string): MatterBodyV1 => ({ ...emptyMatter(), bareFacts });

  /** What every record of the store holds as its bare facts, tombstone or not. */
  const heldFacts = async (store: DraftStore): Promise<string[]> =>
    (await store.all()).map((record) => String((record.body as { bareFacts?: string }).bareFacts ?? ''));

  it('keeps both texts in the store and on Drive after the conflict copy is synced', async () => {
    const server = driveServer();
    const seed = rec('d1', { A: 1 }, '');
    const opening: DraftRecord = { ...seed, body: matter('') };
    server.add(opening);
    const store = await storeWith([opening]);

    const tab = () => renderHook(() => useMatterAutosave({
      store,
      deviceId: 'A',
      draftId: 'd1',
      initial: opening,
      now: () => CLOCK,
      newId: () => 'copy-1',
    }));
    const first = tab();
    const second = tab();

    // The first tab saves the Tuesday wording.
    act(() => first.result.current.edit(matter('The notice was delivered on Tuesday')));
    await act(async () => {
      expect(await first.result.current.flush()).toBe(true);
    });

    // The second tab, opened before that save, saves the other wording: the refused save keeps both.
    act(() => second.result.current.edit(matter('The notice was delivered by hand')));
    await act(async () => {
      expect(await second.result.current.flush()).toBe(true);
    });
    expect(await heldFacts(store)).toEqual(expect.arrayContaining([
      'The notice was delivered on Tuesday',
      'The notice was delivered by hand',
    ]));
    expect(await store.all()).toHaveLength(2);

    // Now the device syncs: one run is enough, it uploads the draft and its conflict copy.
    const A = device('A', store, server);
    const report: SyncReport = await A.sync();
    expect(report.uploaded).toBeGreaterThanOrEqual(2);

    // Both texts survive the sync, in the store and in the files Drive holds.
    expect(await heldFacts(store)).toEqual(expect.arrayContaining([
      'The notice was delivered on Tuesday',
      'The notice was delivered by hand',
    ]));
    const onDrive = server.records().map((record) => String((record.body as { bareFacts?: string }).bareFacts ?? ''));
    expect(onDrive).toEqual(expect.arrayContaining([
      'The notice was delivered on Tuesday',
      'The notice was delivered by hand',
    ]));
    // One file per record, and a further round writes nothing.
    await expectDriveMatchesStore(server, store);
    const quiet = await A.sync();
    expect(quiet.uploaded).toBe(0);
    expect(quiet.downloaded).toBe(0);
  });
});
