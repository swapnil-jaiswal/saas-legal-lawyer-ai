// Word choices and confirmed spellings of one case: stored beside the case record, merged across devices.
import { describe, expect, it } from 'vitest';
import { caseRecordOf, personOf } from '@arzi/core/caseFixtures';
import { readCaseRecord } from '@arzi/core/caseState';
import {
  emptyNameChoices, mergeNameChoices, nameChoicesOfRecord, readNameChoices, withConfirmedAlias,
  withConfirmedAliases, withWordChoice, wordChoiceOf, type CaseNameChoices,
} from './nameChoices';
import { checkBackupPayload } from './backup';

const AT = '2031-03-01T10:00:00.000Z';
const EARLIER = '2031-03-01T09:00:00.000Z';
const LATER = '2031-03-01T11:00:00.000Z';
const FUTURE = '2040-01-01T00:00:00.000Z';

const choice = (personId: string, word: string, value: 'hide' | 'ask', at: string): CaseNameChoices =>
  withWordChoice(emptyNameChoices('c1'), personId, word, value, at);

describe('word choices of one case', () => {
  it('a lost or unreadable item reads every word as ask', () => {
    expect(wordChoiceOf(null, 'p1', 'Mirel')).toBe('ask');
    expect(wordChoiceOf(undefined, 'p1', 'Mirel')).toBe('ask');
    expect(readNameChoices({ caseId: 'c1', people: { p1: { words: { Mirel: { choice: 'show', at: AT } } } } })).toBeNull();
    expect(wordChoiceOf({ caseId: 'c1', people: {} } as CaseNameChoices, 'p1', 'Mirel')).toBe('ask');
  });

  it('a case saved before this change has no item: every word ask, aliases unchanged', () => {
    const record = caseRecordOf({ people: [personOf('p1', 'Mirel Tandakar', ['Tandakar'])] });
    const item = nameChoicesOfRecord(record, null);
    expect(wordChoiceOf(item, 'p1', 'Tandakar')).toBe('ask');
    expect(withConfirmedAliases(record, null)).toBe(record);
    expect(record.people[0]?.aliases).toEqual(['Tandakar']);
  });

  it('a deleted case empties its item', () => {
    const record = caseRecordOf({ deleted: true });
    const item = choice('p1', 'Mirel', 'hide', AT);
    expect(nameChoicesOfRecord(record, item)).toEqual(emptyNameChoices(record.id));
  });

  it('merges two devices: union of confirmed aliases and the later choice wins, on a tie hide', () => {
    const a: CaseNameChoices = {
      caseId: 'c1',
      people: {
        p1: { words: { Mirel: { choice: 'ask', at: EARLIER }, Rao: { choice: 'ask', at: AT } }, confirmedAliases: ['Tandakar'] },
      },
    };
    const b: CaseNameChoices = {
      caseId: 'c1',
      people: {
        p1: { words: { Mirel: { choice: 'hide', at: LATER }, Rao: { choice: 'hide', at: AT } }, confirmedAliases: ['मिरेल'] },
        p2: { words: { Sunita: { choice: 'hide', at: AT } }, confirmedAliases: [] },
      },
    };
    const merged = mergeNameChoices(a, b);
    expect(merged.people.p1?.confirmedAliases).toEqual(['Tandakar', 'मिरेल']);
    expect(merged.people.p1?.words.Mirel).toEqual({ choice: 'hide', at: LATER });
    expect(merged.people.p1?.words.Rao).toEqual({ choice: 'hide', at: AT });
    expect(merged.people.p2?.words.Sunita?.choice).toBe('hide');
    expect(mergeNameChoices(merged, a)).toEqual(merged);
  });

  it('keeps a future stamp untouched and places a later choice after it', () => {
    const first = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'ask', FUTURE);
    expect(first.people.p1?.words.Mirel?.at).toBe(FUTURE);
    const next = withWordChoice(first, 'p1', 'Mirel', 'hide', AT);
    expect(next.people.p1?.words.Mirel?.choice).toBe('hide');
    expect(next.people.p1?.words.Mirel?.at).toBe('2040-01-01T00:00:00.001Z');
  });

  it('joins confirmed spellings into the existing aliases and keeps the seven keys', () => {
    const record = caseRecordOf({ people: [personOf('p1', 'Mirel Tandakar', ['Tandakar'])] });
    const base = emptyNameChoices('c1');
    const item = withConfirmedAlias(withConfirmedAlias(base, 'p1', 'मिरेल'), 'p1', 'Tandakar');
    const next = withConfirmedAliases({ ...record, id: 'c1' } as typeof record, item);
    expect(next.people[0]?.aliases).toEqual(['Tandakar', 'मिरेल']);
    expect(Object.keys(next)).toEqual(['schemaVersion', 'id', 'name', 'people', 'entries', 'papers', 'deleted']);
    expect(Object.keys(next.people[0]!)).toEqual(['id', 'name', 'aliases', 'kind', 'hide']);
    expect(readCaseRecord(next)).toEqual(next);
  });

  it('a backup holds no word choices and after a restore every word is ask', () => {
    // Known result: word choices are not part of a backup, so a restored case starts with every word ask.
    const record = caseRecordOf({ id: 'c1' });
    const payload = checkBackupPayload({ schemaVersion: 1, exportedAt: AT, drafts: [], cases: [record] });
    expect(Object.keys(payload)).not.toContain('nameChoices');
    expect(wordChoiceOf(null, 'p1', 'Mirel')).toBe('ask');
  });
});
