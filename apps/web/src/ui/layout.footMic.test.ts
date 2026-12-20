// The round foot mic (DM-1: the centre cell of a phone's foot bar, raised 12 px above the bar; DM-2: the floating
// mic stays 72 px tall elsewhere) can cover the lower part of a focused box, so the app layout CSS keeps room at the
// foot of the scrolling main area for the mic, its offset and 16 px over. The layout CSS is not rendered by any unit
// test, so read its text and check the numbers against the mic itself: its height from the mic's CSS, its raise
// from the mic's CSS and the layout rule.
import { describe, expect, it } from 'vitest';

interface NodeFs { readFileSync(path: URL, encoding: string): string }

const readText = async (file: string): Promise<string> => {
  const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as NodeFs;
  return fs.readFileSync(new URL(file, import.meta.url), 'utf8');
};

const pxOf = (pattern: RegExp, text: string, what: string): number => {
  const match = pattern.exec(text);
  if (match === null || match[1] === undefined) throw new Error(`no ${what} found`);
  return Number(match[1]);
};

const RULE = /body\[data-dictation-mic="on"\] \.app-layout \.app-layout__main\s*\{([^}]*)\}/;
const CELL_MEDIA = /@media \(max-width: 639\.98px\) \{\s*body\[data-dictate-cell="on"\] \.app-layout \.app-layout__main\s*\{([^}]*)\}\s*\}/;

describe('the foot mic: room at the foot of the main area (CSS)', () => {
  it('pads the main area by the base 72 px floating mic, its offset and 16 px while the foot mic is shown', async () => {
    const css = await readText('./layout.css');
    const match = RULE.exec(css);
    expect(match, 'layout.css has no foot-mic padding rule for .app-layout__main').not.toBeNull();
    const block = match![1]!;
    const height = pxOf(/--foot-mic-height:\s*(\d+)px/, block, '--foot-mic-height');
    const offset = pxOf(/--foot-mic-offset:\s*(\d+)px/, block, '--foot-mic-offset');
    expect(height, 'the floating mic (tablet, wide screens, small phones) is 72 px').toBe(72);
    const calc = /padding-bottom:\s*calc\(([\s\S]*)\);/.exec(block);
    expect(calc, 'padding-bottom is not a calc()').not.toBeNull();
    const expression = calc![1]!.replace(/var\(--foot-mic-height\)/g, `${height}px`).replace(/var\(--foot-mic-offset\)/g, `${offset}px`);
    const terms = expression.split('+').map((part) => part.trim()).filter((part) => /^[\d.]+px$/.test(part));
    const total = terms.reduce((sum, term) => sum + Number(term.replace('px', '')), 0);
    expect(total).toBe(height + offset + 16);
    // The home line under a phone's navigation is kept too.
    expect(block).toMatch(/env\(safe-area-inset-bottom,\s*0px\)/);
  });

  it('uses the 56 px cell height only inside the phone width rule, while the mic is in the cell', async () => {
    const css = await readText('./layout.css');
    const cell = CELL_MEDIA.exec(css);
    expect(cell, 'layout.css has no phone-cell foot-mic rule').not.toBeNull();
    expect(pxOf(/--foot-mic-height:\s*(\d+)px/, cell![1]!, 'the phone cell --foot-mic-height')).toBe(56);
    // The base rule before the phone rule keeps 72; the phone rule's selector requires the cell mark.
    const before = css.slice(0, css.indexOf('@media (max-width: 639.98px) {\n  body[data-dictate-cell="on"]'));
    expect(pxOf(/--foot-mic-height:\s*(\d+)px/, RULE.exec(before)![1]!, 'the base --foot-mic-height')).toBe(72);
  });

  it('takes the raised cell from the measured bar height (foot.px - 44) and the 12 px raise', async () => {
    const micCss = await readText('../features/dictation/dictationBar.css');
    const micTsx = await readText('../features/dictation/DictationMicButton.tsx');
    const button = /\.dictation-mic--cell \.dictation-mic__button\s*\{([^}]*)\}/.exec(micCss)?.[1] ?? '';
    const height = pxOf(/\bheight:\s*(\d+)px/, button, 'the mic cell button height');
    expect(height).toBe(56);
    // DM-2: bottom is `${foot.px - 44}px` in cell mode: circle top = bar top + (foot.px) - (foot.px - 44) - 56 = 12 px
    // above the measured bar top, whatever the bar height (large text or a wrapped word).
    expect(micTsx).toContain('bottom: `${foot.px - 44}px`');
    expect(micTsx).toContain('foot.px + 12');
    expect(height - 12).toBe(44);
  });

  it('leaves the older 112 px main padding rule out of the dictation CSS (DM-1)', async () => {
    const layout = await readText('./layout.css');
    const dictation = await readText('../features/dictation/dictationBar.css');
    expect(dictation).not.toMatch(/padding-bottom:\s*112px/);
    expect(layout).toMatch(/body\[data-dictation-mic="on"\] \.app-layout \.app-layout__main\s*\{/);
  });
});
