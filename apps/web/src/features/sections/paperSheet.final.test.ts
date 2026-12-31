// Final design check, items 4 and 11 (reading view). The rules a laptop layout and the card notes rest on, read
// from the style sheet and the card: the laptop grid is "220px minmax(0, 1fr)" starting at the page's left edge with
// the sheet at most 828 px wide, so 220 + 24 + 828 = 1072 px fills the column of the header (1120 less 24 px a side);
// the outline stands on the white card ground; "Review <section>" and "Draft the next section" sit in one row with an
// 8 px gap; the phone row above the paper is 48 px; the section card notes read 14 px on a laptop too.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { designPWords } from '@arzi/core/i18n-areas/design_p';

const read = (path: string): string => fs.readFileSync(`${process.cwd()}/apps/web/src/${path}`, 'utf8');

/** The declarations of one rule of a style sheet, by a selector it lists (the first rule that names it exactly). */
const ruleOf = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  return css.slice(start, css.indexOf('}', start));
};

describe('the reading view on a laptop (item 11)', () => {
  const css = read('features/sections/paperSheet.css');

  it('keeps the 220 px outline rail beside the sheet and starts both at the page left edge', () => {
    const layout = ruleOf(css, ".paper-sheet-layout[data-wide='true']");
    expect(layout).toMatch(/grid-template-columns: 220px minmax\(0, 1fr\);/);
    expect(layout).toMatch(/justify-content: start;/);
    expect(layout).not.toMatch(/justify-content: center;/);
  });

  it('widens the laptop sheet to 828 px so both edges meet the header, and keeps the phone/narrow sheet at 760', () => {
    expect(ruleOf(css, '.paper-sheet')).toMatch(/max-width: 760px;/);
    expect(ruleOf(css, ".paper-sheet-layout[data-wide='true'] .paper-sheet")).toMatch(/max-width: 828px;/);
    // 220 + 24 + 828 = the header's column, read from the layout's own rule (1120 less 24 px a side).
    const main = /\.app-layout__main\s*\{[^}]*max-width:\s*(\d+)px/.exec(read('ui/layout.css'));
    expect(main, '.app-layout__main declares its max-width').not.toBeNull();
    expect(Number(main?.[1])).toBeGreaterThan(0);
    expect(220 + 24 + 828).toBe(Number(main?.[1]) - 2 * 24);
  });

  it('gives the laptop outline the white card ground', () => {
    const outline = ruleOf(css, ".paper-sheet-layout[data-wide='true'] .paper-sheet__outline");
    expect(outline).toMatch(/background: var\(--card\);/);
    expect(outline).toMatch(/border: 1px solid var\(--line\);/);
    // No new shadow on the outline.
    expect(outline).not.toMatch(/box-shadow/);
  });

  it('puts Review and Draft the next section in one row with an 8 px gap, neither with a margin of its own', () => {
    const row = ruleOf(css, '.paper-sheet__top');
    expect(row).toMatch(/display: flex;/);
    expect(row).toMatch(/gap: 8px;/);
    expect(ruleOf(css, '.paper-sheet__review')).toMatch(/margin: 0;/);
    expect(ruleOf(css, '.paper-sheet__next')).toMatch(/margin: 0;/);
  });
});

describe('the reading view on a phone (item 4)', () => {
  const css = read('features/sections/paperSheet.css');

  it('makes the one row above the paper 48 px, with the switch and the Outline button in it', () => {
    const bar = ruleOf(css, '.paper-sheet__bar');
    expect(bar).toMatch(/min-height: 48px;/);
    expect(bar).toMatch(/display: flex;/);
    expect(bar).toMatch(/gap: 8px;/);
    expect(ruleOf(css, '.paper-sheet__outline-open')).toMatch(/min-height: 48px;/);
  });

  it('draws the view switch as one piece, each half a 48 px target', () => {
    const sw = ruleOf(css, ".draft-view-switch[data-compact='true']");
    expect(sw).toMatch(/gap: 0;/);
    expect(sw).toMatch(/width: fit-content;/);
    expect(ruleOf(css, ".draft-view-switch[data-compact='true'] button")).toMatch(/min-height: 48px;/);
    // Still marked by the pressed state, never colour alone.
    expect(css).toContain(".draft-view-switch button[aria-pressed='true']");
    expect(css).toContain(".draft-view-switch[data-compact='true'] button[aria-pressed='true']");
  });

  it('keeps the note at the foot of the outline sheet readable at 14 px on a phone', () => {
    expect(ruleOf(css, '.paper-sheet__note')).toMatch(/font-size: var\(--small-text, 13px\);/);
    const start = css.indexOf('@media (max-width: 639.98px)');
    const phone = css.slice(start, css.indexOf('@media print', start));
    expect(phone).toContain('.paper-sheet__note');
    expect(css).not.toMatch(/font-size:\s*13px/);
  });

  it('keeps the short switch words in their own i18n area, English and Hindi', () => {
    const area = designPWords as Record<string, { en: string; hi: string }>;
    expect(area['design_p.reading']).toEqual({ en: 'Reading', hi: 'पढ़ना' });
    expect(area['design_p.edit']).toEqual({ en: 'Edit', hi: 'संपादन' });
    // The switch's group name (review 28): its own words, not the first button's name again.
    expect(area['design_p.draft_view']).toEqual({ en: 'Draft view', hi: 'ड्राफ़्ट का रूप' });
    // Never the reading button's own words.
    expect(area['design_p.draft_view']?.hi).not.toBe('पढ़ने का रूप');
  });
});

describe('the section card notes (item 11)', () => {
  it('read 14 px on a laptop too', () => {
    const source = read('features/sections/SectionCard.tsx');
    expect(source).toContain("const emptyStyle: CSSProperties = { margin: 0, fontSize: '0.875rem' };");
    expect(source).toContain("const staleStyle: CSSProperties = { margin: 0, fontSize: '0.875rem', minWidth: 0 };");
  });
});
