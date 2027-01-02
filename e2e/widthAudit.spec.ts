// The layout audit must catch a real overlap and must not count a button that is scrolled out of its own list.
// Planted pages only, no app.
import { expect, test } from '@playwright/test';
import { AUDIT } from './fixtures/widthAudit';

const B = 'position:absolute;left:0;width:200px;height:48px;border:0;font-size:16px';
// A box with its own scroll bar, 200 px high, whose button Hide stands at `top` inside it, and a fixed Close below it.
const pageWith = (top: number, close: number): string => `<body style="margin:0"><div id="root" style="position:relative;width:300px;height:400px">
  <div style="position:absolute;top:0;left:0;width:300px;height:200px;overflow-y:auto"><div style="position:relative;height:600px">
    <button style="${B};top:${String(top)}px">Hide</button><button style="${B};top:0">First</button></div></div>
  <button style="${B};top:${String(close)}px">Close</button></div></body>`;

const over = async (page: import('@playwright/test').Page, top: number, close: number): Promise<string[]> => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.setContent(pageWith(top, close));
  const faults = await page.evaluate<string[]>(AUDIT('document.getElementById("root")'));
  return faults.filter((fault) => fault.startsWith('over another'));
};

test('a button scrolled out of its own list is not over the button that stands there', async ({ page }) => {
  // The audit scrolls each control of the list into view, last the one at its top, so Hide ends out of sight.
  expect(await over(page, 220, 220)).toEqual([]);
  expect(await over(page, 300, 310)).toEqual([]);
});

test('a real overlap is still caught, inside the visible part of the list and outside any list', async ({ page }) => {
  expect(await over(page, 130, 140)).toEqual(['over another: Hide / Close']);
  await page.setContent(`<body style="margin:0"><div id="root" style="position:relative;height:300px"><button style="${B};top:0">One</button>
    <button style="${B};top:30px">Two</button></div></body>`);
  const faults = await page.evaluate<string[]>(AUDIT('document.getElementById("root")'));
  expect(faults).toContain('over another: One / Two');
});
