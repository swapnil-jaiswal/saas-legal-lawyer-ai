// Design round 2, print scoping follow-up: the sync card keeps its 16 px inside frame on Settings and on the full
// error card in the Due/Drafts foot row; the 48 px phone target, the round-2 Due row and citation offsets and the
// side sheet shadow sit inside @media screen; the print rules for the annexure panels are scoped to their own
// class hooks. The style sheets are read as text; the rendered print checks live in
// e2e/designRound2Print.spec.ts.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => fs.readFileSync(`${process.cwd()}/apps/web/src/${path}`, 'utf8');

/** The body of the block whose opening brace is at or after `at`. */
const blockBody = (css: string, at: number): string => {
  const open = css.indexOf('{', at);
  if (open < 0) throw new Error(`no block at ${at}`);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`block at ${at} not closed`);
};

/** The body of the @media block whose header is exactly `header` (first match at or after `fromIndex`). */
const mediaBodyOf = (css: string, header: string, fromIndex = 0): string => {
  const at = css.indexOf(header, fromIndex);
  if (at < 0) throw new Error(`no media block ${header}`);
  return blockBody(css, at);
};

/** The @media screen block that holds `needle`: the last @media screen header before it. */
const screenBodyAround = (css: string, needle: string): { at: number; body: string } => {
  const at = css.lastIndexOf('@media screen {', css.indexOf(needle));
  if (at < 0) throw new Error(`no @media screen block around ${needle}`);
  return { at, body: blockBody(css, at) };
};

describe('the sync error card padding (design round 2 review)', () => {
  it('gives both the Settings drive card and the Due/Drafts error card 16 px inside the frame on screen only', () => {
    const css = read('app/global.css');
    const { body } = screenBodyAround(css, '.status-row--foot .sync-status');
    expect(body).toMatch(/\.usage-meter \+ \.sync-status \{\s*padding:\s*16px;\s*\}/);
    expect(body).toMatch(/\.status-row--foot \.sync-status \{\s*padding:\s*16px;\s*\}/);
    // Print keeps the card's old padding: each 16 px padding rule exists once, inside that @media screen block.
    expect(css.match(/\.usage-meter \+ \.sync-status \{\s*padding:\s*16px;\s*\}/g) ?? []).toHaveLength(1);
    expect(css.match(/\.status-row--foot \.sync-status \{\s*padding:\s*16px;\s*\}/g) ?? []).toHaveLength(1);
  });
});

describe('round 2 rules that changed print are screen only', () => {
  it('keeps round 2\'s 48 px phone target out of print (--tap-target under @media screen) and 1.16.0\'s --tap-min unscoped', () => {
    const css = read('app/global.css');
    const screenPhone = mediaBodyOf(css, '@media screen and (max-width: 639.98px) {');
    expect(screenPhone).toMatch(/:root\s*\{[^}]*--tap-target:\s*48px;/);
    expect(screenPhone).not.toMatch(/--tap-min:/);
    // 1.16.0's controls (NewDraftForm, SelfCheckForm, ManualConfirmForm, DocQuestionsPanel, PdfJoinPanel) read
    // --tap-min, which the unscoped phone block sets for print too, as e9f3b883 did.
    const unscopedPhone = mediaBodyOf(css, '@media (max-width: 639.98px) {');
    expect(unscopedPhone).toMatch(/:root\s*\{[^}]*--tap-min:\s*48px;/);
    // No base rule sets either token.
    const base = css.slice(0, css.indexOf('@media screen {'));
    expect(base).not.toMatch(/--tap-min:/);
    expect(base).not.toMatch(/--tap-target:/);
    // No print-only override is needed in the draft header any more: the print block hides only the back link.
    const header = read('app/workspace/draftHeader.css');
    const print = mediaBodyOf(header, '@media print {');
    expect(print).not.toMatch(/draft-header__more/);
  });

  it('keeps the Due row meta margin on its unscoped base rule and zeroes the date link only on screen', () => {
    const css = read('features/drafts/dueList.css');
    const screen = mediaBodyOf(css, '@media screen {');
    const base = css.slice(0, css.indexOf('@media screen {'));
    // The meta line's 4 px top margin is unscoped, as on main, so print keeps 1.16.0's row height.
    expect(base).toMatch(/\.due-row__meta\s*\{\s*margin-top:\s*4px;\s*\}/);
    // The screen block only adds the shared flex line; it does not move the margin off the base rule.
    expect(screen).toMatch(/\.due-row__meta\s*\{[^}]*display:\s*flex;/);
    expect(screen).not.toMatch(/\.due-row__meta\s*\{[^}]*margin-top:/);
    // The date link keeps its 2 px base offset in print; on screen the meta line's gap owns the spacing.
    expect(base).toMatch(/\.due-row__date-link\s*\{\s*margin-top:\s*2px;\s*\}/);
    expect(screen).toMatch(/\.due-row__date-link\s*\{\s*margin-top:\s*0;\s*\}/);
  });

  it('keeps the citation underline offset inside @media screen (print keeps the 1.16.0 inline value, 2 px)', () => {
    const css = read('features/sections/paperSheet.css');
    const phoneAt = css.indexOf('@media (max-width: 639.98px) {');
    const screen = mediaBodyOf(css, '@media screen {', phoneAt);
    expect(screen).toMatch(/\.paper-sheet__cite\s*\{[^}]*text-underline-offset:\s*2px;/);
    expect(screen).toMatch(/\.paper-sheet__cite\s*\{[^}]*text-align:\s*start;/);
    // No base rule sets the offset: the first @media screen (the editor citation key) comes after the old base rule.
    expect(css.slice(0, css.indexOf('@media screen {'))).not.toMatch(/\.paper-sheet__cite\s*\{/);
    // Print keeps 2 px, which 1.16.0 set inline on the citation button (paperCitation.ts), so print is unchanged.
    const print = mediaBodyOf(css, '@media print {');
    expect(print).toMatch(/\.paper-sheet__cite\s*\{[^}]*text-underline-offset:\s*2px;/);
  });

  it('keeps the side sheet shadow inside @media screen', () => {
    const css = read('ui/sideSheet.css');
    const screen = mediaBodyOf(css, '@media screen and (min-width: 1024px) {');
    expect(screen).toMatch(/\.side-sheet\s*\{[^}]*box-shadow:/);
    expect(css).not.toMatch(/@media \(min-width: 1024px\)/);
  });
});

describe('the annexure print rules are scoped to their own class hooks', () => {
  it('has no document-wide header/button or aria-suffix selector in the checkDownload print block', () => {
    const css = read('features/export/checkDownload.css');
    const print = mediaBodyOf(css, '@media print {');
    expect(print).not.toMatch(/section\.card > h2\.section-title \+ button\.btn-quiet/);
    expect(print).not.toMatch(/section\[aria-labelledby\$='-(?:check|defects)'\]/);
    expect(print).toMatch(/\.annexure-warnings > h2\.section-title \+ button\.btn-quiet/);
    expect(print).toMatch(/\.annexure-check__check > \.section-title/);
    expect(print).toMatch(/\.annexure-check__defects > \.section-title/);
    expect(print).toMatch(/\.annexure-check__defects \{\s*margin-top:\s*20px !important;/);
    // The notes card keeps its 20 px print gap through a child combinator on the export pane, so the phone fold's
    // inner notes card is not reached.
    expect(print).toMatch(/\.export-pane > section\.card\.notes-before-download \{\s*margin-bottom:\s*20px !important;\s*\}/);
  });

  it('keeps the notes card at 16 px on screen and 20 px in print, and the phone fold inner card at 0', () => {
    expect(read('features/export/NotesBeforeDownloadPanel.tsx'))
      .toContain('const sectionStyle: CSSProperties = { ...pageStyle, marginBottom: 16 }');
    const css = read('features/export/checkDownload.css');
    expect(css).toMatch(/\.check-notes-fold \.fold__body \.notes-before-download \{\s*padding:\s*0 !important;\s*margin:\s*0 !important;/);
    // The print rule only matches a section that is a direct child of the export pane, and there is exactly one.
    const notesPrint = css.match(/[^{}]*notes-before-download[^{]*\{[^}]*margin-bottom:\s*20px !important;[^}]*\}/g) ?? [];
    expect(notesPrint).toHaveLength(1);
    expect(notesPrint[0]).toContain('.export-pane > section.card.notes-before-download');
  });

  it('keeps the 20 px print gap for a check card that stands directly under the export pane (the 1.58 layout note)', () => {
    const css = read('features/export/checkDownload.css');
    const print = mediaBodyOf(css, '@media print {');
    expect(print).toMatch(/\.export-pane > section\.card:not\(\.fold\) \{\s*margin-bottom:\s*20px !important;\s*\}/);
  });

  it('puts the class hooks on the two panels', () => {
    expect(read('features/export/AnnexureWarningsPanel.tsx')).toContain('className="card annexure-warnings"');
    const check = read('features/export/AnnexureCheckPanel.tsx');
    expect(check).toContain('className="card annexure-check"');
    expect(check).toContain('className="annexure-check__check"');
    expect(check).toContain('className="annexure-check__defects"');
  });
});
