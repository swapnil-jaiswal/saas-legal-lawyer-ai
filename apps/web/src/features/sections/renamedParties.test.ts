import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { withRenamedPartiesStale } from './renamedParties';

const party = (id: string, name: string): Party => ({ id, role: 'petitioner', order: 1, name, aliases: [], description: '' });
const holding = (text: string): MatterBodyV1 => ({ ...emptyMatter(), sections: { grounds: { sectionId: 'grounds',
  status: 'approved', currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: '2026-01-01T00:00:00.000Z',
    instruction: null, model: null, promptVersion: null, paragraphs: [{ id: 'p', text, factIds: [], basis: null }] }] } } });
const status = (text: string, before: Party[], after: Party[]): string | undefined =>
  withRenamedPartiesStale(holding(text), before, after).grounds?.status;

describe('a name that left the register', () => {
  it.each([
    ['Ilvar Brenmoor was dismissed.', 'Ilvar Brenmoor', 'Ilvar Brenmor'],
    ['ILVAR BRENMOOR was dismissed.', 'Ilvar Brenmoor', 'Mirel Tandakar'],
    ['Ilvar  Brenmoor, a teacher.', 'Ilvar Brenmoor', 'Ilvar'],
    ['Against (Ilvar Brenmoor).', 'Ilvar Brenmoor', 'Ilvar Brenmoorsingh'],
    ['श्री रमेश कुमार को हटाया गया।', 'रमेश कुमार', 'सुरेश कुमार'],
    ['रमेश को हटाया गया।', 'रमेश', 'रमेशा'],
    ['The order of Messrs. Quill (P) Ltd. stands.', 'Quill (P) Ltd.', 'Feather (P) Ltd.'],
  ])('%s is out of date', (text, old, now) => {
    expect(status(text, [party('a', old)], [party('a', now)])).toBe('stale');
  });

  it.each([
    ['nothing about the party', 'The order is bad.', 'Ilvar Brenmoor', 'Mirel Tandakar'],
    ['a name made longer', 'Ilvar was dismissed.', 'Ilvar', 'Ilvar Brenmoor'],
    ['part of another word', 'Ramesh was dismissed.', 'Ram', 'Shyam'],
    ['a Hindi name inside a longer word', 'रामेश्वर आए।', 'राम', 'श्याम'],
    ['spacing and case only', 'Ilvar Brenmoor came.', 'Ilvar Brenmoor', 'ilvar brenmoor '],
  ])('leaves %s alone', (_why, text, old, now) => {
    expect(status(text, [party('a', old)], [party('a', now)])).toBe('approved');
  });

  it('leaves the section alone when the name is kept as a spelling, or moves to another row', () => {
    const before = [party('a', 'Ilvar Brenmoor'), party('b', 'Mirel Tandakar')];
    expect(status('Ilvar Brenmoor came.', before, [{ ...party('a', 'I. Brenmoor'), aliases: ['Ilvar Brenmoor'] }]))
      .toBe('approved');
    expect(status('Ilvar Brenmoor came.', before, [party('a', 'Mirel Tandakar'), party('b', 'Ilvar Brenmoor')]))
      .toBe('approved');
  });
});
