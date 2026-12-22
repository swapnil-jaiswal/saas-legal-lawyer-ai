// Design round 2, print scoping follow-up: the sync card keeps its 16 px inside frame on Settings and on the full
// error card in the Due/Drafts foot row. The style sheet is read as text; the rendered print checks live in
// e2e/designRound2Print.spec.ts.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => fs.readFileSync(`${process.cwd()}/apps/web/src/${path}`, 'utf8');

describe('the sync error card padding (design round 2 review)', () => {
  it('gives both the Settings drive card and the Due/Drafts error card 16 px inside the frame', () => {
    const css = read('app/global.css');
    expect(css).toMatch(/\.usage-meter \+ \.sync-status \{\s*padding:\s*16px;\s*\}/);
    expect(css).toMatch(/\.status-row--foot \.sync-status \{\s*padding:\s*16px;\s*\}/);
  });
});
