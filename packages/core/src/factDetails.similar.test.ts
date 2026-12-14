// Two similar place names, one of them a word the advocate hid. The finder of a lost detail must not be fooled by the
// masker: a hidden word is a whole word, so it swallows no neighbour that merely looks like it, and what the model
// gets back is unmasked before the drafted facts are read. The check reads the real names, on the device, as always.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, mask, unmask } from './masking';
import { detailGaps } from './factDetails';

const hiddenMap = buildMaskMapFromParties([
  { id: 'p1', name: 'Exampurpur', aliases: [], order: 1, hidden: true },
  { id: 'p2', name: 'Ramesh Kumar', aliases: [], order: 0 },
]);

describe('detailGaps and the masker, on two similar place names', () => {
  it('masks the hidden word whole and leaves the similar one readable', () => {
    const masked = mask('The land in village Exampurpur and village Exampur was sold.', hiddenMap);
    expect(masked).toContain('village [[PARTY_');
    expect(masked).toContain('and village Exampur was sold');
    expect(unmask(masked, hiddenMap)).toBe('The land in village Exampurpur and village Exampur was sold.');
  });

  it('does not read the similar name as part of the hidden one, in either direction', () => {
    const both = mask('Exampurpur and Exampur', hiddenMap);
    expect(both).toMatch(/^\[\[PARTY_\d+\]\] and Exampur$/u);
    // A hidden word never stands for the shorter name, and the shorter name never stands for it.
    expect(mask('Exampur', hiddenMap)).toBe('Exampur');
    expect(unmask(both, hiddenMap)).toContain('Exampurpur');
  });

  it('reports the similar place the draft left out, and not the hidden word itself', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'The land in village Exampurpur and village Exampur was sold.', status: 'confirmed' }],
      // The draft the model returned, already unmasked in the browser: it kept the hidden word and dropped the other.
      draft: 'The land in village Exampurpur was sold.',
      heldNames: ['Exampurpur'],
    });
    expect(gaps.map((gap) => [gap.kind, gap.detail])).toEqual([['place', 'Exampur']]);
  });

  it('reports both when both are missing, one line each', () => {
    const gaps = detailGaps({
      facts: [{ id: 'f1', text: 'The land in village Exampurpur and village Exampur was sold.', status: 'confirmed' }],
      draft: 'The land was sold.',
    });
    expect(gaps.map((gap) => gap.detail).sort()).toEqual(['Exampur', 'Exampurpur']);
  });

  it('keeps a masked name whole when the masker is asked for the draft text of a party', () => {
    const masked = mask('Ramesh Kumar sold the land in village Exampurpur.', hiddenMap);
    expect(masked).toMatch(/^\[\[PARTY_\d+\]\] sold the land in village \[\[PARTY_\d+\]\]\.$/u);
    expect(unmask(masked, hiddenMap)).toBe('Ramesh Kumar sold the land in village Exampurpur.');
    expect(detailGaps({
      facts: [{ id: 'f1', text: 'Ramesh Kumar sold the land in village Exampurpur.', status: 'confirmed' }],
      draft: 'The petitioner sold the land in village Exampurpur.',
      heldNames: ['Ramesh Kumar', 'Exampurpur'],
    })).toEqual([]);
  });
});
