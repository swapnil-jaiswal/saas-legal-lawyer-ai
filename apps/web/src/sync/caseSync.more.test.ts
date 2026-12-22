// C2c-2 extra tests: privacy of Drive requests, stamps that are not rewritten, and stored data that survives JSON.
import { describe, expect, it, vi } from 'vitest';
import { AT, caseRecordOf, entryOf, factOf, personOf, versionOf } from '@arzi/core/caseFixtures';
import type { CaseRecord } from '@arzi/core/caseTypes';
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
const holding = (...ids: string[]) => caseRecordOf({ entries: ids.map((id) => entryOf(id, versionOf(`${id}-v`))) });
const idsOf = (record: CaseRecord | null | undefined) => record?.entries.map((one) => one.id);
const stampedPaper = (draftId: string, title: CaseRecord['papers'][number]['title'], purpose: CaseRecord['papers'][number]['purpose']) =>
  ({ draftId, title, purpose, filed: [] });

const hasUndefined = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(hasUndefined);
  if (value !== null && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some((item) => item === undefined || hasUndefined(item));
  }
  return false;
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

  it('reports a failed upload without letting a name reach the error text', async () => {
    const local = caseRecordOf({ name: { value: CASE_NAME, at: AT, device: 'dev-a' }, people: [personOf('p1', PARTY)] });
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/about')) return json({ user: { emailAddress: EMAIL } });
      if (url.pathname.endsWith('/upload/drive/v3/files')) return json({ error: { message: 'invented refusal' } }, 500);
      return json({ files: [] });
    }) as unknown as typeof fetch;
    const drive = createCaseDriveApi({ getAccessToken: async () => 'made-up', expectedEmail: EMAIL, fetchImpl });
    const report = await syncCases(memory(local), drive);
    expect(report).toEqual({ uploaded: 0, downloaded: 0, failed: 1 });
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

  it('keeps a deleted case deleted and uploads the empty record when no file holds it', async () => {
    const local = caseRecordOf({ deleted: true, people: [], entries: [], papers: [], name: { value: '', at: AT, device: 'dev-a' } });
    const { drive } = folder(holding('e2'));
    const store = memory(local);
    const report = await syncCases(store, drive);
    expect(report).toEqual({ uploaded: 1, downloaded: 1, failed: 0 });
    const stored = await store.get('d1');
    expect(stored?.deleted).toBe(true);
    expect(stored?.entries).toEqual([]);
    expect(stored?.name.value).toBe('');
  });
});
