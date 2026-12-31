// Screen text sizes are written in rem so the browser font-size setting enlarges them (largeText spec).
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => fs.readFileSync(`${process.cwd()}/apps/web/src/${path}`, 'utf8');

describe('screen text follows the browser font size', () => {
  it('writes the next-line text size in rem', () => {
    const css = read('app/workspace/draftHeader.css');
    const start = css.indexOf('.next-line__text {');
    expect(start).toBeGreaterThanOrEqual(0);
    const rule = css.slice(start, css.indexOf('}', start));
    expect(rule).toMatch(/font-size:\s*0\.9375rem;/);
    expect(rule).not.toMatch(/font-size:\s*\d+px/);
  });

  it('keeps no fixed pixel inline font size in the screens that carry text', () => {
    for (const file of [
      'features/sections/SectionsScreen.tsx',
      'features/sections/DraftAllPanel.tsx',
      'features/newPaper/CarryList.tsx',
      'features/doctype/DocQuestionsPanel.tsx',
      'features/export/UnconfirmedLayoutList.tsx',
      'app/MatterWorkspace.tsx',
    ]) {
      expect(read(file), file).not.toMatch(/fontSize:\s*\d+\b/);
    }
  });
});
