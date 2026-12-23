// C2c-2 extra tests: privacy of Drive requests, stamps that are not rewritten, and stored data that survives JSON.
import { describe, expect, it, vi } from 'vitest';
import { AT, caseRecordOf, entryOf, factOf, personOf, versionOf } from '@arzi/core/caseFixtures';
import { readCaseRecord } from '@arzi/core/caseState';
import type { CaseRecord, CaseVersion } from '@arzi/core/caseTypes';
import type { CaseDriveApi, CaseStore } from '../contractCaseRegister';
import { createCaseDriveApi } from './caseDrive';
import { syncCases } from './caseSync';

const memory = (...records: CaseRecord[]): CaseStore => {
  const rows = new Map(records.map((one) => [one.id, one]));
  return { get: async (id) => rows.get(id) ?? null, all: async () => [...rows.values()], close: () => {},
    update: async (id, change) => { const next = change(rows.get(id) ?? null); if (next !== null) rows.set(id, next); return rows.get(id) ?? null; } };
};
const folder = (...records: CaseRecord[]) => {
  const files = new Map(records.map((one, i) => [`f${i}`, one]));
  let next = files.size;
  const drive = { listCases: vi.fn(async () => [...files].map(([fileId, one]) => ({ fileId, caseId: one.id }))),
    downloadCase: vi.fn(async (id: string) => files.get(id) ?? null),
    uploadCase: vi.fn(async (one: CaseRecord) => { const fileId = `f${next++}`; files.set(fileId, structuredClone(one)); return { fileId, caseId: one.id }; }),
    removeCase: vi.fn(async (id: string) => void files.delete(id)) } satisfies CaseDriveApi;
  return { files, drive };
};
// A Drive folder that keeps files as JSON text, as the real Drive does: upload drops undefined keys and download
// reads the record back through readCaseRecord, which refuses a file whose shape is damaged.
const jsonDrive = (...records: CaseRecord[]) => {
  const files = new Map(records.map((one, i) => [`f${i}`, JSON.stringify(one)]));
  let next = files.size;
  const drive = {
    listCases: vi.fn(async () => [...files.keys()].map((fileId) => ({ fileId, caseId: (JSON.parse(files.get(fileId) as string) as CaseRecord).id }))),
    downloadCase: vi.fn(async (id: string) => {
      const text = files.get(id);
      if (text === undefined) return null;
      const record = readCaseRecord(JSON.parse(text));
      if (record === null) throw new Error(`Drive file ${id} does not hold a case record`);
      return record;
    }),
    uploadCase: vi.fn(async (one: CaseRecord) => { const fileId = `f${next++}`; files.set(fileId, JSON.stringify(one)); return { fileId, caseId: one.id }; }),
    removeCase: vi.fn(async (id: string) => void files.delete(id)),
  } satisfies CaseDriveApi;
  return { files, drive };
};
const holding = (...ids: string[]) => caseRecordOf({ entries: ids.map((id) => entryOf(id, versionOf(`${id}-v`))) });
const idsOf = (record: CaseRecord | null | undefined) => record?.entries.map((one) => one.id);
const stampedPaper = (draftId: string, title: CaseRecord['papers'][number]['title'], purpose: CaseRecord['papers'][number]['purpose']) =>
  ({ draftId, title, purpose, filed: [] });

const hasUndefined = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some((item) => item === undefined || hasUndefined(item));
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record).some((key) => record[key] === undefined) || Object.values(record).some(hasUndefined);
  }
  return value === undefined;
};

const PARTY = 'Zorblax Quinbright';
const CASE_NAME = 'Quinbright 2032 invented case';
const EMAIL = 'advocate@example.com';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

describe('syncCases: no real name leaves in a request, a file name, a property or an error', () => {
  it('sends only ids and the record payload, and never uses PATCH or PUT', async () => {
    const local = caseRecordOf({
      name: { value: CASE_NAME, at: AT, device: 'dev-a' },
      people: [personOf('p1', PARTY, ['Zorblax Q.'])],
      entries: [entryOf('e1', versionOf('e1-v', { content: factOf(`${PARTY} sealed the invented shop.`) }))],
      papers: [stampedPaper('p1', { value: `Petition of ${PARTY}`, at: AT, device: 'dev-a' },
        { value: `Purpose about ${PARTY}`, at: AT, device: 'dev-a' })],
    });
    const remote = holding('e2');

    const calls: { url: URL; init: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/about')) return json({ user: { emailAddress: EMAIL } });
      calls.push({ url, init });
      if (init.method === 'GET' && url.searchParams.get('alt') === 'media') return json(remote);
      if (init.method === 'GET') return json({ files: [{ id: 'f0', name: 'case-d1.json', appProperties: { caseFile: 'd1' } }] });
      if (init.method === 'POST') return json({ id: 'new', name: 'case-d1.json', appProperties: { caseFile: 'd1' } });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;

    const drive = createCaseDriveApi({ getAccessToken: async () => 'made-up', expectedEmail: EMAIL, fetchImpl });
    const report = await syncCases(memory(local), drive);
    expect(report).toEqual({ uploaded: 1, downloaded: 1, failed: 0 });

    expect(calls.length).toBeGreaterThanOrEqual(4);
    for (const { url, init } of calls) {
      expect(['GET', 'POST', 'DELETE']).toContain(init.method);
      expect(url.toString()).not.toMatch(/Zorblax|Quinbright/);
      expect(JSON.stringify(init.headers ?? {})).not.toMatch(/Zorblax|Quinbright/);
      const body = String(init.body ?? '');
      if (init.method === 'POST') {
        // The multipart body holds the metadata part (file name and properties) and then the record itself.
        const start = body.indexOf('\r\n\r\n') + 4;
        const end = body.indexOf('\r\n--', start);
        const metadataText = body.slice(start, end);
        const metadata = JSON.parse(metadataText) as { name?: string; appProperties?: Record<string, string> };
        expect(metadataText).not.toMatch(/Zorblax|Quinbright/);
        expect(metadata).toEqual({ name: 'case-d1.json', parents: ['appDataFolder'], appProperties: { caseFile: 'd1' } });
      } else {
        expect(body).not.toMatch(/Zorblax|Quinbright/);
      }
    }
  });

  it('sends one upload and counts one failed case when Drive answers the upload with HTTP 500, and its error text holds no case content', async () => {
    const local = caseRecordOf({
      name: { value: CASE_NAME, at: AT, device: 'dev-a' },
      people: [personOf('p1', PARTY)],
      entries: [entryOf('e1', versionOf('e1-v', { content: factOf(`${PARTY} sealed the invented shop.`) }))],
    });
    const uploads: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/about')) return json({ user: { emailAddress: EMAIL } });
      if (url.pathname.endsWith('/upload/drive/v3/files')) { uploads.push(url.pathname); return json({ error: { message: 'invented refusal' } }, 500); }
      return json({ files: [] });
    }) as unknown as typeof fetch;
    const drive = createCaseDriveApi({ getAccessToken: async () => 'made-up', expectedEmail: EMAIL, fetchImpl });
    // Keep the error text the upload failure carries, without changing what sync sees.
    const errors: string[] = [];
    const observed: CaseDriveApi = {
      ...drive,
      uploadCase: async (record) => {
        try {
          return await drive.uploadCase(record);
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
          throw error;
        }
      },
    };
    const report = await syncCases(memory(local), observed);
    expect(report).toEqual({ uploaded: 0, downloaded: 0, failed: 1 });
    expect(uploads).toHaveLength(1);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/HTTP 500/);
    expect(errors[0]).not.toMatch(/Zorblax|Quinbright/);
    expect(JSON.stringify(report)).not.toMatch(/Zorblax|Quinbright/);
  });
  it('refuses to upload a new record whose id is empty or whitespace, before any request is sent', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/about')) return json({ user: { emailAddress: EMAIL } });
      calls.push(url.pathname);
      return json({});
    }) as unknown as typeof fetch;
    const drive = createCaseDriveApi({ getAccessToken: async () => 'made-up', expectedEmail: EMAIL, fetchImpl });
    await expect(drive.uploadCase(caseRecordOf({ id: '   ', people: [personOf('p1', PARTY)] }))).rejects.toThrow(/non-space/);
    await expect(drive.uploadCase(caseRecordOf({ id: '' }))).rejects.toThrow(/non-space/);
    expect(calls).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('syncCases: stamps', () => {
  it('keeps a stored stamp in the future untouched and lets a stamp after it win', async () => {
    const future = '2040-01-01T00:00:00.000Z';
    const later = '2040-01-01T00:00:00.001Z';
    const local = caseRecordOf({
      name: { value: 'Invented case kept by a fast clock', at: future, device: 'dev-b' },
      papers: [stampedPaper('p1', { value: 'Fast clock title', at: future, device: 'dev-b' },
        { value: 'Fast clock purpose', at: future, device: 'dev-b' })],
    });
    const older = caseRecordOf({
      name: { value: 'Older name', at: AT, device: 'dev-a' },
      papers: [stampedPaper('p1', { value: 'Older title', at: AT, device: 'dev-a' },
        { value: 'Older purpose', at: AT, device: 'dev-a' })],
    });
    const firstStore = memory(local);
    const first = folder(older);
    await syncCases(firstStore, first.drive);
    const kept = await firstStore.get('d1');
    // The stored record still holds the local future stamp, untouched: no clock wrote a new one.
    expect(kept?.name).toEqual(local.name);
    const uploadedFirst = first.drive.uploadCase.mock.calls[0]?.[0];
    expect(uploadedFirst?.name).toEqual(local.name);
    expect(uploadedFirst?.papers[0]?.title).toEqual(local.papers[0]?.title);
    expect(uploadedFirst?.papers[0]?.purpose).toEqual(local.papers[0]?.purpose);
    // A record written after it (max(now, old stamp + 1)) wins at the next sync, with its own stamp.
    const writtenLater = caseRecordOf({
      name: { value: 'Written after the future stamp', at: later, device: 'dev-a' },
      papers: [stampedPaper('p1', { value: 'Later title', at: later, device: 'dev-a' },
        { value: 'Later purpose', at: later, device: 'dev-a' })],
    });
    const store = memory(local);
    await syncCases(store, folder(writtenLater).drive);
    const merged = await store.get('d1');
    expect(merged?.name).toEqual(writtenLater.name);
    expect(merged?.papers[0]?.title).toEqual(writtenLater.papers[0]?.title);
    expect(merged?.papers[0]?.purpose).toEqual(writtenLater.papers[0]?.purpose);
    // Nothing in the merged record has a stamp that neither side held.
    const stamps = new Set([future, later, AT]);
    expect(stamps.has(merged?.name.at ?? '')).toBe(true);
    expect(stamps.has(merged?.papers[0]?.title.at ?? '')).toBe(true);
    expect(stamps.has(merged?.papers[0]?.purpose?.at ?? '')).toBe(true);
  });
});

describe('syncCases: stored shapes survive JSON', () => {
  it('test helper hasUndefined finds an undefined list item as the product helper does', () => {
    expect(hasUndefined({ filed: [undefined] })).toBe(true);
    expect(hasUndefined({ filed: [null] })).toBe(false);
  });
  it('stores and uploads records whose JSON round trip deep-equals them and that hold no undefined', async () => {
    const local = caseRecordOf({
      entries: [entryOf('e1', versionOf('e1-v'))],
      people: [personOf('p1', 'Invented person', ['Invented alias'])],
      papers: [stampedPaper('p1', { value: 'Invented paper', at: AT, device: 'dev-a' }, null)],
    });
    const { files, drive } = folder();
    const store = memory(local);
    expect(await syncCases(store, drive)).toEqual({ uploaded: 1, downloaded: 0, failed: 0 });

    const stored = await store.get('d1');
    expect(stored).toEqual(JSON.parse(JSON.stringify(stored)));
    expect(hasUndefined(stored)).toBe(false);
    const uploaded = drive.uploadCase.mock.calls[0]?.[0];
    expect(uploaded).toEqual(JSON.parse(JSON.stringify(uploaded)));
    expect(hasUndefined(uploaded)).toBe(false);
    expect([...files.values()][0]).toEqual(JSON.parse(JSON.stringify([...files.values()][0])));

    const merged = await (async () => {
      const both = memory(local);
      await syncCases(both, folder(holding('e9')).drive);
      return both.get('d1');
    })();
    expect(idsOf(merged)).toEqual(['e1', 'e9']);
    expect(merged).toEqual(JSON.parse(JSON.stringify(merged)));
    expect(hasUndefined(merged)).toBe(false);
  });

  it('keeps a deleted case deleted, uploads the empty deleted record and removes the live remote file it replaced', async () => {
    const local = caseRecordOf({ deleted: true, people: [], entries: [], papers: [], name: { value: '', at: AT, device: 'dev-a' } });
    const { files, drive } = folder(holding('e2'));
    const store = memory(local);
    const report = await syncCases(store, drive);
    expect(report).toEqual({ uploaded: 1, downloaded: 1, failed: 0 });
    const stored = await store.get('d1');
    expect(stored?.deleted).toBe(true);
    expect(stored?.entries).toEqual([]);
    expect(stored?.name.value).toBe('');
    const uploaded = drive.uploadCase.mock.calls[0]?.[0];
    expect(uploaded?.deleted).toBe(true);
    expect(uploaded?.entries).toEqual([]);
    expect(uploaded?.people).toEqual([]);
    expect(uploaded?.papers).toEqual([]);
    expect(uploaded?.name.value).toBe('');
    expect(drive.removeCase.mock.calls.map(([fileId]) => fileId)).toEqual(['f0']);
    expect([...files.keys()]).not.toContain('f0');
    expect(files.size).toBe(1);
  });

  it('normalises a record holding an undefined value before storing and uploading, so the next run uploads nothing and a second device reads it', async () => {
    const damagedPaper = { draftId: 'p1', title: { value: 'Invented paper', at: AT, device: 'dev-a' },
      purpose: undefined, filed: [] } as unknown as CaseRecord['papers'][number];
    const damagedVersion = { ...versionOf('e1-v'), junk: undefined } as unknown as CaseVersion;
    const local = caseRecordOf({ entries: [entryOf('e1', damagedVersion)], papers: [damagedPaper] });
    const { files, drive } = jsonDrive();
    const store = memory(local);

    expect(await syncCases(store, drive)).toEqual({ uploaded: 1, downloaded: 0, failed: 0 });
    const stored = await store.get('d1');
    expect(hasUndefined(stored)).toBe(false);
    expect(stored).toEqual(JSON.parse(JSON.stringify(stored)));
    const uploaded = drive.uploadCase.mock.calls[0]?.[0];
    expect(hasUndefined(uploaded)).toBe(false);
    expect(uploaded).toEqual(JSON.parse(JSON.stringify(uploaded)));

    // The next run finds its own uploaded file identical: no new upload and no new Drive file.
    expect(await syncCases(store, drive)).toEqual({ uploaded: 0, downloaded: 1, failed: 0 });
    expect(files.size).toBe(1);

    // A second device downloads and reads the record without a failed case.
    const other = memory();
    expect(await syncCases(other, drive)).toEqual({ uploaded: 0, downloaded: 1, failed: 0 });
    const copy = await other.get('d1');
    expect(copy).not.toBeNull();
    expect(hasUndefined(copy)).toBe(false);
    expect(copy).toEqual(JSON.parse(JSON.stringify(copy)));
    expect(copy?.papers).toHaveLength(1);
    expect(copy?.entries.map((one) => one.id)).toEqual(['e1']);
  });

  it('keeps one version row when the stored copy holds an undefined value and the remote copy is clean', async () => {
    const damagedVersion = { ...versionOf('e1-v'), junk: undefined } as unknown as CaseVersion;
    const store = memory(caseRecordOf({ entries: [entryOf('e1', damagedVersion)] }));
    const { drive } = folder(holding('e1'));
    expect(await syncCases(store, drive)).toEqual({ uploaded: 0, downloaded: 1, failed: 0 });
    const stored = await store.get('d1');
    expect(stored?.entries[0]?.versions).toHaveLength(1);
    expect(hasUndefined(stored)).toBe(false);
    expect(stored).toEqual(JSON.parse(JSON.stringify(stored)));
    expect(drive.uploadCase).not.toHaveBeenCalled();
  });

  // Decision (rev-a6-3 M1): records written by an earlier build with an empty or whitespace id still open, and new
  // writes refuse such an id. Sync skips those old records and files, so the run never fails on every pass and the
  // stored data stays as it is on the device.
  it('skips a record or Drive file from an earlier build with an empty or whitespace id, with no failure on any run', async () => {
    const old = caseRecordOf({ id: '   ', entries: [entryOf('e1', versionOf('e1-v'))] });
    const alsoOld = caseRecordOf({ id: '' });
    const oldStore = memory(old, alsoOld);
    const empty = jsonDrive();
    expect(await syncCases(oldStore, empty.drive)).toEqual({ uploaded: 0, downloaded: 0, failed: 0 });
    expect(await syncCases(oldStore, empty.drive)).toEqual({ uploaded: 0, downloaded: 0, failed: 0 });
    expect(empty.drive.uploadCase).not.toHaveBeenCalled();
    expect([...empty.files.keys()]).toEqual([]);
    expect(await oldStore.get('   ')).toEqual(old);
    expect(await oldStore.get('')).toEqual(alsoOld);

    // A real case in the same store still syncs while the old record stays untouched.
    const mixed = memory(old, holding('e1'));
    const target = jsonDrive();
    expect(await syncCases(mixed, target.drive)).toEqual({ uploaded: 1, downloaded: 0, failed: 0 });
    expect(await mixed.get('   ')).toEqual(old);
    expect(idsOf(await mixed.get('d1'))).toEqual(['e1']);

    // A Drive file an earlier build wrote with a whitespace case id is left on Drive and not counted failed.
    const other = memory();
    const oldFile = jsonDrive(caseRecordOf({ id: '   ', entries: [entryOf('e1', versionOf('e1-v'))] }));
    expect(await syncCases(other, oldFile.drive)).toEqual({ uploaded: 0, downloaded: 0, failed: 0 });
    expect(await syncCases(other, oldFile.drive)).toEqual({ uploaded: 0, downloaded: 0, failed: 0 });
    expect([...oldFile.files.keys()]).toEqual(['f0']);
    expect(oldFile.drive.downloadCase).not.toHaveBeenCalled();
  });
});
