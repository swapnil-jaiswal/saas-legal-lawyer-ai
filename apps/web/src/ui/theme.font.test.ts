// The Hindi heading face (piece W1): the committed Noto Serif Devanagari file is declared for headings on screen,
// its licence sits beside it, and the paper, print and Word keep the old serif stack.
import { describe, expect, it } from 'vitest';

interface NodeFs {
  readFileSync(path: string | URL, encoding: string): string;
  existsSync(path: string): boolean;
  statSync(path: string): { size: number };
}

const fs = async (): Promise<NodeFs> => await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as NodeFs;

const readCss = async (file: string): Promise<string> => (await fs()).readFileSync(new URL(file, import.meta.url), 'utf8');

const fontFaces = (css: string): string[] => [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1] ?? '');

const matchingBrace = (css: string, open: number): number => {
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
};

const mediaBlock = (css: string, query: string): string => {
  const at = css.indexOf(query);
  if (at < 0) throw new Error(`missing ${query}`);
  const open = css.indexOf('{', at);
  const close = matchingBrace(css, open);
  return css.slice(open + 1, close);
};

describe('Hindi heading font', () => {
  it('declares Arzi Serif Devanagari on screen with weight 100 900, optional display and the Noto Sans range less ₹', async () => {
    const theme = await readCss('./theme.css');
    const faces = fontFaces(theme);
    const sans = faces.find((b) => b.includes('/fonts/noto-sans-devanagari.woff2'));
    const serif = faces.find((b) => b.includes('/fonts/noto-serif-devanagari.woff2'));
    expect(sans, 'the Noto Sans Devanagari face').toBeDefined();
    expect(serif, 'the Noto Serif Devanagari face').toBeDefined();
    // Exactly this family name: the paper stack starts with 'Arzi Serif', so a shorter name would leak the face there.
    expect(serif).toMatch(/font-family:\s*'Arzi Serif Devanagari';/);
    expect(serif).toMatch(/src:\s*url\('\/fonts\/noto-serif-devanagari\.woff2'\)\s*format\('woff2'\);/);
    expect(serif).toMatch(/font-weight:\s*100 900;/);
    expect(serif).toMatch(/font-style:\s*normal;/);
    // Optional: no swap on a cold load, so a slow font never reflows the headings.
    expect(serif).toMatch(/font-display:\s*optional;/);
    expect(serif).toMatch(/size-adjust:\s*\d+(?:\.\d+)?%;/);
    const range = (block: string): string => (/\s*unicode-range:\s*([\s\S]*?);/.exec(block)?.[1] ?? '').replace(/\s+/g, ' ');
    // Every Noto Sans Devanagari code point keeps the serif face except U+20B9: an English ₹ keeps its old font.
    expect(range(serif ?? '')).not.toContain('U+20B9');
    expect(range(serif ?? '')).toBe(range(sans ?? '').replace(', U+20B9', ''));
    // The face lives inside @media screen, so print never picks it up.
    const screen = mediaBlock(theme, '@media screen');
    expect(screen).toContain('/fonts/noto-serif-devanagari.woff2');
  });

  it('ships the committed font file and its OFL licence', async () => {
    const nodeFs = await fs();
    const font = `${process.cwd()}/apps/web/public/fonts/noto-serif-devanagari.woff2`;
    const licence = `${process.cwd()}/apps/web/public/fonts/noto-serif-devanagari-LICENSE.txt`;
    expect(nodeFs.existsSync(font), `the font file at ${font}`).toBe(true);
    expect(nodeFs.statSync(font).size).toBeGreaterThan(1000);
    expect(nodeFs.existsSync(licence), 'the licence file').toBe(true);
    expect(nodeFs.readFileSync(licence, 'utf8')).toContain('SIL Open Font License');
  });

  it('gives headings the new face on screen and keeps the paper and print on the old serif stack', async () => {
    const theme = await readCss('./theme.css');
    const global = await readCss('../app/global.css');
    const root = /:root\s*\{([^}]*)\}/.exec(global)?.[1] ?? '';
    expect(root).toMatch(/--font-serif:\s*'Arzi Serif', 'Arzi Sans', Georgia, 'Nirmala UI', serif;/);
    expect(root).toMatch(/--font-heading:\s*'Arzi Serif', 'Arzi Serif Devanagari', 'Arzi Sans', Georgia, 'Nirmala UI', serif;/);
    expect(root).toMatch(/--font-paper:\s*'Arzi Serif', 'Arzi Sans', Georgia, 'Nirmala UI', serif;/);
    const screenGlobal = mediaBlock(global, '@media screen');
    expect(screenGlobal).toMatch(/--font-serif:\s*var\(--font-heading\);/);
    const screenTheme = mediaBlock(theme, '@media screen');
    expect(screenTheme).toMatch(/\.paper-sheet,\s*\.sheet-text\s*\{[^}]*--font-serif:\s*var\(--font-paper\);/);
    // Print keeps the original root serif token: the switch to the heading stack sits only inside the parsed
    // @media screen block, so nothing outside it (the base :root print uses) points --font-serif at --font-heading.
    expect(screenGlobal).toMatch(/--font-serif:\s*var\(--font-heading\);/);
    const at = global.indexOf('@media screen');
    const open = global.indexOf('{', at);
    const close = matchingBrace(global, open);
    expect(close).toBeGreaterThan(open);
    const outsideScreen = `${global.slice(0, at)}${global.slice(close + 1)}`;
    expect(outsideScreen).not.toMatch(/--font-serif:\s*var\(--font-heading\)/);
  });
});
