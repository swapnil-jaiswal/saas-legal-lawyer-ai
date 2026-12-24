// Word choices and confirmed spellings of one case: stored beside the case record, merged across devices.
import { describe, expect, it } from 'vitest';
import { caseRecordOf, personOf } from '@arzi/core/caseFixtures';
import { readCaseRecord } from '@arzi/core/caseState';
import {
  emptyNameChoices, mergeNameChoices, nameChoicesOfRecord, readNameChoices, withConfirmedAlias,
  withConfirmedAliases, withSpellingsChecked, withWordChoice, spellingsChecked, wordChoiceOf, type CaseNameChoices,
} from './nameChoices';
import { checkBackupPayload } from './backup';
import { foldName } from './caseNameForms';

const k = (word: string) => foldName(word);

const AT = '2031-03-01T10:00:00.000Z';
const EARLIER = '2031-03-01T09:00:00.000Z';
const LATER = '2031-03-01T11:00:00.000Z';
const FUTURE = '2040-01-01T00:00:00.000Z';

const choice = (personId: string, word: string, value: 'hide' | 'ask', at: string): CaseNameChoices =>
  withWordChoice(emptyNameChoices('c1'), personId, word, value, at);

const roundTrip = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe('word choices of one case', () => {
  it('a lost or unreadable item reads every word as ask', () => {
    expect(wordChoiceOf(null, 'p1', 'Mirel')).toBe('ask');
    expect(wordChoiceOf(undefined, 'p1', 'Mirel')).toBe('ask');
    expect(readNameChoices({ caseId: 'c1', people: { p1: { words: { Mirel: { choice: 'show', at: AT } } } } }))
      .toEqual({ caseId: 'c1', people: { p1: { words: {}, confirmedAliases: [] } } });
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
    const item = withWordChoice(emptyNameChoices(record.id), 'p1', 'Mirel', 'hide', AT);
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
    expect(merged.people.p1?.words[k('Mirel')]).toEqual({ choice: 'hide', at: LATER });
    expect(merged.people.p1?.words[k('Rao')]).toEqual({ choice: 'hide', at: AT });
    expect(merged.people.p2?.words[k('Sunita')]?.choice).toBe('hide');
    expect(mergeNameChoices(merged, a)).toEqual(merged);
  });

  it('keeps a future stamp untouched and places a later choice after it', () => {
    const first = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'ask', FUTURE);
    expect(first.people.p1?.words[k('Mirel')]?.at).toBe(FUTURE);
    const next = withWordChoice(first, 'p1', 'Mirel', 'hide', AT);
    expect(next.people.p1?.words[k('Mirel')]?.choice).toBe('hide');
    expect(next.people.p1?.words[k('Mirel')]?.at).toBe('2040-01-01T00:00:00.001Z');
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

describe('keys that look like object names', () => {
  it.each(['constructor', 'toString', '__proto__'])('any word works as a key: %s', (key) => {
    const item = choice('p1', key, 'hide', AT);
    expect(wordChoiceOf(item, 'p1', key)).toBe('hide');
    const read = readNameChoices(roundTrip(item));
    expect(read).not.toBeNull();
    expect(wordChoiceOf(read, 'p1', key)).toBe('hide');
    // A merge where only one side holds the word keeps the whole mark.
    const merged = mergeNameChoices(emptyNameChoices('c1'), item);
    expect(Object.hasOwn(merged.people.p1!.words, k(key))).toBe(true);
    expect(merged.people.p1!.words[k(key)]).toEqual({ choice: 'hide', at: AT });
    expect(wordChoiceOf(readNameChoices(roundTrip(merged)), 'p1', key)).toBe('hide');
  });

  it.each(['constructor', 'toString', '__proto__'])('any person id works as a key: %s', (id) => {
    const item = withWordChoice(emptyNameChoices('c1'), id, 'Mirel', 'hide', AT);
    expect(wordChoiceOf(item, id, 'Mirel')).toBe('hide');
    expect(wordChoiceOf(item, 'p1', 'Mirel')).toBe('ask');
    const merged = mergeNameChoices(emptyNameChoices('c1'), item);
    expect(Object.hasOwn(merged.people, id)).toBe(true);
    expect(wordChoiceOf(readNameChoices(roundTrip(merged)), id, 'Mirel')).toBe('hide');
    const next = withWordChoice(item, id, 'Rao', 'ask', AT);
    expect(wordChoiceOf(next, id, 'Mirel')).toBe('hide');
    expect(wordChoiceOf(next, id, 'Rao')).toBe('ask');
  });

  it('a word kept on both sides merges once and JSON reads back the same', () => {
    const left = choice('p1', 'toString', 'hide', EARLIER);
    const right = choice('p1', 'toString', 'hide', LATER);
    const merged = mergeNameChoices(left, right);
    expect(merged.people.p1!.words[k('toString')]).toEqual({ choice: 'hide', at: LATER });
    expect(readNameChoices(roundTrip(merged))).toEqual(merged);
  });
});

describe('damaged parts and unknown keys', () => {
  it('one damaged mark or person drops only itself and an extra key never empties the item', () => {
    const raw = {
      caseId: 'c1',
      v: 2,
      people: {
        p1: {
          words: {
            Mirel: { choice: 'hide', at: AT, note: 'new field' },
            Bad: { choice: 'show', at: AT },
            Bad2: { choice: 'hide', at: 'not a time' },
          },
          confirmedAliases: ['Mirel', 7],
          extra: true,
        },
        p2: 'broken',
        p3: { words: { Rao: { choice: 'hide', at: AT } }, confirmedAliases: [] },
      },
    };
    const read = readNameChoices(raw);
    expect(read).not.toBeNull();
    expect(read!.people.p1?.words).toEqual({ [k('Mirel')]: { choice: 'hide', at: AT, note: 'new field' } });
    expect(read!.people.p1?.confirmedAliases).toEqual(['Mirel']);
    expect(Object.hasOwn(read!.people, 'p2')).toBe(false);
    expect(wordChoiceOf(read, 'p1', 'Bad')).toBe('ask');
    expect(wordChoiceOf(read, 'p1', 'Mirel')).toBe('hide');
    expect(wordChoiceOf(read, 'p3', 'Rao')).toBe('hide');
    const next = withWordChoice(read, 'p1', 'Rao', 'ask', AT);
    expect(wordChoiceOf(next, 'p1', 'Mirel')).toBe('hide');
  });

  it('one damaged paper drops only itself', () => {
    const raw = {
      caseId: 'c1',
      people: {},
      papers: {
        m1: { Mirel: ['p1'], bad: 5 },
        m2: null,
        '': { Mirel: ['p1'] },
      },
    };
    const read = readNameChoices(raw);
    expect(read).not.toBeNull();
    expect(read!.papers).toEqual({ m1: { Mirel: ['p1'] } });
  });

  it('an unknown key is kept as it came', () => {
    const read = readNameChoices({ caseId: 'c1', people: {}, v: 2 });
    expect(read).toEqual({ caseId: 'c1', people: {}, v: 2 });
    expect(Object.keys(read!)).toEqual(['caseId', 'people', 'v']);
  });
});

describe('fields from a newer app', () => {
  it('keeps one more field at every level through reading, choosing and merging', () => {
    const raw = {
      caseId: 'c1',
      v: 2,
      people: {
        p1: {
          words: { Mirel: { choice: 'ask', at: AT, note: 'kept' } },
          confirmedAliases: ['Tandakar'],
          color: 'blue',
        },
      },
      papers: { m1: { Mirel: ['s1'] } },
      later: { nested: [1, 2] },
    };
    const read = readNameChoices(raw)!;
    const asRaw = read as unknown as Record<string, unknown>;
    expect(asRaw.v).toBe(2);
    expect(asRaw.later).toEqual({ nested: [1, 2] });
    const person = read.people.p1 as unknown as Record<string, unknown>;
    expect(person.color).toBe('blue');
    const words = person.words as Record<string, Record<string, unknown>>;
    expect(words[k('Mirel')]!.note).toBe('kept');
    expect(wordChoiceOf(read, 'p1', 'Mirel')).toBe('ask');

    const added = withWordChoice(read, 'p1', 'Rao', 'hide', AT);
    const addedRaw = added as unknown as Record<string, unknown>;
    expect(addedRaw.v).toBe(2);
    expect(addedRaw.later).toEqual({ nested: [1, 2] });
    const addedPerson = added.people.p1 as unknown as Record<string, unknown>;
    expect(addedPerson.color).toBe('blue');
    const addedWords = addedPerson.words as Record<string, Record<string, unknown>>;
    expect(addedWords[k('Mirel')]!.note).toBe('kept');

    const changed = withWordChoice(read, 'p1', 'Mirel', 'hide', LATER);
    const changedWords = changed.people.p1!.words as unknown as Record<string, Record<string, unknown>>;
    expect(changedWords[k('Mirel')]!.note).toBe('kept');
    expect(changedWords[k('Mirel')]!.choice).toBe('hide');

    const merged = mergeNameChoices(emptyNameChoices('c1'), added);
    const mergedRaw = merged as unknown as Record<string, unknown>;
    expect(mergedRaw.v).toBe(2);
    expect(mergedRaw.later).toEqual({ nested: [1, 2] });
    const mergedPerson = merged.people.p1 as unknown as Record<string, unknown>;
    expect(mergedPerson.color).toBe('blue');
    const mergedWords = mergedPerson.words as Record<string, Record<string, unknown>>;
    expect(mergedWords[k('Mirel')]!.note).toBe('kept');
    expect(readNameChoices(roundTrip(merged))).toEqual(merged);
  });
});

describe('confirmed spellings', () => {
  it('drops a blank confirmed spelling everywhere and joins new ones after the existing aliases', () => {
    const raw = {
      caseId: 'c1',
      people: { p1: { words: {}, confirmedAliases: ['', '   ', 'Beta'] } },
    };
    const read = readNameChoices(raw)!;
    expect(read.people.p1!.confirmedAliases).toEqual(['Beta']);
    const blank = withConfirmedAlias(emptyNameChoices('c1'), 'p1', '  ');
    expect(blank.people.p1?.confirmedAliases ?? []).toEqual([]);
    expect(mergeNameChoices(read, emptyNameChoices('c1')).people.p1!.confirmedAliases).toEqual(['Beta']);
    const record = caseRecordOf({ people: [personOf('p1', 'Mirel Tandakar', ['Zed', 'Alpha'])] });
    const item = withConfirmedAlias(withConfirmedAlias(emptyNameChoices('c1'), 'p1', 'Beta'), 'p1', 'Gamma');
    const next = withConfirmedAliases({ ...record, id: 'c1' } as typeof record, item);
    expect(next.people[0]?.aliases).toEqual(['Zed', 'Alpha', 'Beta', 'Gamma']);
    const rawChoices = {
      caseId: 'c1',
      people: { p1: { words: {}, confirmedAliases: ['', 'Beta'] } },
    } as CaseNameChoices;
    const joined = withConfirmedAliases({ ...record, id: 'c1' } as typeof record, rawChoices);
    expect(joined.people[0]?.aliases).toEqual(['Zed', 'Alpha', 'Beta']);
  });
});

describe('times compare as times', () => {
  it('a later instant wins even when its text sorts earlier', () => {
    const a = choice('p1', 'Mirel', 'ask', '2031-03-01T10:00:00Z');
    const b = choice('p1', 'Mirel', 'hide', '2031-03-01T10:00:00.500Z');
    expect(wordChoiceOf(mergeNameChoices(a, b), 'p1', 'Mirel')).toBe('hide');
    expect(wordChoiceOf(mergeNameChoices(b, a), 'p1', 'Mirel')).toBe('hide');
  });

  it('equal instants are a tie and hide wins in both orders', () => {
    const ask = { caseId: 'c1', people: { p1: { words: { Mirel: { choice: 'ask' as const, at: '2031-03-01T10:00:00Z' } }, confirmedAliases: [] } } };
    const hide = { caseId: 'c1', people: { p1: { words: { Mirel: { choice: 'hide' as const, at: '2031-03-01T10:00:00.000Z' } }, confirmedAliases: [] } } };
    expect(wordChoiceOf(mergeNameChoices(ask as CaseNameChoices, hide as CaseNameChoices), 'p1', 'Mirel')).toBe('hide');
    expect(wordChoiceOf(mergeNameChoices(hide as CaseNameChoices, ask as CaseNameChoices), 'p1', 'Mirel')).toBe('hide');
  });

  it('an invalid time is refused on write and dropped on read', () => {
    expect(() => withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', 'yesterday' as never)).toThrow(TypeError);
    expect(() => withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', '2031-02-30T10:00:00.000Z' as never)).toThrow(TypeError);
    const read = readNameChoices({
      caseId: 'c1',
      people: { p1: { words: { Mirel: { choice: 'hide', at: 'yesterday' }, Rao: { choice: 'hide', at: AT } }, confirmedAliases: [] } },
    });
    expect(read).not.toBeNull();
    expect(wordChoiceOf(read, 'p1', 'Mirel')).toBe('ask');
    expect(wordChoiceOf(read, 'p1', 'Rao')).toBe('hide');
  });

  it('a stamp far in the future never makes an unreadable year', () => {
    const last = '9999-12-31T23:59:59.999Z';
    const first = withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', last);
    const next = withWordChoice(first, 'p1', 'Mirel', 'ask', AT);
    expect(next.people.p1?.words[k('Mirel')]?.at).toBe(last);
    expect(readNameChoices(next)).toEqual(next);
    expect(wordChoiceOf(next, 'p1', 'Mirel')).toBe('ask');
  });

  it('an ask stamped far ahead of the clock never beats a hide', () => {
    const now = Date.now();
    const ahead = new Date(now + 60 * 60 * 1000).toISOString();
    const past = new Date(now - 60 * 60 * 1000).toISOString();
    const ask = choice('p1', 'Mirel', 'ask', ahead);
    const hide = choice('p1', 'Mirel', 'hide', past);
    expect(wordChoiceOf(mergeNameChoices(ask, hide), 'p1', 'Mirel')).toBe('hide');
    expect(wordChoiceOf(mergeNameChoices(hide, ask), 'p1', 'Mirel')).toBe('hide');
    const soon = new Date(now + 4 * 60 * 1000).toISOString();
    const close = choice('p1', 'Mirel', 'ask', soon);
    expect(wordChoiceOf(mergeNameChoices(close, hide), 'p1', 'Mirel')).toBe('ask');
  });
});

describe('the case id is needed', () => {
  it('an empty or missing case id is refused on write', () => {
    expect(() => withWordChoice(null, 'p1', 'Mirel', 'hide', AT)).toThrow(TypeError);
    expect(() => withWordChoice(emptyNameChoices('  '), 'p1', 'Mirel', 'hide', AT)).toThrow(TypeError);
    expect(() => withConfirmedAlias(null, 'p1', 'Mirel')).toThrow(TypeError);
    expect(withWordChoice(null, 'p1', 'Mirel', 'hide', AT, 'c1').caseId).toBe('c1');
    expect(withConfirmedAlias(null, 'p1', 'Mirel', 'c1').caseId).toBe('c1');
    expect(() => withWordChoice(emptyNameChoices('c1'), 'p1', 'Mirel', 'hide', AT, 'c2')).toThrow(TypeError);
  });

  it('two items of different cases are never merged', () => {
    expect(() => mergeNameChoices(emptyNameChoices('c1'), emptyNameChoices('c2'))).toThrow(TypeError);
    expect(mergeNameChoices(emptyNameChoices('c1'), null).caseId).toBe('c1');
    expect(mergeNameChoices(null, emptyNameChoices('c2')).caseId).toBe('c2');
  });

  it('a record and an item of different cases are refused', () => {
    const record = caseRecordOf({ id: 'c1', people: [personOf('p1', 'Mirel Tandakar', [])] });
    const item = choice('p1', 'Mirel', 'hide', AT);
    expect(() => nameChoicesOfRecord(record, emptyNameChoices('c2'))).toThrow(TypeError);
    expect(() => withConfirmedAliases(record, emptyNameChoices('c2'))).toThrow(TypeError);
    expect(() => withConfirmedAliases(record, emptyNameChoices('c2'))).toThrow(TypeError);
    expect(wordChoiceOf(nameChoicesOfRecord(record, item), 'p1', 'Mirel')).toBe('hide');
  });
});

describe('the word is folded on write and read', () => {
  it('the same word in other case or spelling finds the same choice', () => {
    const item = choice('p1', 'Sharma', 'hide', AT);
    expect(wordChoiceOf(item, 'p1', 'sharma')).toBe('hide');
    expect(wordChoiceOf(item, 'p1', 'SHARMA')).toBe('hide');
    const nukta = choice('p1', 'राज़', 'hide', AT);
    expect(wordChoiceOf(nukta, 'p1', 'राज')).toBe('hide');
    expect(Object.keys(nukta.people.p1!.words)).toEqual(['राज']);
  });

  it('a later choice under another spelling of the same word replaces the old one', () => {
    const left = choice('p1', 'Sharma', 'hide', EARLIER);
    const right = choice('p1', 'sharma', 'hide', LATER);
    const merged = mergeNameChoices(left, right);
    expect(Object.keys(merged.people.p1!.words)).toEqual([k('Sharma')]);
    expect(merged.people.p1!.words[k('Sharma')]).toEqual({ choice: 'hide', at: LATER });
  });
});

describe('the check of a person\'s spellings', () => {
  const mirel = { id: 'p1', name: 'Mirel Tandakar' };
  it('holds until the person is renamed, and another change of the person keeps it', () => {
    expect(spellingsChecked(null, mirel)).toBe(false);
    const item = withConfirmedAlias(withSpellingsChecked(null, mirel, AT, 'c1'), 'p1', 'Mirel T.');
    expect(spellingsChecked(roundTrip(item) as CaseNameChoices, { ...mirel, name: 'mirel  tandakar' })).toBe(true);
    expect(spellingsChecked(item, { ...mirel, name: 'Mirel Tandekar' })).toBe(false);
    expect(spellingsChecked(item, { ...mirel, id: 'p2' })).toBe(false);
  });
  it('merges to the later check from either side, and keeps the check only one device has', () => {
    const old = withSpellingsChecked(emptyNameChoices('c1'), mirel, EARLIER);
    const renamed = withSpellingsChecked(emptyNameChoices('c1'), { id: 'p1', name: 'Mirel Tandekar' }, LATER);
    expect(mergeNameChoices(old, renamed)).toEqual(mergeNameChoices(renamed, old));
    expect(mergeNameChoices(old, renamed).people.p1!.checked).toEqual({ at: LATER, name: k('Mirel Tandekar') });
    expect(spellingsChecked(mergeNameChoices(choice('p1', 'Mirel', 'hide', AT), old), mirel)).toBe(true);
    const tie = withSpellingsChecked(emptyNameChoices('c1'), { id: 'p1', name: 'Mirel Tandekar' }, EARLIER);
    expect(mergeNameChoices(old, tie)).toEqual(mergeNameChoices(tie, old));
  });
  it('asks for a new check when a spelling turns up that was not on screen', () => {
    const item = roundTrip(withSpellingsChecked(null, mirel, AT, 'c1', ['Mirell Tandakar', ''])) as CaseNameChoices;
    expect(spellingsChecked(item, mirel, ['mirell  tandakar'])).toBe(true);
    expect(spellingsChecked(item, mirel, ['Mirell Tandakar', 'Mirel Tandaker'])).toBe(false);
    expect(spellingsChecked(withSpellingsChecked(null, mirel, AT, 'c1'), mirel, ['Mirell'])).toBe(false);
  });
  it('a damaged check reads as none and loses nothing else', () => {
    const item = choice('p1', 'Mirel', 'hide', AT);
    for (const checked of [null, 'yes', {}, { at: 'never', name: 'x' }, { at: AT, name: '' }]) {
      const read = readNameChoices({ ...item, people: { p1: { ...item.people.p1, checked } } });
      expect(read).toEqual(item);
    }
  });
});
