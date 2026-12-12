// The body helpers: a stored body is either read as a matter or reported as unreadable, never opened blank.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { bodyOf, readMatter, sameBody, sortedJson } from './matterBody';

describe('readMatter', () => {
  it('reads an empty body as the empty matter', () => {
    const read = readMatter({});
    expect(read.ok).toBe(true);
    if (read.ok) expect(read.matter).toEqual(emptyMatter());
  });

  it('reads a version-1 matter and keeps an extension field', () => {
    const read = readMatter({ ...emptyMatter(), bareFacts: 'a fact', surveyNote: 'kept' });
    expect(read.ok).toBe(true);
    if (read.ok) {
      expect(read.matter.bareFacts).toBe('a fact');
      expect((read.matter as unknown as Record<string, unknown>).surveyNote).toBe('kept');
    }
  });

  it('reports a newer version as unreadable instead of opening it blank', () => {
    const read = readMatter({ kind: 'matter', version: 2, bareFacts: 'a fact' });
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.errors.join(' ')).toContain('unsupported version');
  });

  it('reports a wrong shape as unreadable', () => {
    expect(readMatter({ kind: 'matter', version: 1, bareFacts: 7 }).ok).toBe(false);
    expect(readMatter({ kind: 'letter', version: 1 }).ok).toBe(false);
  });
});

describe('bodyOf and sameBody', () => {
  it('compares bodies regardless of key order', () => {
    expect(sameBody({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(sameBody({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('writes back the same JSON it read', () => {
    expect(sortedJson(bodyOf(emptyMatter()))).toBe(sortedJson(emptyMatter()));
  });
});
