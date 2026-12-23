// C2c-2: the stored shape of a case record. A record kept or uploaded holds no undefined value, so it deep-equals
// its own JSON round trip, and a value that is no case record has no empty id.
import { describe, expect, it } from 'vitest';
import { AT, caseRecordOf, entryOf, versionOf } from './caseFixtures';
import { asStored } from './caseStored';
import { mergeCaseRecords } from './caseMerge';
import { entryState, readCaseRecord } from './caseState';
import type { CaseRecord, CaseVersion } from './caseTypes';

const hasUndefined = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some((item) => item === undefined || hasUndefined(item));
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record).some((key) => record[key] === undefined) || Object.values(record).some(hasUndefined);
  }
  return value === undefined;
};

const marked = { ...versionOf('e1-v'), junk: undefined } as unknown as CaseVersion;

describe('asStored', () => {
  it('drops an undefined key and turns an undefined list item into null, so the record survives a JSON round trip', () => {
    const record = caseRecordOf({
      entries: [entryOf('e1', marked)],
      papers: [{ draftId: 'p1', title: { value: 'Invented paper', at: AT, device: 'dev-a' },
        purpose: undefined, filed: [undefined] } as unknown as CaseRecord['papers'][number]],
    });
    const stored = asStored(record);
    expect(hasUndefined(stored)).toBe(false);
    expect(stored).toEqual(JSON.parse(JSON.stringify(stored)));
    expect(stored.entries[0]?.versions[0]).not.toHaveProperty('junk');
    expect(stored.papers[0]?.purpose).toBeNull();
    expect(stored.papers[0]).toHaveProperty('purpose');
  });
});

describe('readCaseRecord ids', () => {
  // Decision (rev-a6-3 M1): the earlier build wrote records with an empty or whitespace id, so the read rule keeps
  // accepting any string id and those records and old backups still open. Only a new write refuses such an id.
  it('keeps an earlier build record with an empty or whitespace-only id readable, and still refuses a non-string id', () => {
    expect(readCaseRecord(caseRecordOf({ id: '' }))).not.toBeNull();
    expect(readCaseRecord(caseRecordOf({ id: '   ' }))?.id).toBe('   ');
    expect(readCaseRecord(caseRecordOf({ id: 'd1' }))).not.toBeNull();
    expect(readCaseRecord({ ...caseRecordOf(), id: 7 })).toBeNull();
  });
});

describe('mergeCaseRecords with an undefined value', () => {
  it('counts a version holding an undefined key as the same clean version, so no duplicate row is kept', () => {
    const stored = caseRecordOf({ entries: [entryOf('e1', marked)] });
    const clean = caseRecordOf({ entries: [entryOf('e1', versionOf('e1-v'))] });
    expect(mergeCaseRecords(stored, clean).entries[0]?.versions).toHaveLength(1);
  });

  // Decision (rev-a6-3 M2): the merge drops undefined keys and list holes in the items it keeps, so both orders
  // give the very same clean record and an entry stays usable either way.
  it('gives the same clean record in both orders, equal to its JSON round trip, with the entry usable both ways', () => {
    const stored = caseRecordOf({ entries: [entryOf('e1', { ...versionOf('e1-v'), junk: undefined } as unknown as CaseVersion)] });
    const clean = caseRecordOf({ entries: [entryOf('e1', versionOf('e1-v'))] });
    const forward = mergeCaseRecords(stored, clean);
    const backward = mergeCaseRecords(clean, stored);
    expect(forward).toStrictEqual(backward);
    expect(forward).toStrictEqual(JSON.parse(JSON.stringify(forward)));
    expect(hasUndefined(forward)).toBe(false);
    expect(forward.entries[0]?.versions[0]).not.toHaveProperty('junk');
    expect(entryState(forward.entries[0]!)).toMatchObject({ kind: 'usable' });
    expect(entryState(backward.entries[0]!)).toMatchObject({ kind: 'usable' });
  });

  it('gives the same clean record in both orders when a kept list holds an undefined item', () => {
    const torn = caseRecordOf({
      people: [{ id: 'p1', name: 'Invented person', aliases: [], kind: 'party', hide: [undefined as never] }],
      papers: [{ draftId: 'p1', title: { value: 'Invented paper', at: AT, device: 'dev-a' }, purpose: null, filed: [undefined as never] }],
    });
    const clean = caseRecordOf({
      people: [{ id: 'p1', name: 'Invented person', aliases: [], kind: 'party', hide: [] }],
      papers: [{ draftId: 'p1', title: { value: 'Invented paper', at: AT, device: 'dev-a' }, purpose: null, filed: [] }],
    });
    const forward = mergeCaseRecords(torn, clean);
    const backward = mergeCaseRecords(clean, torn);
    expect(forward).toStrictEqual(backward);
    expect(forward).toStrictEqual(JSON.parse(JSON.stringify(forward)));
    expect(hasUndefined(forward)).toBe(false);
    expect(forward.papers[0]?.filed).toEqual([null]);
    expect(forward.people[0]?.hide).toEqual([null]);
  });

  it('keeps a paper whose purpose is undefined with the contract null, so the stored paper is readable', () => {
    const paper = { draftId: 'p1', title: { value: 'Invented paper', at: AT, device: 'dev-a' },
      purpose: undefined, filed: [] } as unknown as CaseRecord['papers'][number];
    const merged = asStored(mergeCaseRecords(caseRecordOf({ papers: [paper] }), caseRecordOf()));
    expect(merged.papers[0]?.purpose).toBeNull();
    expect(readCaseRecord(merged)).not.toBeNull();
  });
});
