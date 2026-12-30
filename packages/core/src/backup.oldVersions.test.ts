// Backup files written by older releases import through the core backup path: every typed word comes back, fields
// this build does not know are kept, and nothing throws on them. Invented drafts and names only.
import { describe, expect, it } from 'vitest';
import type { BackupPayload, DraftRecord } from './types';
import { decryptBackup, encryptBackup } from './backup';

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

const draft = (id: string, over: Partial<DraftRecord['meta']> = {}, body: Record<string, unknown> = {}): DraftRecord => ({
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
  },
  body: { kind: 'matter', version: 1, entryMode: 'interview', bareFacts: `Invented facts for ${id}`, ...body },
});

// The shapes the release writers made: 1.17 wrote only schemaVersion, exportedAt and drafts, and its meta had no
// restoredAt; 1.30 wrote settings and defectChecks and a local restoredAt; 1.47 also carried diaryBy.
const shapes: Array<[string, unknown]> = [
  ['1.17', {
    schemaVersion: 1,
    exportedAt: NOW,
    drafts: [draft('d117')],
  }],
  ['1.30', {
    schemaVersion: 1,
    exportedAt: NOW,
    drafts: [draft('d130', { restoredAt: '2026-12-19T08:00:00.000Z' } as Partial<DraftRecord['meta']>)],
    defectChecks: OLD_DEFECT_CHECKS,
    settings: { reportOrder: ['Invented Reporter'] },
  }],
  ['1.47', {
    schemaVersion: 1,
    exportedAt: NOW,
    drafts: [draft('d147', {
      restoredAt: '2026-12-19T08:00:00.000Z',
      diaryBy: OLD_DIARY_BY,
    } as unknown as Partial<DraftRecord['meta']>, { diary: [OLD_DIARY_ENTRY] })],
    defectChecks: OLD_DEFECT_CHECKS,
    settings: { reportOrder: ['Invented Reporter'] },
  }],
];

describe('backup files of earlier releases', () => {
  it.each(shapes)('a %s file opens with every typed word and its unknown fields kept', async (version, payload) => {
    // A field nobody in this build writes stays where the file put it, and no parser throws on it.
    const withUnknown = {
      ...(payload as Record<string, unknown>),
      futureTopField: { kept: true },
      drafts: [{
        ...((payload as BackupPayload).drafts[0] as unknown as Record<string, unknown>),
        futureDraftField: { a: 1 },
        meta: {
          ...((((payload as BackupPayload).drafts[0] as unknown as Record<string, unknown>).meta) as Record<string, unknown>),
          futureMetaField: 'kept',
        },
        body: {
          ...((((payload as BackupPayload).drafts[0] as unknown as Record<string, unknown>).body) as Record<string, unknown>),
          unknownBodyField: ['kept'],
        },
      }],
    };
    const file = await encryptBackup(withUnknown as unknown as BackupPayload, PASSWORD, { iterations: 1000 });

    const read = await decryptBackup(file, PASSWORD);

    const one = read.drafts[0] as unknown as Record<string, unknown>;
    const meta = one.meta as Record<string, unknown>;
    const body = one.body as Record<string, unknown>;
    if (version === '1.47') {
      expect(meta.diaryBy).toEqual(OLD_DIARY_BY);
      expect(body.diary).toEqual([OLD_DIARY_ENTRY]);
    } else {
      expect(meta.diaryBy).toBeUndefined();
    }
    expect(body.bareFacts).toBe(`Invented facts for ${(one.meta as { id: string }).id}`);
    expect(body.unknownBodyField).toEqual(['kept']);
    expect(one.futureDraftField).toEqual({ a: 1 });
    expect(meta.futureMetaField).toBe('kept');
    expect((read as unknown as Record<string, unknown>).futureTopField).toEqual({ kept: true });
    if (version === '1.17') expect((read as unknown as Record<string, unknown>).defectChecks).toBeUndefined();
    else expect((read as unknown as Record<string, unknown>).defectChecks).toEqual(OLD_DEFECT_CHECKS);
    expect((read as unknown as Record<string, unknown>).settings).toEqual((payload as Record<string, unknown>).settings);
    expect(read.exportedAt).toBe(NOW);
  });

  it('keeps Hindi typed facts and unknown fields at every level without a crash', async () => {
    const payload = {
      schemaVersion: 1,
      exportedAt: NOW,
      futureTopField: { kept: true },
      drafts: [draft('d-hindi', {}, { bareFacts: 'हिंदी तथ्य', unknownBodyField: ['kept'] })],
    };
    const file = await encryptBackup(payload as unknown as BackupPayload, PASSWORD, { iterations: 1000 });

    const read = await decryptBackup(file, PASSWORD);
    const one = read.drafts[0] as unknown as Record<string, unknown>;
    expect((one.body as Record<string, unknown>).bareFacts).toBe('हिंदी तथ्य');
    expect((one.body as Record<string, unknown>).unknownBodyField).toEqual(['kept']);
    expect((read as unknown as Record<string, unknown>).futureTopField).toEqual({ kept: true });
  });
});
