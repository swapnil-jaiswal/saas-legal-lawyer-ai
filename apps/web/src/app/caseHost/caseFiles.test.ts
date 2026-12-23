// The writes of the wiring that touch the case store and drafts that are not open.
import { describe, expect, it } from 'vitest';
import { caseRecordOf, matterOf, paperOf } from '@arzi/core/caseFixtures';
import { linkPaper } from '@arzi/core/caseMembership';
import type { DraftRecord } from '@arzi/core/types';
import { listCases, releasePapers, startCase, writeDraftBody } from './caseFiles';
import { memoryStore, world } from './testHost';

const party = { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Meena Verma', aliases: [], description: '' };
let n = 0;
const stamp = { at: '2031-05-01T10:00:00.000Z', device: 'dev-a', newId: () => `fresh-${++n}` };

describe('startCase', () => {
  it('makes the record under the wanted id with the names of the paper', async () => {
    const { rows, store } = memoryStore();
    expect(await startCase(store, { wantedId: 'd1', inCase: false, name: ' Invented case ', parties: [party], stamp })).toBe('d1');
    expect(rows.get('d1')).toMatchObject({ name: { value: 'Invented case' }, deleted: false, people: [{ name: 'Meena Verma' }] });
  });
  it('takes a fresh id when the wanted one is used by another case or by a deleted one, which is left as it is', async () => {
    for (const deleted of [true, false]) {
      const held = caseRecordOf({ deleted });
      const { rows, store } = memoryStore([held]);
      const id = await startCase(store, { wantedId: 'd1', inCase: false, name: 'Second', parties: [], stamp });
      expect(id).toMatch(/^fresh-/);
      expect(rows.get('d1')).toBe(held);
      expect(rows.get(id!)).toMatchObject({ name: { value: 'Second' } });
    }
  });
  it('for a paper already in the case: joins a record that came meanwhile, and answers null for a deleted case', async () => {
    const held = caseRecordOf();
    const live = memoryStore([held]);
    expect(await startCase(live.store, { wantedId: 'd1', inCase: true, name: 'Other', parties: [], stamp })).toBe('d1');
    expect(live.rows.get('d1')!.name.value).toBe('Invented case 2031');
    const gone = memoryStore([caseRecordOf({ deleted: true })]);
    expect(await startCase(gone.store, { wantedId: 'd1', inCase: true, name: 'Other', parties: [], stamp })).toBeNull();
    expect(gone.rows.size).toBe(1);
  });
  it('answers null for a blank name and for a store that fails', async () => {
    const { rows, store } = memoryStore();
    expect(await startCase(store, { wantedId: 'd1', inCase: false, name: '  ', parties: [], stamp })).toBeNull();
    expect(rows.size).toBe(0);
    const broken = { ...store, update: async () => { throw new Error('full'); } };
    expect(await startCase(broken, { wantedId: 'd1', inCase: false, name: 'A', parties: [], stamp })).toBeNull();
  });
  it('answers null and creates no record when the paper names a case whose record is not on this device', async () => {
    const { rows, store } = memoryStore();
    expect(await startCase(store, { wantedId: 'd5', inCase: true, name: 'Typed name', parties: [party], stamp })).toBeNull();
    expect(rows.size).toBe(0);
    expect(await store.get('d5')).toBeNull();
  });
});

it('listCases gives the live cases by name with the number of their live papers', async () => {
  const { store } = memoryStore([caseRecordOf({ id: 'k2', name: { value: 'Zeta', at: '2031-03-01T10:00:00.000Z', device: 'dev-a' } }), caseRecordOf({ id: 'k1', name: { value: 'Alpha', at: '2031-03-01T10:00:00.000Z', device: 'dev-a' } }), caseRecordOf({ id: 'k3', deleted: true })]);
  const drafts = [paperOf('a', linkPaper(matterOf(), 'a', 'k1')), paperOf('b', linkPaper(matterOf(), 'b', 'k1'), { deleted: true })];
  expect(await listCases(store, drafts)).toEqual([{ id: 'k1', name: 'Alpha', papers: 1 }, { id: 'k2', name: 'Zeta', papers: 0 }]);
});

describe('releasePapers', () => {
  it('takes the case off the open paper through its editor and off every other paper that names it, taken-out ones too', async () => {
    const inCase = (id: string) => paperOf(id, linkPaper(matterOf(), id, 'd1'));
    const out = paperOf('d3', { ...linkPaper(matterOf(), 'd3', 'd1'), caseRegister: { version: 1, state: 'taken_out', links: [] } });
    const other = paperOf('d4', linkPaper(matterOf(), 'd4', 'd8'));
    const w = world({ drafts: [inCase('d1'), inCase('d2'), out, other], matter: linkPaper(matterOf(), 'd1', 'd1') });
    expect(await releasePapers(w.host(), w.paper(), 'd1')).toBe(0);
    expect(w.matter).not.toHaveProperty('caseRegister');
    for (const id of ['d2', 'd3']) {
      expect(w.drafts.get(id)!.body).not.toHaveProperty('caseRegister');
      expect(w.drafts.get(id)!.body).not.toHaveProperty('caseLink');
    }
    expect(w.drafts.get('d4')).toBe(other);
  });
  it('goes on after a paper that could not be written and then answers the number of those papers', async () => {
    const w = world({ drafts: ['d1', 'd2', 'd3'].map((id) => paperOf(id, linkPaper(matterOf(), id, 'd1'))) });
    const host = w.host();
    const tried: string[] = [];
    const answer = await releasePapers({ ...host, writeDraft: async (id, change) => { tried.push(id); return id === 'd2' ? false : host.writeDraft(id, change); } }, w.paper(), 'd1');
    expect(answer).toBe(1);
    expect(tried).toEqual(['d2', 'd3']);
  });
});

describe('writeDraftBody', () => {
  const storeOf = (record: DraftRecord | null, races = 0) => {
    let held = record;
    let left = races;
    return { read: () => held, get: async () => held, replaceIf: async (_id: string, expected: Record<string, number> | null, next: DraftRecord) => {
      if (left > 0 && held !== null) {
        left -= 1;
        held = { ...held, meta: { ...held.meta, versions: { d: held.meta.versions.d! + 1 } }, body: { ...(held.body as object), typedMeanwhile: true } };
        return false;
      }
      expect(expected).toEqual(held?.meta.versions);
      held = next;
      return true;
    } };
  };
  const io = { deviceId: 'dev-a', now: () => '2031-05-01T10:00:00.000Z' };
  const mark = (body: object) => ({ ...body, marked: true }) as never;
  it('writes with a raised version and reads again when another writer was first', async () => {
    const store = storeOf(paperOf('d2', matterOf()), 1);
    expect(await writeDraftBody(store, 'd2', mark, io)).toBe(true);
    expect(store.read()!.body).toMatchObject({ marked: true, typedMeanwhile: true });
    expect(store.read()!.meta.versions['dev-a']).toBeGreaterThan(0);
    expect(store.read()!.meta.updatedAt).toBe('2031-05-01T10:00:00.000Z');
  });
  it('answers false for a draft that is gone, deleted or unreadable, and after three lost races', async () => {
    expect(await writeDraftBody(storeOf(null), 'd2', mark, io)).toBe(false);
    expect(await writeDraftBody(storeOf(paperOf('d2', matterOf(), { deleted: true })), 'd2', mark, io)).toBe(false);
    expect(await writeDraftBody(storeOf(paperOf('d2', { kind: 'matter', version: 99 })), 'd2', mark, io)).toBe(false);
    expect(await writeDraftBody(storeOf(paperOf('d2', matterOf()), 3), 'd2', mark, io)).toBe(false);
  });
});
