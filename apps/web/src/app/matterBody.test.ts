// The body helpers: a stored body is either read as a matter or reported as unreadable, never opened blank.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { allParagraphs, bodyOf, readMatter, sameBody, sectionParagraphs, sortedJson } from './matterBody';

const AT = '2026-12-13T10:00:00.000Z';
const rev = (n: number, text: string) => ({ rev: n, createdAt: AT, paragraphs: [{ id: `p-${text}`, text, factIds: [], basis: null }],
  instruction: null, model: null, promptVersion: null });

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

// Finding 4: two revisions with one number must read the same way here, in the checks and in the export.
describe('the paragraphs in force when two revisions share a number', () => {
  const withDraft = (draft: SectionDraft): MatterBodyV1 =>
    ({ ...emptyMatter(), sections: { grounds: draft } });
  const duplicate: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [rev(1, 'the earlier text'), rev(1, 'the later text')] };

  it('reads the later of the two, as revisionInForce decides', () => {
    expect(sectionParagraphs(withDraft(duplicate), 'grounds').map((p) => p.text)).toEqual(['the later text']);
    expect(allParagraphs(withDraft(duplicate)).map((p) => p.text)).toEqual(['the later text']);
  });

  it('takes the last of three when the highest number is stored twice', () => {
    const three: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 2, staleBecause: null,
      revisions: [rev(1, 'the first'), rev(2, 'the second'), rev(2, 'the third')] };
    expect(sectionParagraphs(withDraft(three), 'grounds').map((p) => p.text)).toEqual(['the third']);
    expect(allParagraphs(withDraft(three)).map((p) => p.text)).toEqual(['the third']);
  });

  it('shows nothing for a section whose currentRev names no stored revision, as the export does', () => {
    const broken: SectionDraft = { sectionId: 'grounds', status: 'drafted', currentRev: 7, staleBecause: null,
      revisions: [rev(1, 'the only text')] };
    expect(sectionParagraphs(withDraft(broken), 'grounds')).toEqual([]);
    expect(allParagraphs(withDraft(broken))).toEqual([]);
  });
});
