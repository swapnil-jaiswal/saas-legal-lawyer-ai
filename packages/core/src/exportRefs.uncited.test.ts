// A judgment on the list can have no law report citation. The file still has to say which case the sentence rests on.
import { describe, expect, it } from 'vitest';
import type { AuthorityEntry } from './citations';
import { resolveExportRefs } from './exportRefs';
import { BLANK_DETAIL } from './parts';

const entry = (title: string, citation: string): AuthorityEntry => ({
  authority: { id: 'a1', ikDocId: '901', title, citation, court: 'Invented Court', date: '2001-01-01',
    fetchedAt: '2026-12-13T10:00:00.000Z' },
  source: 'search', addedAt: '2026-12-13T10:00:00.000Z', identity: 'found', passages: [],
});
const TEXT = 'No wall may be raised without notice {{cite:a1#p1}}.';
const printed = (title: string, citation: string): string =>
  resolveExportRefs(TEXT, new Map(), [entry(title, citation)]).text;

describe('a cited judgment with no law report citation', () => {
  it('prints its title, never nothing', () => {
    expect(printed('Invented Holder v. Invented Ward', ''))
      .toBe('No wall may be raised without notice Invented Holder v. Invented Ward.');
    expect(printed('Invented Holder v. Invented Ward', '  ')).toContain('Invented Holder v. Invented Ward');
  });
  it('prints the blank when there is neither', () => {
    expect(printed('', '')).toBe(`No wall may be raised without notice ${BLANK_DETAIL}.`);
  });
  it('prints only the citation when there is one', () => {
    expect(printed('Invented Holder v. Invented Ward', '(2031) 4 ZQX 1'))
      .toBe('No wall may be raised without notice (2031) 4 ZQX 1.');
  });
});
