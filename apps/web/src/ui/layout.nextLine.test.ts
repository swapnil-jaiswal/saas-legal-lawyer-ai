// The phone's main navigation (sticky at the foot) and the draft's fixed next-line bar both claim the bottom edge.
// They must stack, never cover each other, and the page's scroll padding must clear both bars so no tapped or focused
// control lies under either. Both heights are measured and kept on the root (--phone-nav-h, --next-line-h) so large
// text, which makes either bar taller, never brings back an overlap.
import { describe, expect, it } from 'vitest';

interface NodeFs { readFileSync(path: URL, encoding: string): string }

const readText = async (file: string): Promise<string> => {
  const fs = await import(/* @vite-ignore */ ['node', 'fs'].join(':')) as NodeFs;
  return fs.readFileSync(new URL(file, import.meta.url), 'utf8');
};

const NAV_RULE = /html:has\(\.next-line\) \.app-layout \.app-layout__nav\s*\{([^}]*)\}/;

describe('the phone navigation stands above the next-line bar (CSS)', () => {
  it('moves the sticky navigation up by the measured next-line height, counting the safe-area inset once', async () => {
    const layout = await readText('./layout.css');
    const block = NAV_RULE.exec(layout)?.[1] ?? '';
    expect(block, 'layout.css has no phone rule stacking the navigation over the next-line bar')
      .not.toBe('');
    expect(block).toMatch(/bottom:\s*var\(--next-line-h, 112px\);/);
    expect(block).toMatch(/padding-bottom:\s*0;/);
  });

  it('reserves the measured next-line height under the page', async () => {
    const draft = await readText('../app/workspace/draftHeader.css');
    expect(draft).toMatch(/html:has\(\.next-line\) body\s*\{[^}]*padding-bottom:\s*var\(--next-line-h, 112px\);/);
  });

  it('pads the phone scroll by the measured next-line and navigation heights', async () => {
    const draft = await readText('../app/workspace/draftHeader.css');
    const tail = draft.slice(draft.lastIndexOf('@media screen and (max-width: 639.98px)'));
    expect(tail).toMatch(/html:has\(\.next-line\)\s*\{\s*scroll-padding-bottom:\s*calc\(var\(--next-line-h, 112px\) \+ var\(--phone-nav-h, 57px\)\);/);
  });

  it('keeps the navigation height on the root from the measured navigation bar, and cleans it up', async () => {
    const layout = await readText('./AppLayout.tsx');
    expect(layout).toMatch(/setProperty\('--phone-nav-h'/);
    expect(layout).toMatch(/removeProperty\('--phone-nav-h'\)/);
    expect(layout).toMatch(/ResizeObserver/);
  });

  it('keeps the next-line bar height on the root from the measured bar, and cleans it up', async () => {
    const line = await readText('../features/next/NextLine.tsx');
    expect(line).toMatch(/setProperty\('--next-line-h'/);
    expect(line).toMatch(/removeProperty\('--next-line-h'\)/);
    expect(line).toMatch(/ResizeObserver/);
  });
});
