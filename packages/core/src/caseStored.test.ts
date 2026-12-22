// C2c-2: the stored shape of a case record. A record kept or uploaded holds no undefined value, so it deep-equals
// its own JSON round trip, and a value that is no case record has no empty id.
import { describe, expect, it } from 'vitest';
import { AT, caseRecordOf, entryOf, versionOf } from './caseFixtures';
import { asStored } from './caseStored';
import { mergeCaseRecords } from './caseMerge';
import { readCaseRecord } from './caseState';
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
  it('refuses an empty or whitespace-only id, as it refuses any other record that is not a case record', () => {
    expect(readCaseRecord(caseRecordOf({ id: '' }))).toBeNull();
    expect(readCaseRecord(caseRecordOf({ id: '   ' }))).toBeNull();
    expect(readCaseRecord(caseRecordOf({ id: 'd1' }))).not.toBeNull();
  });
});

describe('mergeCaseRecords with an undefined value', () => {
  it('counts a version holding an undefined key as the same clean version, so no duplicate row is kept', () => {
    const stored = caseRecordOf({ entries: [entryOf('e1', marked)] });
    const clean = caseRecordOf({ entries: [entryOf('e1', versionOf('e1-v'))] });
    expect(mergeCaseRecords(stored, clean).entries[0]?.versions).toHaveLength(1);
  });

  it('keeps a paper whose purpose is undefined with the contract null, so the stored paper is readable', () => {
    const paper = { draftId: 'p1', title: { value: 'Invented paper', at: AT, device: 'dev-a' },
      purpose: undefined, filed: [] } as unknown as CaseRecord['papers'][number];
    const merged = asStored(mergeCaseRecords(caseRecordOf({ papers: [paper] }), caseRecordOf()));
    expect(merged.papers[0]?.purpose).toBeNull();
    expect(readCaseRecord(merged)).not.toBeNull();
  });
});
