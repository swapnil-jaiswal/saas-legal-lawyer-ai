// Final polish of the shell and the draft header lives in CSS files no unit test renders, so read their text: the
// compact rail inside a draft, the address left out of the phone header, the 16 px / 48 px stage strip with its brass
// rule, the one-row phone strip, and the quiet "‹ Drafts" link and saved words of the draft header.
import { describe, expect, it } from 'vitest';

interface NodeFs { readFileSync(path: URL, encoding: string): string }

const readCss = async (file: string): Promise<string> => {
  const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as NodeFs;
  return fs.readFileSync(new URL(file, import.meta.url), 'utf8');
};

describe('final polish of the shell (CSS)', () => {
  it('draws the compact rail 64 px wide with 13 px words and 44 px targets or more', async () => {
    const css = await readCss('./layout.css');
    const block = css.slice(css.indexOf('.app-layout.app-layout--rail-compact'));
    expect(block).toMatch(/--rail:\s*64px/);
    expect(block).toMatch(/font-size: var\(--small-text, 13px\);/);
    const height = /min-height:\s*(\d+)px/.exec(block);
    expect(Number(height?.[1])).toBeGreaterThanOrEqual(44);
  });

  it('leaves the address out of the phone header (it is read in Settings, under Account)', async () => {
    const css = await readCss('./layout.css');
    expect(css).toMatch(/@media \(max-width: 639\.98px\) \{\s*\.app-layout__email \{\s*display: none;/);
  });

  it('draws no "Arzi / Sign out" bar inside a draft on a phone, on a laptop it stays', async () => {
    const css = await readCss('./layout.css');
    const phone = css.slice(css.indexOf('@media (max-width: 639.98px) {\n  .app-layout__email'));
    expect(phone).toMatch(/\.app-layout\.app-layout--draft-front > \.app-layout__header \{\s*display: none;/);
    // Outside a phone media query the class hides nothing: the laptop keeps its bar.
    const before = css.slice(0, css.indexOf('@media (max-width: 639.98px) {\n  .app-layout__email'));
    expect(before).not.toMatch(/app-layout--draft-front/);
  });

  // Phone round, item 8 (changed on purpose): on a phone the four stages are four equal columns that always fit,
  // instead of one row that scrolls sideways and cut "Download" at 360 px.
  it('marks the current stage with a 3 px brass rule and no pill, 16 px words, four equal columns on a phone', async () => {
    const css = await readCss('../app/workspace/stageStepper.css');
    expect(css).toMatch(/\[aria-selected='true'\]::after \{[^}]*height: 3px;[^}]*background: var\(--brass\);/);
    expect(css).not.toMatch(/var\(--tint\)/);
    expect(css).toMatch(/font-size: 1rem/);
    expect(css).toMatch(/min-height: 48px/);
    const phone = css.slice(css.indexOf('@media (max-width: 639.98px)'));
    expect(phone).toMatch(/^@media \(max-width: 639\.98px\) \{\s*\.stage-stepper \{\s*display: grid;\s*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
    expect(phone).not.toMatch(/overflow-x: auto/);
    expect(phone).not.toMatch(/white-space: nowrap/);
    // No word under 14 px, and the tab keeps its 48 px target from the rule above.
    expect(phone).toMatch(/\.stage-stepper__tab \{[^}]*font-size: 0.875rem;/);
    // A name wider than its column (200% text, Hindi) breaks inside the column instead of widening the page.
    expect(phone).toMatch(/\.stage-stepper__tab \{[^}]*overflow-wrap: anywhere;/);
    expect(css).toMatch(/content: attr\(data-short\)/);
    expect(css).toMatch(/:focus-visible \{\s*outline: 3px solid var\(--accent\)/);
  });

  // Phone round, item 8 (changed on purpose): the phone header's first row is a 48 px Back, an 18 px serif title that
  // wraps and More. Title width fix (changed on purpose): the save status moved from that row to its own line under
  // the title, so the title column gets the width, and the title wraps between words (break-word, not anywhere).
  it('draws "‹ Drafts" at 13 px with a 44 px target, quiet saved words, and a one-row phone header with an 18 px serif title', async () => {
    const css = await readCss('../app/workspace/draftHeader.css');
    const back = css.slice(css.indexOf('.draft-header .draft-header__back {'));
    expect(back).toMatch(/font-size: var\(--small-text, 13px\);/);
    expect(back).toMatch(/min-height: 44px/);
    expect(css).toMatch(/\.draft-header__back:focus-visible \{\s*outline: 3px solid var\(--accent\)/);
    expect(css).toMatch(/\.draft-header__saved \.badge--ok[^{]*\{[^}]*background: transparent;[^}]*\}/);
    const phone = css.slice(css.indexOf('@media (max-width: 639.98px)'));
    expect(phone).toMatch(/h1\.draft-header__title \{[^}]*min-width: 0;[^}]*font-family: var\(--font-serif\);[^}]*font-size: 1.125rem;[^}]*white-space: normal;[^}]*overflow: visible;[^}]*overflow-wrap: break-word !important;[^}]*word-break: normal !important;/);
    expect(phone).toMatch(/\.draft-header \{[^}]*display: grid;[^}]*grid-template-columns: 48px minmax\(0, 1fr\) auto;/);
    expect(phone).toMatch(/\.draft-header__back \{[^}]*grid-row: 1;[^}]*min-height: 48px;[^}]*min-width: 48px;/);
    // The tools give their parts to the grid: More ends the first row with the shared phone target (48 px under
    // --tap-target, 44 px on a laptop), the save status is the
    // second row under the title (column 2 to the end), so the save words never narrow the title.
    expect(phone).toMatch(/\.draft-header \.draft-header__tools \{\s*display: contents !important;/);
    expect(phone).toMatch(/\.draft-header__more \{[^}]*grid-column: 3;[^}]*grid-row: 1;/);
    expect(phone).toMatch(/\.draft-header__more > button \{[^}]*min-height: var\(--tap-target, 44px\);[^}]*min-width: var\(--tap-target, 44px\);/);
    expect(phone).toMatch(/\.draft-header \.draft-header__saved \{[^}]*grid-column: 2 \/ -1;[^}]*grid-row: 2;[^}]*min-width: 0;/);
    // The title is never cut: no clip box, no line clamp.
    expect(phone).not.toMatch(/line-clamp/);
    expect(phone).not.toMatch(/h1\.draft-header__title \{[^}]*overflow: hidden;/);
    // The save status and More may stack at large text: the row never forces the page wider.
    expect(phone).not.toMatch(/flex-wrap: nowrap/);
    // The four stages run to both edges of the header band, so "Authorities" fits whole at 360 px.
    expect(phone).toMatch(/> \.stage-stepper \{[^}]*max-width: none;[^}]*margin-inline: -0\.75rem;/);
    expect(phone).not.toMatch(/text-overflow: ellipsis/);
    expect(phone).toMatch(/\.draft-header__back-word \{\s*display: none;/);
  });
});
