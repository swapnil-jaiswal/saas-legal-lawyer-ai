// Word choices in Drive: own appProperties key, no caseFile, ignored by older builds, removed with a deleted case.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { caseRecordOf } from '@arzi/core/caseFixtures';
import { mergeNameChoices, emptyNameChoices, readNameChoices, withWordChoice, wordChoiceOf, type CaseNameChoices } from '@arzi/core/nameChoices';
import { foldName } from '@arzi/core/caseNameForms';
import { mergeCaseRecords } from '@arzi/core/caseMerge';
import {
  clearNameChoicesFiles, createNameChoicesDriveApi, saveNameChoices, type NameChoicesDriveApi, type RemoteNameChoicesFile,
} from './nameChoicesDrive';

const EMAIL = 'advocate@example.com';
const AT = '2031-03-01T10:00:00.000Z';
const EARLY = '2031-03-01T09:00:00.000Z';
const LATE = '2031-03-01T11:00:00.000Z';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const drive = (answer: (url: URL, init: RequestInit) => Response, email = EMAIL) => {
  const calls: { url: URL; init: RequestInit }[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/about')) return json({ user: { emailAddress: email } });
    calls.push({ url, init });
    return answer(url, init);
  }) as unknown as typeof fetch;
  return { calls, options: { getAccessToken: async () => 'made-up', expectedEmail: EMAIL, fetchImpl } };
};
const files = {
  files: [
    { id: 'f1', name: 'name-choices-c1.json', appProperties: { nameChoices: 'c1' } },
    { id: 'f2', name: 'case-c1.json', appProperties: { caseFile: 'c1' } },
    { id: 'f3', name: 'draft-c1.json', appProperties: { draftId: 'c1', revision: '1', updatedAt: AT } },
  ],
};

// A Drive that keeps its files in memory, so a save can be checked file by file.
interface FakeFile { fileId: string; caseId: string; content: unknown }
type Step = 'list' | 'download' | 'upload' | 'remove';
interface Failure { kind: '503' | 'offline' }

class FakeDrive implements NameChoicesDriveApi {
  files = new Map<string, FakeFile>();
  seq = 0;
  fail: Partial<Record<Step, Failure>> = {};
  gate: (() => Promise<void>) | null = null;
  constructor(public calls: string[] = []) {}
  private check(op: Step): void {
    const failure = this.fail[op];
    if (failure === undefined) return;
    if (failure.kind === 'offline') throw new TypeError('Failed to fetch');
    throw new Error(`Drive ${op} failed: HTTP 503`);
  }
  async listNameChoices(): Promise<RemoteNameChoicesFile[]> {
    this.calls.push('list');
    if (this.gate !== null) await this.gate();
    this.check('list');
    return [...this.files.values()].map((file) => ({ fileId: file.fileId, caseId: file.caseId }));
  }
  async downloadNameChoices(fileId: string): Promise<CaseNameChoices | null> {
    this.calls.push(`download:${fileId}`);
    this.check('download');
    const file = this.files.get(fileId);
    if (file === undefined) return null;
    return readNameChoices(JSON.parse(JSON.stringify(file.content)));
  }
  async uploadNameChoices(item: CaseNameChoices): Promise<RemoteNameChoicesFile> {
    this.calls.push('upload');
    this.check('upload');
    const read = readNameChoices(item);
    if (read === null) throw new TypeError('bad item');
    const fileId = `new${(this.seq += 1)}`;
    this.files.set(fileId, { fileId, caseId: read.caseId, content: JSON.parse(JSON.stringify(read)) });
    return { fileId, caseId: read.caseId };
  }
  async removeNameChoices(fileId: string): Promise<void> {
    this.calls.push(`remove:${fileId}`);
    this.check('remove');
    this.files.delete(fileId);
  }
  add(caseId: string, content: unknown, fileId = `old${(this.seq += 1)}`): string {
    this.files.set(fileId, { fileId, caseId, content });
    return fileId;
  }
  items(): CaseNameChoices[] {
    return [...this.files.values()].map((file) => readNameChoices(JSON.parse(JSON.stringify(file.content))))
      .filter((item): item is CaseNameChoices => item !== null);
  }
}

// A store that keeps its item in memory, merging on put as the real store does in its transaction.
const makeStore = (log: string[] = [], initial?: CaseNameChoices) => {
  const map = new Map<string, CaseNameChoices>();
  if (initial !== undefined) map.set(initial.caseId, initial);
  return {
    map,
    async get(caseId: string): Promise<CaseNameChoices | null> {
      log.push('store.get');
      return map.get(caseId) ?? null;
    },
    async put(item: CaseNameChoices): Promise<void> {
      log.push('store.put');
      const read = readNameChoices(item);
      if (read === null) throw new TypeError('bad item');
      const old = map.get(read.caseId);
      map.set(read.caseId, old === undefined ? read : mergeNameChoices(old, read));
    },
    async remove(caseId: string): Promise<void> {
      log.push('store.remove');
      map.delete(caseId);
    },
  };
};

const itemOf = (personId: string, word: string, choice: 'hide' | 'ask', at = AT, caseId = 'c1'): CaseNameChoices =>
  withWordChoice(emptyNameChoices(caseId), personId, word, choice, at);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('createNameChoicesDriveApi', () => {
  it('lists only files with the nameChoices property and never a case file', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const { options } = drive(() => json(files));
    expect(await createNameChoicesDriveApi(options).listNameChoices()).toEqual([{ fileId: 'f1', caseId: 'c1' }]);
  });

  it('uploads one file named by case id only, with nameChoices and no caseFile', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const { calls, options } = drive(() => json({ id: 'f9', appProperties: { nameChoices: 'c1' } }));
    const item = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT);
    expect(await createNameChoicesDriveApi(options).uploadNameChoices(item)).toEqual({ fileId: 'f9', caseId: 'c1' });
    expect(calls[0]?.init.method).toBe('POST');
    const metadata = JSON.parse(String(calls[0]?.init.body).split('\r\n\r\n')[1]!.split('\r\n')[0]!) as {
      appProperties: Record<string, string>; name: string;
    };
    expect(metadata).toEqual({ name: 'name-choices-c1.json', parents: ['appDataFolder'], appProperties: { nameChoices: 'c1' } });
    expect(metadata.appProperties.caseFile).toBeUndefined();
  });

  it('empties the item and the file when the case is deleted', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const removed: string[] = [];
    const { options } = drive((url, init) => {
      if (init.method === 'DELETE') {
        removed.push(url.pathname.split('/').pop() ?? '');
        return new Response(null, { status: 204 });
      }
      if (url.pathname.endsWith('/files')) return json(files);
      return json({ id: 'f9', appProperties: { nameChoices: 'c1' } });
    });
    const api = createNameChoicesDriveApi(options);
    const put = vi.fn(async () => undefined);
    const remove = vi.fn(async () => undefined);
    await saveNameChoices({ put, remove }, api, caseRecordOf({ id: 'c1', deleted: true }), emptyNameChoices('c1'));
    expect(remove).toHaveBeenCalledWith('c1');
    expect(put).not.toHaveBeenCalled();
    expect(removed).toEqual(['f1']);
  });

  it('the switch off stops upload and save, while listing and deleting files still work', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'off');
    const removed: string[] = [];
    const { calls, options } = drive((url, init) => {
      if (init.method === 'DELETE') {
        removed.push(url.pathname.split('/').pop() ?? '');
        return new Response(null, { status: 204 });
      }
      if (url.pathname.endsWith('/files')) return json(files);
      return json({ id: 'f9', appProperties: { nameChoices: 'c1' } });
    });
    const api = createNameChoicesDriveApi(options);
    await expect(api.uploadNameChoices(emptyNameChoices('c1'))).rejects.toThrow(/case register is off/);
    expect(calls.some((one) => one.url.pathname.includes('/upload/'))).toBe(false);
    expect(await api.listNameChoices()).toEqual([{ fileId: 'f1', caseId: 'c1' }]);
    await clearNameChoicesFiles(api);
    expect(removed).toEqual(['f1']);

    const listCalls = calls.length;
    const store = makeStore();
    await saveNameChoices(store, api, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide'));
    expect(store.map.size).toBe(0);
    expect(calls.length).toBe(listCalls);
  });

  it('a field from a newer app at every level survives save to Drive and the local item', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const driveFake = new FakeDrive();
    driveFake.add('c1', {
      caseId: 'c1',
      v: 2,
      people: {
        p1: {
          words: { Mirel: { choice: 'hide', at: EARLY, note: 'kept' } },
          confirmedAliases: ['Tandakar'],
          color: 'blue',
        },
      },
      later: { nested: [1, 2] },
    });
    const store = makeStore();
    await saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1' }),
      withWordChoice(emptyNameChoices('c1'), 'p1', 'Rao', 'hide', LATE));
    const saved = driveFake.items()[0]!;
    const uploaded = saved as unknown as Record<string, unknown>;
    expect(uploaded.v).toBe(2);
    expect(uploaded.later).toEqual({ nested: [1, 2] });
    const person = (uploaded.people as Record<string, Record<string, unknown>>).p1!;
    expect(person.color).toBe('blue');
    const words = person.words as Record<string, Record<string, unknown>>;
    expect(words[foldName('Mirel')]!.note).toBe('kept');
    expect(wordChoiceOf(saved, 'p1', 'Mirel')).toBe('hide');
    expect(wordChoiceOf(saved, 'p1', 'Rao')).toBe('hide');
    const localItem = store.map.get('c1');
    const local = localItem as unknown as Record<string, unknown>;
    expect(local.v).toBe(2);
    expect(local.later).toEqual({ nested: [1, 2] });
    const localPerson = (local.people as Record<string, Record<string, unknown>>).p1!;
    expect(localPerson.color).toBe('blue');
    const localWords = localPerson.words as Record<string, Record<string, unknown>>;
    expect(localWords[foldName('Mirel')]!.note).toBe('kept');
    expect(wordChoiceOf(localItem, 'p1', 'Rao')).toBe('hide');
  });

  it('switch off: upload refuses and saveNameChoices writes nothing', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'off');
    const removed: string[] = [];
    const { calls, options } = drive((url, init) => {
      if (init.method === 'DELETE') {
        removed.push(url.pathname.split('/').pop() ?? '');
        return new Response(null, { status: 204 });
      }
      if (url.pathname.endsWith('/files')) return json(files);
      return json({ id: 'f9', appProperties: { nameChoices: 'c1' } });
    });
    const api = createNameChoicesDriveApi(options);
    await expect(api.uploadNameChoices(emptyNameChoices('c1'))).rejects.toThrow();
    expect(calls.some((one) => one.url.pathname.includes('/upload/'))).toBe(false);
    const log: string[] = [];
    const store = makeStore(log);
    await saveNameChoices(store, api, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide'));
    expect(log).toEqual([]);
    expect(store.map.size).toBe(0);
    expect(calls.length).toBe(0);
    expect(removed).toEqual([]);
  });

  it('removes every file of the account when its data is deleted, also with the switch off', async () => {
    for (const setting of ['on', 'off']) {
      vi.stubEnv('VITE_CASE_REGISTER', setting);
      const removed: string[] = [];
      const { options } = drive((url, init) => {
        if (init.method === 'DELETE') {
          removed.push(url.pathname.split('/').pop() ?? '');
          return new Response(null, { status: 204 });
        }
        return json(files);
      });
      await clearNameChoicesFiles(createNameChoicesDriveApi(options));
      expect(removed).toEqual(['f1']);
    }
  });

  it('a 503 or an offline network rejects, and nothing is written', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const off = drive(() => { throw new TypeError('Failed to fetch'); });
    await expect(createNameChoicesDriveApi(off.options).uploadNameChoices(emptyNameChoices('c1'))).rejects.toThrow();
    const bad = drive(() => json({ error: { message: 'busy' } }, 503));
    await expect(createNameChoicesDriveApi(bad.options).uploadNameChoices(emptyNameChoices('c1'))).rejects.toThrow(/503/);
  });
});

describe('saveNameChoices', () => {
  it('saves locally first, merges every file of the case, then deletes only what was read', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const log: string[] = [];
    const driveFake = new FakeDrive(log);
    const first = driveFake.add('c1', itemOf('p1', 'Rao', 'hide', EARLY));
    const second = driveFake.add('c1', itemOf('p1', 'Sunita', 'hide', EARLY));
    const store = makeStore(log, itemOf('p1', 'Mirel', 'hide', EARLY));
    await saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1' }),
      withWordChoice(emptyNameChoices('c1'), 'p1', 'Kamla', 'hide', LATE));

    expect(log[0]).toBe('store.put');
    expect(log.indexOf('download:' + first)).toBeLessThan(log.indexOf('upload'));
    expect(log.indexOf('upload')).toBeLessThan(log.indexOf('remove:' + first));
    expect(log.indexOf('download:' + second)).toBeLessThan(log.indexOf('upload'));

    expect(driveFake.files.size).toBe(1);
    const only = driveFake.items()[0]!;
    for (const word of ['Rao', 'Sunita', 'Mirel', 'Kamla']) {
      expect(wordChoiceOf(only, 'p1', word)).toBe('hide');
      expect(wordChoiceOf(store.map.get('c1'), 'p1', word)).toBe('hide');
    }
  });

  it('two devices keep both choices', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const driveFake = new FakeDrive();
    const deviceOne = makeStore([], itemOf('p1', 'Rao', 'hide', EARLY));
    const deviceTwo = makeStore([], itemOf('p1', 'Mirel', 'hide', EARLY));
    await saveNameChoices(deviceOne, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Rao', 'hide', EARLY));
    await saveNameChoices(deviceTwo, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide', EARLY));
    expect(driveFake.files.size).toBe(1);
    const saved = driveFake.items()[0]!;
    expect(wordChoiceOf(saved, 'p1', 'Rao')).toBe('hide');
    expect(wordChoiceOf(saved, 'p1', 'Mirel')).toBe('hide');
  });

  it('two saves at once lose nothing: the next save merges what is left', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const driveFake = new FakeDrive();
    let arrived = 0;
    let release: (() => void) | null = null;
    const gate = (): Promise<void> => {
      arrived += 1;
      if (arrived >= 2) { release?.(); release = null; return Promise.resolve(); }
      return new Promise<void>((resolve) => { release = resolve; });
    };
    driveFake.gate = gate;
    const deviceOne = makeStore([], itemOf('p1', 'Rao', 'hide', EARLY));
    const deviceTwo = makeStore([], itemOf('p1', 'Mirel', 'hide', EARLY));
    await Promise.all([
      saveNameChoices(deviceOne, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Rao', 'hide', EARLY)),
      saveNameChoices(deviceTwo, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide', EARLY)),
    ]);
    expect(driveFake.files.size).toBe(2);
    driveFake.gate = null;
    const third = withWordChoice(emptyNameChoices('c1'), 'p1', 'Sunita', 'hide', LATE);
    await saveNameChoices(deviceOne, driveFake, caseRecordOf({ id: 'c1' }), third);
    expect(driveFake.files.size).toBe(1);
    const saved = driveFake.items()[0]!;
    for (const word of ['Rao', 'Mirel', 'Sunita']) expect(wordChoiceOf(saved, 'p1', word)).toBe('hide');
    const local = deviceOne.map.get('c1');
    for (const word of ['Rao', 'Mirel', 'Sunita']) expect(wordChoiceOf(local, 'p1', word)).toBe('hide');
  });

  it('a file that cannot be read is never deleted', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const driveFake = new FakeDrive();
    const good = driveFake.add('c1', itemOf('p1', 'Rao', 'hide', EARLY));
    const broken = driveFake.add('c1', { caseId: 'c1', people: 'broken' });
    const store = makeStore([], itemOf('p1', 'Mirel', 'hide', EARLY));
    await saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide', LATE));
    expect(driveFake.files.has(broken)).toBe(true);
    expect(driveFake.files.has(good)).toBe(false);
    const fresh = driveFake.items().find((item) => wordChoiceOf(item, 'p1', 'Mirel') === 'hide');
    expect(wordChoiceOf(fresh, 'p1', 'Mirel')).toBe('hide');
    expect(wordChoiceOf(fresh, 'p1', 'Rao')).toBe('hide');
  });

  it('a file of another case is neither merged nor deleted', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const driveFake = new FakeDrive();
    const alien = driveFake.add('c1', itemOf('p1', 'Rao', 'hide', AT, 'c2'));
    const store = makeStore([], itemOf('p1', 'Mirel', 'hide', EARLY));
    await saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide', LATE));
    expect(driveFake.files.has(alien)).toBe(true);
    expect(driveFake.files.size).toBe(2);
    expect(wordChoiceOf(store.map.get('c1'), 'p1', 'Rao')).toBe('ask');
  });

  it.each(['503', 'offline'] as const)('a failing network (%s) at each step leaves the local choice and never loses a file', async (kind) => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    for (const step of ['list', 'download', 'upload', 'remove'] as const) {
      const driveFake = new FakeDrive();
      const oldFile = step === 'list' ? null : driveFake.add('c1', itemOf('p1', 'Rao', 'hide', EARLY));
      const store = makeStore([], itemOf('p1', 'Mirel', 'hide', EARLY));
      driveFake.fail = { [step]: { kind } };
      const newItem = itemOf('p1', 'Mirel', 'hide', LATE);
      await expect(saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1' }), newItem)).rejects.toThrow();
      // Local choice is stored even though Drive failed.
      expect(wordChoiceOf(store.map.get('c1'), 'p1', 'Mirel')).toBe('hide');
      if (oldFile !== null) expect(driveFake.files.has(oldFile)).toBe(true);
      if (step === 'upload' || step === 'download' || step === 'list') expect(driveFake.files.size).toBe(oldFile === null ? 0 : 1);
    }
  });

  it('after a failed delete, the next save merges the duplicate and loses nothing', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const driveFake = new FakeDrive();
    const oldFile = driveFake.add('c1', itemOf('p1', 'Rao', 'hide', EARLY))!;
    const store = makeStore([], itemOf('p1', 'Mirel', 'hide', EARLY));
    driveFake.fail = { remove: { kind: '503' } };
    await expect(saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide', LATE))).rejects.toThrow();
    expect(driveFake.files.size).toBe(2);
    driveFake.fail = {};
    await saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide', LATE));
    expect(driveFake.files.size).toBe(1);
    expect(driveFake.files.has(oldFile)).toBe(false);
    expect(wordChoiceOf(driveFake.items()[0], 'p1', 'Rao')).toBe('hide');
    expect(wordChoiceOf(driveFake.items()[0], 'p1', 'Mirel')).toBe('hide');
  });

  it('an item of another case is refused before anything is written', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const driveFake = new FakeDrive();
    const store = makeStore();
    await expect(saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1' }), itemOf('p1', 'Mirel', 'hide', AT, 'c2')))
      .rejects.toThrow(TypeError);
    expect(store.map.size).toBe(0);
    expect(driveFake.calls).toEqual([]);
  });

  it('deleting a case works with the switch off and leaves no file behind', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'off');
    const driveFake = new FakeDrive();
    const file = driveFake.add('c1', itemOf('p1', 'Rao', 'hide'));
    const store = makeStore([], itemOf('p1', 'Rao', 'hide'));
    await saveNameChoices(store, driveFake, caseRecordOf({ id: 'c1', deleted: true }), itemOf('p1', 'Rao', 'hide'));
    expect(store.map.size).toBe(0);
    expect(driveFake.files.has(file)).toBe(false);
    expect(driveFake.calls).not.toContain('upload');
  });

  it('a deleted case stays deleted when a device holds an old live record', async () => {
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    const live = caseRecordOf({ id: 'c1' });
    const deleted = caseRecordOf({ id: 'c1', deleted: true });
    const mergedRecord = mergeCaseRecords(live, deleted);
    expect(mergedRecord.deleted).toBe(true);
    const driveFake = new FakeDrive();
    const file = driveFake.add('c1', itemOf('p1', 'Rao', 'hide'));
    const store = makeStore([], itemOf('p1', 'Rao', 'hide'));
    await saveNameChoices(store, driveFake, mergedRecord, itemOf('p1', 'Rao', 'hide'));
    expect(store.map.size).toBe(0);
    expect(driveFake.files.size).toBe(0);
    expect(driveFake.calls).not.toContain('upload');
    expect(driveFake.files.has(file)).toBe(false);
  });
});
