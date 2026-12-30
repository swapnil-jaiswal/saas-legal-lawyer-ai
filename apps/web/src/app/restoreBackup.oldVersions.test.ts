// A backup written by an earlier release imports into the device store: every typed word is stored, unknown fields
// are kept or ignored without a crash, and a second import of the same file writes nothing and makes no copy.
import { describe, expect, it } from 'vitest';
import type { BackupPayload, DraftRecord } from '@arzi/core/types';
import { mergeDrafts } from '@arzi/core/drafts';
import { decryptBackup, encryptBackup } from '@arzi/core/backup';
import { openDraftStore } from '../storage/draftStore';
import { restoreBackup } from './restoreBackup';

const PASSWORD = 'correct ' + 'horse 1';
const NOW = '2026-12-21T10:00:00.000Z';
// The diary mark release 1.47 wrote: a tuple under the entry id, with the device, save count and entry stamp.
const OLD_DIARY_ENTRY = {
  id: 'e1',
  hearingDate: '2026-12-19',
  orderNote: 'Invented order note.',
  nextDate: null,
  courtOrJudge: '',
  toDo: '',
  createdAt: '2026-12-19T09:00:00.000Z',
  updatedAt: '2026-12-19T09:00:00.000Z',
  removedAt: null,
};
const OLD_DIARY_BY = { e1: ['dev-backup', 2, '2026-12-19T09:00:00.000Z'] };
// The defect settings release 1.30 and 1.47 wrote: kind, version, own checks and disabled built-ins.
const OLD_DEFECT_CHECKS = {
  kind: 'arzi-defect-checks',
  version: 1,
  own: [{ id: 'own_1', title: 'Invented check', description: 'Invented description', enabled: true }],
  disabledBuiltIn: ['invented_builtin_id'],
};
let account = 0;
const freshKey = (): string => `old-backup-${Date.now()}-${account++}`;

const draft = (id: string, over: Record<string, unknown> = {}, body: Record<string, unknown> = {}): DraftRecord => ({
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
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    versions: { 'dev-old': 1 },
    revision: 1,
    deleted: false,
    ...over,
  } as DraftRecord['meta'],
  body: { kind: 'matter', version: 1, entryMode: 'interview', bareFacts: `Invented facts for ${id}`, ...body },
});

// Shapes taken from what each release wrote: 1.17 had only the payload core, with no restoredAt on meta; 1.30
// carried restoredAt, settings and defectChecks; 1.47 also carried diaryBy.
const shapes: Array<[string, Record<string, unknown>]> = [
  ['1.17', {
    schemaVersion: 1,
    exportedAt: NOW,
    drafts: [draft('d117')],
  }],
  ['1.30', {
    schemaVersion: 1,
    exportedAt: NOW,
    drafts: [draft('d130', { restoredAt: '2026-12-19T08:00:00.000Z' })],
    defectChecks: OLD_DEFECT_CHECKS,
    settings: { reportOrder: ['Invented Reporter'] },
  }],
  ['1.47', {
    schemaVersion: 1,
    exportedAt: NOW,
    drafts: [draft('d147', { restoredAt: '2026-12-19T08:00:00.000Z', diaryBy: OLD_DIARY_BY }, { diary: [OLD_DIARY_ENTRY] })],
    defectChecks: OLD_DEFECT_CHECKS,
    settings: { reportOrder: ['Invented Reporter'] },
  }],
];

for (const [version, payload] of shapes) {
  describe(`a backup file written by release ${version}`, () => {
    it('imports with every typed word kept, unknown fields tolerated, and a second import makes no copy', async () => {
      const original = (payload.drafts as DraftRecord[])[0] as unknown as Record<string, unknown>;
      const withUnknown = {
        ...payload,
        drafts: [{
          ...original,
          futureDraftField: { a: 1 },
          meta: { ...(original.meta as Record<string, unknown>), unknownMetaField: 'kept' },
          body: { ...(original.body as Record<string, unknown>), unknownBodyField: ['kept'] },
        }],
      };
      const file = await encryptBackup(withUnknown as unknown as BackupPayload, PASSWORD, { iterations: 1000 });
      const read = await decryptBackup(file, PASSWORD);
      if (version === '1.17') expect((read as unknown as Record<string, unknown>).defectChecks).toBeUndefined();
      else expect((read as unknown as Record<string, unknown>).defectChecks).toEqual(OLD_DEFECT_CHECKS);
      expect((read as unknown as Record<string, unknown>).settings).toEqual(payload.settings);
      if (version === '1.47') expect((read.drafts[0] as unknown as { meta?: Record<string, unknown> } | undefined)?.meta?.diaryBy).toEqual(OLD_DIARY_BY);
      const store = await openDraftStore(freshKey());
      const restore = async () => {
        let n = 0;
        return restoreBackup(read.drafts, {
          store,
          merge: mergeDrafts,
          now: () => NOW,
          newId: () => `copy-${(n += 1)}`,
          deviceId: 'device-restore',
          isCurrent: () => true,
        });
      };

      const first = await restore();
      const id = ((payload.drafts as DraftRecord[])[0] as DraftRecord).meta.id;
      const stored = await store.get(id);
      expect(first.failed).toBe(0);
      expect(first.imported).toBe(1);
      expect(stored?.body.bareFacts).toBe(`Invented facts for ${id}`);
      expect(stored?.body.unknownBodyField).toEqual(['kept']);
      expect((stored as unknown as Record<string, unknown>).futureDraftField).toEqual({ a: 1 });
      expect((stored?.meta as unknown as Record<string, unknown>).unknownMetaField).toBe('kept');
      if (version === '1.47') {
        expect(stored?.meta.diaryBy).toEqual(OLD_DIARY_BY);
        expect(stored?.body.diary).toEqual([OLD_DIARY_ENTRY]);
      } else {
        expect(stored?.meta.diaryBy).toBeUndefined();
      }
      const afterFirst = await store.all();

      const second = await restore();

      expect(second).toMatchObject({ imported: 0, conflictCopies: 0, failed: 0 });
      expect(await store.all()).toEqual(afterFirst);
      if (version === '1.47') expect((await store.get(id))?.meta.diaryBy).toEqual(OLD_DIARY_BY);
    });
  });
}
