// The round foot mic (DM-1: the centre cell of a phone's foot bar, raised 12 px above the bar) can cover the lower
// part of a focused box, so the app layout CSS keeps room at the foot of the scrolling main area for the bar, its
// raise and 16 px over. The layout CSS is not rendered by any unit test, so read its text and check the numbers
// against the mic itself: its height from the mic's CSS, its raise from the mic's CSS and the layout rule.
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

describe('the foot mic: room at the foot of the main area (CSS)', () => {
  it('pads the main area by the mic height plus its offset plus 16 px while the foot mic is shown', async () => {
    const css = await readText('./layout.css');
    const match = RULE.exec(css);
    expect(match, 'layout.css has no foot-mic padding rule for .app-layout__main').not.toBeNull();
    const block = match![1]!;
    const height = pxOf(/--foot-mic-height:\s*(\d+)px/, block, '--foot-mic-height');
    const offset = pxOf(/--foot-mic-offset:\s*(\d+)px/, block, '--foot-mic-offset');
    const calc = /padding-bottom:\s*calc\(([\s\S]*)\);/.exec(block);
    expect(calc, 'padding-bottom is not a calc()').not.toBeNull();
    const expression = calc![1]!.replace(/var\(--foot-mic-height\)/g, `${height}px`).replace(/var\(--foot-mic-offset\)/g, `${offset}px`);
    const terms = expression.split('+').map((part) => part.trim()).filter((part) => /^[\d.]+px$/.test(part));
    const total = terms.reduce((sum, term) => sum + Number(term.replace('px', '')), 0);
    expect(total).toBe(height + offset + 16);
    // The home line under a phone's navigation is kept too.
    expect(block).toMatch(/env\(safe-area-inset-bottom,\s*0px\)/);
  });

  it('takes the mic height and its offset from the mic itself', async () => {
    const layout = await readText('./layout.css');
    const micCss = await readText('../features/dictation/dictationBar.css');
    const micTsx = await readText('../features/dictation/DictationMicButton.tsx');
    const block = RULE.exec(layout)![1]!;
    const height = pxOf(/--foot-mic-height:\s*(\d+)px/, block, '--foot-mic-height');
    const offset = pxOf(/--foot-mic-offset:\s*(\d+)px/, block, '--foot-mic-offset');
    const button = /\.dictation-mic--cell \.dictation-mic__button\s*\{([^}]*)\}/.exec(micCss)?.[1] ?? '';
    expect(height).toBe(pxOf(/\bheight:\s*(\d+)px/, button, 'the mic cell button height'));
    // The circle is raised 12 px above the bar's top edge: the container's bottom stands 13 px (12 + the bar's 1 px
    // top border) above the safe-area line, and the floating mic still stands `foot.px + 12` above a foot bar.
    expect(offset).toBe(pxOf(/env\(safe-area-inset-bottom,\s*0px\)\s*\+\s*(\d+)px/, micCss, 'the cell raise') - 1);
    expect(micTsx).toContain('foot.px + 12');
  });

  it('leaves the older 112 px main padding rule out of the dictation CSS (DM-1)', async () => {
    const layout = await readText('./layout.css');
    const dictation = await readText('../features/dictation/dictationBar.css');
    expect(dictation).not.toMatch(/padding-bottom:\s*112px/);
    expect(layout).toMatch(/body\[data-dictation-mic="on"\] \.app-layout \.app-layout__main\s*\{/);
  });
});
