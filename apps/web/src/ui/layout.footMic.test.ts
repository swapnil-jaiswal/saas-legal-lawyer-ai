// The round foot mic floats over the page and can cover the lower part of a focused box, so the app layout CSS keeps
// room at the foot of the scrolling main area. The layout CSS is not rendered by any unit test, so read its text and
// check the numbers against the mic itself: its height from the mic's CSS, its offset from the mic's component.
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
    const button = /\.dictation-mic__button\s*\{([^}]*)\}/.exec(micCss)?.[1] ?? '';
    expect(height).toBe(pxOf(/\bheight:\s*(\d+)px/, button, 'the mic button height'));
    // The mic stands this far above the foot: `calc(12px + env(safe-area-inset-bottom, 0px))` at the foot, and
    // `foot.px + 12` above a foot bar.
    expect(offset).toBe(pxOf(/calc\((\d+)px \+ env\(safe-area-inset-bottom,\s*0px\)\)/, micTsx, 'the mic offset'));
    expect(micTsx).toContain('foot.px + 12');
  });

  it('wins over the older main padding rule in the dictation CSS wherever the two are loaded', async () => {
    const layout = await readText('./layout.css');
    const dictation = await readText('../features/dictation/dictationBar.css');
    // The older rule pads 112 px on the same attribute; the layout rule names one more class, so it wins in any order.
    expect(dictation).toMatch(/body\[data-dictation-mic="on"\] \.app-layout__main\s*\{/);
    expect(layout).toMatch(/body\[data-dictation-mic="on"\] \.app-layout \.app-layout__main\s*\{/);
  });
});
