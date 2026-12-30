// A backup file from an earlier version whose drafts wrote schemaVersion as the text "1": the store still reads such a
// record as version 1 and repairs it, so the backup door accepts the same record and hands it back as version 1.
// Invented data only.
import { describe, expect, it } from 'vitest';
import { checkBackupPayload, decryptBackup, encryptBackup } from './backup';
import type { DraftRecord } from './types';

const PASSWORD = ['invented', 'password', 'for', 'test'].join('-');
const AT = '2031-04-05T09:00:00.000Z';
const META = {
  id: 'd-old', title: 'Invented old draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
  orderNote: '', paperSize: 'A4', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
  versions: { devA: 1 }, revision: 1, deleted: false,
};
const BODY = { kind: 'matter', version: 1, entryMode: 'interview', bareFacts: 'Invented facts of the old draft.' };
const payloadOf = (draft: unknown) => ({ schemaVersion: 1 as const, exportedAt: AT, drafts: [draft as DraftRecord] });

describe('a backup file whose draft has the schema version written as text', () => {
  it('is read by the backup check and handed back as version 1 with its words', () => {
    const checked = checkBackupPayload(payloadOf({ schemaVersion: '1', meta: META, body: BODY }));
    expect(checked.drafts).toHaveLength(1);
    expect(checked.drafts[0]?.schemaVersion).toBe(1);
    expect(checked.drafts[0]?.meta).toEqual(META);
    expect(checked.drafts[0]?.body).toEqual(BODY);
  });

  it('opens through encryption and decryption of a file made that way', async () => {
    const file = await encryptBackup(payloadOf({ schemaVersion: '1', meta: META, body: BODY }), PASSWORD, { iterations: 1000 });
    const opened = await decryptBackup(file, PASSWORD);
    expect(opened.drafts[0]?.schemaVersion).toBe(1);
    expect(opened.drafts[0]?.body).toEqual(BODY);
  });

  it('still refuses a draft whose version is unknown or absent', () => {
    expect(() => checkBackupPayload(payloadOf({ schemaVersion: 2, meta: META, body: BODY }))).toThrow();
    expect(() => checkBackupPayload(payloadOf({ meta: META, body: BODY }))).toThrow();
    expect(() => checkBackupPayload(payloadOf({ schemaVersion: '2', meta: META, body: BODY }))).toThrow();
  });

  it('gives the same restored record either way', () => {
    const asText = checkBackupPayload(payloadOf({ schemaVersion: '1', meta: META, body: BODY })).drafts[0] as DraftRecord;
    const asNumber = checkBackupPayload(payloadOf({ schemaVersion: 1, meta: META, body: BODY })).drafts[0] as DraftRecord;
    expect(asText).toEqual(asNumber);
  });
});
