// Final design check, items 8 and 12: the sign-in card and the Settings spacing live in global.css, which no unit
// test renders, so read its text. The brand mark carries the app bar's brass rule; the note keeps clear space above
// and below it; the card's foot has no stray margin, so its top and foot padding are the same 2rem; Settings puts
// 16 px between the account, the usage meter and the Drive card.
import { describe, expect, it } from 'vitest';

interface NodeFs { readFileSync(path: URL, encoding: string): string }

const readCss = async (file: string): Promise<string> => {
  const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as NodeFs;
  return fs.readFileSync(new URL(file, import.meta.url), 'utf8');
};

const ruleBody = (css: string, selector: string): string => {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`missing selector ${selector}`);
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
};

describe('final design check styles in global.css', () => {
  it('draws the Arzi mark above the sign-in heading with the app bar brass rule, and keeps equal card padding', async () => {
    const css = await readCss('./global.css');
    const card = ruleBody(css, '.sign-in {');
    expect(card).toMatch(/padding:\s*2rem 1\.5rem;/);
    const brand = ruleBody(css, '.sign-in__brand {');
    expect(brand).toMatch(/font-family:\s*var\(--font-serif\)/);
    expect(brand).toMatch(/color:\s*var\(--accent\)/);
    const rule = ruleBody(css, '.sign-in__brand::after {');
    expect(rule).toMatch(/height:\s*2px;/);
    expect(rule).toMatch(/width:\s*1\.5rem;/);
    expect(rule).toMatch(/background:\s*var\(--brass\);/);
  });

  it('gives the sign-in note 12 px of margin and no trailing margin under the links', async () => {
    const css = await readCss('./global.css');
    expect(ruleBody(css, '.sign-in__note {')).toMatch(/margin:\s*12px 0;/);
    expect(ruleBody(css, '.sign-in__pages {')).toMatch(/margin-bottom:\s*0;/);
  });

  it('puts 16 px between the Settings account, the usage meter and the Drive card', async () => {
    const css = await readCss('./global.css');
    expect(css).toMatch(/\.settings-account \+ \.usage-meter,\s*\.usage-meter \+ \.sync-status \{\s*margin-top:\s*16px;/);
  });
});
