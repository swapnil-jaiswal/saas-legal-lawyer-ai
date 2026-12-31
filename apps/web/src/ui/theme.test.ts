// The visual pass (decision 6.4) and the header band live in CSS files no unit test renders, so read their text:
// a 720 px form pane, 44 px fields, the stepper in the header band, and no motion for a person who asked for less.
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

/** The bodies of every @media block whose header contains `marker`. */
const atBlockBodies = (css: string, marker: string): string[] => {
  const bodies: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(marker, from);
    if (at < 0) return bodies;
    const media = css.lastIndexOf('@media', at);
    const open = css.indexOf('{', at);
    let depth = 0;
    let close = css.length;
    for (let i = open; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    bodies.push(css.slice(media, close + 1));
    from = close + 1;
  }
};

describe('theme and global styles', () => {
  it('keeps a form pane at most 720px wide', async () => {
    const theme = await readCss('./theme.css');
    expect(ruleBody(theme, '.form-pane {')).toMatch(/max-width:\s*720px/);
  });

  it('gives inputs, selects and text areas a 44px minimum height', async () => {
    const global = await readCss('../app/global.css');
    const rule = global.match(/input:not\(\[type='checkbox'\]\):not\(\[type='radio'\]\),\s*select,\s*textarea\s*\{[^}]*\}/);
    expect(rule).not.toBeNull();
    expect(rule?.[0]).toMatch(/min-height:\s*44px/);
  });

  it('makes button.btn-primary the only filled button style', async () => {
    const global = await readCss('../app/global.css');
    const filled = global.match(/button\.btn-primary[^{]*\{[^}]*\}/);
    expect(filled?.[0]).toMatch(/background:\s*var\(--accent\)/);
    expect(global).not.toMatch(/button\[type='submit'\][^{]*\{[^}]*background:\s*var\(--accent\)/);
    const theme = await readCss('./theme.css');
    expect(theme).not.toMatch(/button\[type='submit'\]/);
  });

  it('sets the header band to a 64px minimum with a hairline, sticky only on laptops', async () => {
    const theme = await readCss('./theme.css');
    const band = ruleBody(theme, '.draft-header {');
    expect(band).toMatch(/min-height:\s*64px/);
    expect(band).toMatch(/border-bottom:\s*1px solid var\(--line\)/);
    expect(band).not.toMatch(/position:\s*sticky/);
    const sticky = theme.slice(theme.indexOf('@media (min-width: 1024px)'));
    expect(sticky).toMatch(/\.draft-header\s*\{\s*position:\s*sticky;\s*top:\s*0;/);
  });

  it('removes the background band behind the old tab strip but keeps the class', async () => {
    const theme = await readCss('./theme.css');
    const strip = ruleBody(theme, '.tab-strip {');
    expect(strip).toMatch(/background:\s*transparent/);
  });

  it('styles the first-draft note quietly and hides the stepper and menu in print', async () => {
    const theme = await readCss('./theme.css');
    const note = ruleBody(theme, '.first-draft-note {');
    expect(note).toMatch(/font-size:\s*0\.875rem/);
    expect(note).toMatch(/color:\s*var\(--ink-soft\)/);
    expect(note).toMatch(/margin:\s*16px 0 0/);
    const print = theme.slice(theme.indexOf('@media print'));
    expect(print).toMatch(/\.stage-stepper,\s*\.draft-header__menu\s*\{\s*display:\s*none;/);
  });

  it('pins only the 48 px stage strip below 1024 px, screen only, under panels and with room for a focused field', async () => {
    const theme = await readCss('./theme.css');
    const stepperCss = await readCss('../app/workspace/stageStepper.css');
    const block = atBlockBodies(theme, 'screen and (max-width: 1023.98px)')[0] ?? '';
    expect(block).toMatch(/\.draft-header\s*\{[^}]*position:\s*sticky;/);
    expect(block).toMatch(/top:\s*calc\(\s*var\(--stage-strip-h, 48px\) \+ env\(safe-area-inset-top, 0px\) - var\(--draft-header-h, 0px\)\s*\);/);
    expect(block).toMatch(/z-index:\s*3;/);
    expect(block).toMatch(/html:has\(\.draft-header\)\s*\{[^}]*scroll-padding-top:\s*calc\(var\(--stage-strip-h, 48px\) \+ env\(safe-area-inset-top, 0px\) \+ 12px\);/);
    expect(block).toMatch(/scroll-margin-top:\s*10000px;/);
    // A stage tab is pinned on screen: while it has focus the strip's scroll padding is 0, so focusing it keeps the
    // page where it is.
    expect(block).toMatch(/html:has\(\.draft-header \.stage-stepper :is\([^)]*\):focus\)\s*\{[^}]*scroll-padding-top:\s*0;/);
    // A focused title-row control leaves the header sticky, so the stage strip stays pinned.
    expect(block).not.toMatch(/position:\s*static;/);
    // The pinned strip's hairline runs the full width of the header, not only as far as the stepper box reaches.
    expect(block).toMatch(/html \.draft-header\s*\{[^}]*box-shadow:\s*inset 0 -1px 0 var\(--line\);/);
    // The tall header still flows with the page (the existing tall rule wins) and print still hides the strip.
    expect(theme).toMatch(/html\[data-draft-header-tall\] \.draft-header\s*\{\s*position:\s*static;/);
    expect(theme).not.toMatch(/@media\s*\{\s*[\s\S]*max-width: 1023\.98px/);
    const strip = stepperCss.slice(stepperCss.indexOf('@media screen and (max-width: 1023.98px)'));
    expect(strip).not.toBe('');
    // The strip is at least 48 px and grows to hold its labels at a large text size: no fixed height, no clip.
    expect(strip).toMatch(/\.stage-stepper\s*\{[^}]*min-height:\s*48px;/);
    expect(strip).not.toMatch(/\.stage-stepper\s*\{[^}]*(?<!min-|max-)height:\s*48px;/);
    expect(strip).not.toMatch(/max-height/);
    expect(strip).toMatch(/\.stage-stepper\s*\{[^}]*background:\s*var\(--card\);/);
  });

  it('covers every transition with prefers-reduced-motion', async () => {
    const theme = await readCss('./theme.css');
    const stepperCss = await readCss('../app/workspace/stageStepper.css');
    expect(stepperCss).not.toMatch(/transition\s*:/);
    // Every transition in theme.css sits inside a no-preference block, and the reduce block turns them all off.
    const noPref = atBlockBodies(theme, 'prefers-reduced-motion: no-preference').join('\n');
    const reduce = atBlockBodies(theme, 'prefers-reduced-motion: reduce').join('\n');
    const total = (theme.match(/transition\s*:/g) ?? []).length;
    expect(total).toBeGreaterThan(0);
    expect((noPref.match(/transition\s*:/g) ?? []).length).toBe(total - (reduce.match(/transition\s*:/g) ?? []).length);
    expect(reduce).toMatch(/button,[\s\S]*\.stage-stepper__tab,[\s\S]*\{[^}]*transition:\s*none/);
    // All motion is 120 to 160 ms.
    for (const ms of theme.matchAll(/(\d+)ms/g)) {
      const value = Number(ms[1]);
      expect(value).toBeGreaterThanOrEqual(120);
      expect(value).toBeLessThanOrEqual(160);
    }
  });
});
