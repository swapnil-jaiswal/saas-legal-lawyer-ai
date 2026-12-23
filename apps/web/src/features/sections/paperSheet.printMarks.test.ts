// The printed paper carries the paper only: a section waiting to be drafted, its Draft, Approve, Change section and
// Review buttons, and the basis picker under a paragraph stay on the screen.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = fs.readFileSync(`${process.cwd()}/apps/web/src/features/sections/paperSheet.css`, 'utf8');

const blockBody = (text: string, at: number): string => {
  const open = text.indexOf('{', at);
  if (open < 0) throw new Error(`no block at ${at}`);
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  throw new Error('block not closed');
};

const printBody = (): string => {
  const at = css.indexOf('@media print {');
  if (at < 0) throw new Error('no print block');
  return blockBody(css, at);
};

describe('the print view leaves out the drafting controls', () => {
  it('hides the not-drafted row, the section end buttons, the top review row and the basis picker in print', () => {
    const print = printBody();
    // The rule that hides the screen-only hooks in print names each drafting-only hook.
    const hideRule = print.match(/[^}]*\{\s*display:\s*none;\s*\}/)?.[0] ?? '';
    expect(hideRule).toContain('.paper-sheet__top');
    expect(hideRule).toContain('.paper-sheet__empty-row');
    expect(hideRule).toContain('.paper-sheet__section-end');
    expect(hideRule).toContain('.paper-sheet__basis');
  });
});
