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
    expect(block).toMatch(/font-size:\s*13px/);
    const height = /min-height:\s*(\d+)px/.exec(block);
    expect(Number(height?.[1])).toBeGreaterThanOrEqual(44);
  });

  it('leaves the address out of the phone header (it is read in Settings, under Account)', async () => {
    const css = await readCss('./layout.css');
    expect(css).toMatch(/@media \(max-width: 639\.98px\) \{\s*\.app-layout__email \{\s*display: none;/);
  });

  it('marks the current stage with a 3 px brass rule and no pill, 16 px words, one row on a phone', async () => {
    const css = await readCss('../app/workspace/stageStepper.css');
    expect(css).toMatch(/\[aria-selected='true'\]::after \{[^}]*height: 3px;[^}]*background: var\(--brass\);/);
    expect(css).not.toMatch(/var\(--tint\)/);
    expect(css).toMatch(/font-size: 16px/);
    expect(css).toMatch(/min-height: 48px/);
    expect(css).toMatch(/@media \(max-width: 639\.98px\) \{\s*\.stage-stepper \{\s*flex-wrap: nowrap;\s*overflow-x: auto;/);
    expect(css).toMatch(/content: attr\(data-short\)/);
    expect(css).toMatch(/:focus-visible \{\s*outline: 3px solid var\(--accent\)/);
  });

  it('draws "‹ Drafts" at 13 px with a 44 px target, quiet saved words, and a wrapping 20 px phone title', async () => {
    const css = await readCss('../app/workspace/draftHeader.css');
    const back = css.slice(css.indexOf('.draft-header .draft-header__back {'));
    expect(back).toMatch(/font-size: 13px/);
    expect(back).toMatch(/min-height: 44px/);
    expect(css).toMatch(/\.draft-header__back:focus-visible \{\s*outline: 3px solid var\(--accent\)/);
    expect(css).toMatch(/\.draft-header__saved \.badge--ok[^{]*\{[^}]*background: transparent;[^}]*\}/);
    const phone = css.slice(css.indexOf('@media (max-width: 639.98px)'));
    expect(phone).toMatch(/h1\.draft-header__title \{[^}]*font-size: 20px;[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/);
    expect(phone).not.toMatch(/text-overflow: ellipsis/);
    expect(phone).toMatch(/\.draft-header__back-word \{\s*display: none;/);
  });
});
