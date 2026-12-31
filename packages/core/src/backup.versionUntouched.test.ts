// normalizeDraftForRestore is the restore boundary for a draft from a backup file: a version written as the text "1"
// is the store's own version 1 (draftRepair.ts) and is handed back as the number 1. Every other version is left as it
// is, the same record, so an unknown or absent version is never silently changed to 1. Invented data only.
import { describe, expect, it } from 'vitest';
import { normalizeDraftForRestore } from './backup';
import type { DraftRecord } from './types';

const META = {
  id: 'd-invented', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 }, revision: 1, deleted: false,
};
const BODY = { kind: 'matter', version: 1, entryMode: 'interview', bareFacts: 'Invented facts of the draft.' };
const withVersion = (schemaVersion: unknown): DraftRecord =>
  ({ schemaVersion, meta: META, body: BODY }) as unknown as DraftRecord;

describe('normalizeDraftForRestore and the schema version', () => {
  it('hands a version written as the text "1" back as the number 1, with its words', () => {
    const text = normalizeDraftForRestore(withVersion('1'));
    expect(text.schemaVersion).toBe(1);
    expect(text.meta).toEqual(META);
    expect(text.body).toEqual(BODY);
    expect(normalizeDraftForRestore(withVersion(' 1 ')).schemaVersion).toBe(1);
  });

  for (const version of [2, '2', undefined, null]) {
    it(`leaves schemaVersion ${String(version)} as the same record`, () => {
      const draft = withVersion(version);
      const out = normalizeDraftForRestore(draft);
      expect(out).toBe(draft);
      expect(out.schemaVersion).toBe(draft.schemaVersion);
    });
  }
});
