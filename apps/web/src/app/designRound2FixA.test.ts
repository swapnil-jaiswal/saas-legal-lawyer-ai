// Design round 2, fix round A: the screen-only scoping that keeps print exactly as it was, the tall-header rules,
// the capped basis select, the Hindi underline coverage for Due dates and paper citations, the fold head padding,
// the foot bar's ground and the Settings-only sync card padding. Style sheets are read as text; components are
// exercised in their own test files.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => fs.readFileSync(`${process.cwd()}/apps/web/src/${path}`, 'utf8');

/** The body of the rule whose exact selector line is `selector`. */
const ruleOf = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  return css.slice(start, css.indexOf('}', start));
};

/** The body of the @media block whose header contains `marker` (first match at or after `fromIndex`). */
const mediaBodyOf = (css: string, marker: string, fromIndex = 0): string => {
  const at = css.indexOf(marker, fromIndex);
  if (at < 0) throw new Error(`no media block ${marker}`);
  const open = css.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`media block ${marker} not closed`);
};

describe('screen-only styles keep print unchanged (item 1)', () => {
  it('sets --small-text to 14 px on screen only, leaving print at the 13 px fallback', () => {
    const css = read('app/global.css');
    const baseRoot = ruleOf(css, ':root');
    expect(baseRoot).not.toMatch(/--small-text/);
    const screen = mediaBodyOf(css, '@media screen');
    expect(screen).toMatch(/:root\s*\{[^}]*--small-text:\s*0\.875rem;/);
  });

  it('keeps the 640 px draft header rules inside @media screen', () => {
    const css = read('app/workspace/draftHeader.css');
    expect(css).not.toMatch(/@media \(min-width: 640px\)/);
    const screen = mediaBodyOf(css, '@media screen and (min-width: 640px)');
    expect(screen).toMatch(/\.draft-header\s*\{[^}]*padding-bottom:\s*0;/);
    expect(screen).toMatch(/\.stage-stepper\s*\{[^}]*margin-inline-start:\s*-12px;/);
  });

  it('keeps the basis margin and the 14 px note on screen only, and fixes the 16 px comment', () => {
    const css = read('features/sections/paperSheet.css');
    expect(ruleOf(css, '.paper-sheet__basis')).not.toMatch(/margin-top/);
    expect(ruleOf(css, '.paragraph-editor__note')).toMatch(/font-size:\s*0\.75rem;/);
    const screen = mediaBodyOf(css, '@media screen', css.indexOf('@media (max-width: 639.98px)'));
    expect(screen).toMatch(/\.paper-sheet__basis\s*\{[^}]*margin-top:\s*12px;/);
    expect(screen).toMatch(/\.paragraph-editor__note\s*\{[^}]*font-size:\s*0\.875rem;[^}]*line-height:\s*21px;/);
    expect(css).not.toMatch(/makes 16 px above its label/);
  });

  it('keeps the citation alignment out of the inline style and in paperSheet.css under @media screen', () => {
    const source = read('features/authorities/paperCitation.ts');
    expect(source).not.toMatch(/textAlign/);
    expect(source).not.toMatch(/textUnderlineOffset/);
    const css = read('features/sections/paperSheet.css');
    expect(ruleOf(css, '.paper-sheet__cite')).toMatch(/text-underline-offset:\s*2px;/);
    const screen = mediaBodyOf(css, '@media screen', css.indexOf('@media (max-width: 639.98px)'));
    expect(screen).toMatch(/\.paper-sheet__cite\s*\{[^}]*text-align:\s*start;/);
  });

  it('wraps the Hindi underline and line-height rules in @media screen', () => {
    const css = read('ui/theme.css');
    const printAt = css.indexOf('@media print');
    const screen = mediaBodyOf(css, '@media screen', css.indexOf('Hindi underlines'));
    expect(css.indexOf('Hindi underlines')).toBeGreaterThan(0);
    expect(css.indexOf('@media screen', css.indexOf('Hindi underlines'))).toBeLessThan(printAt);
    expect(screen).toMatch(/html:lang\(hi\) a,[\s\S]*?text-underline-offset:\s*0\.25em;/);
    expect(screen).toMatch(/html:lang\(hi\) \.muted,[\s\S]*?line-height:\s*1\.6;/);
    // Nothing Hindi-underline related sits outside screen media before the print block.
    const before = css.slice(0, css.indexOf('@media screen', css.indexOf('Hindi underlines')));
    expect(before).not.toMatch(/text-underline-offset:\s*0\.25em/);
  });
});

describe('layout fixes (items 2, 3, 4 and 6)', () => {
  it('caps the basis select at the available width', () => {
    const css = read('features/sections/paperSheet.css');
    const screen = mediaBodyOf(css, '@media screen', css.indexOf('@media (max-width: 639.98px)'));
    expect(screen).toMatch(/\.paper-sheet__basis select\s*\{[^}]*min-inline-size:\s*min\(12rem, 100%\);/);
    expect(screen).not.toMatch(/min-width:\s*12rem/);
  });

  it('lets the header, rail and scroll padding go static when the header is tall', () => {
    const theme = read('ui/theme.css');
    // The tall-header rule sits in the @media screen block after its comment (earlier screen blocks were added by the
    // print scoping in round 2 fix B).
    const screen = mediaBodyOf(theme, '@media screen', theme.indexOf('/* A header too tall to pin'));
    expect(screen).toMatch(/html\[data-draft-header-tall\] \.draft-header\s*\{[^}]*position:\s*static;/);
    const entry = read('features/entry/entry.css');
    expect(entry).toMatch(/html\[data-draft-header-tall\] \.entry-steps__rail\s*\{[^}]*position:\s*static;[^}]*max-height:\s*none;/);
    const layout = read('ui/layout.css');
    expect(layout).toMatch(/html\[data-draft-header-tall\]\s*\{[^}]*scroll-padding-top:\s*0;/);
  });

  it('gives the Due date actions and paper citation buttons the Hindi underline offset', () => {
    const css = read('ui/theme.css');
    const screen = mediaBodyOf(css, '@media screen', css.indexOf('Hindi underlines'));
    for (const selector of ['.due-row__date-link', '.paper-sheet__cite', '.paper-sheet__link']) {
      expect(screen).toContain(selector);
    }
  });

  it('gives the header More button the shared phone target', () => {
    const css = read('app/workspace/draftHeader.css');
    const more = ruleOf(css, '.draft-header .draft-header__more > button');
    expect(more).toMatch(/min-height:\s*var\(--tap-target, 44px\);/);
    expect(more).toMatch(/min-width:\s*var\(--tap-target, 44px\);/);
  });
});

describe('shared panels and Brief folds (item 5)', () => {
  it('sets the Brief fold head inline padding to 12px 16px like Fold', () => {
    const source = read('features/entry/EntrySteps.tsx');
    expect(source).not.toContain("padding: '10px 16px'");
    expect(source).toContain("padding: '12px 16px'");
  });

  it('puts the foot bar paper ground only on the laptop pane', () => {
    const css = read('features/entry/entry.css');
    expect(ruleOf(css, '.entry-steps__foot')).toMatch(/background:\s*var\(--card\);/);
    expect(ruleOf(css, ".entry-steps[data-wide='true'] .entry-steps__foot"))
      .toMatch(/background:\s*var\(--paper\);/);
  });

  it('keeps the step footer stuck to the foot of the window on every screen', () => {
    const css = read('features/entry/entry.css');
    expect(ruleOf(css, '.entry-steps__foot')).toMatch(/position:\s*sticky;/);
    expect(ruleOf(css, ".entry-steps[data-wide='true'] .entry-steps__foot"))
      .not.toMatch(/position:\s*static/);
  });

  it('scopes the 16 px sync card padding to Settings and drops the inline padding', () => {
    const css = read('app/global.css');
    expect(css).toMatch(/\.usage-meter \+ \.sync-status \{\s*padding:\s*16px;\s*\}/);
    const source = read('ui/SyncStatus.tsx');
    expect(source).not.toContain('style={{ padding: 16 }}');
  });
});
