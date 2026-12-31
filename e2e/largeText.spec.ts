// Large text for senior advocates: the browser's font-size setting (24 px in place of 16) must enlarge the
// reading text, not only the rem headings. Body copy and small print are held in rem so they follow :root.
// Only the outside world is faked (fixtures/flow.ts); the app and its screens are the real ones.
import { expect, test } from '@playwright/test';
import { fakeWorld, openNewDraft, openSettings, openTab, showDrafts, signIn } from './fixtures/flow';

const LAPTOP_AT_200 = { width: 640, height: 900 } as const;
const LARGE_ROOT = ':root { font-size: 24px !important; }';

test('large text: body text and small print follow the browser font-size setting', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(LAPTOP_AT_200);
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);

  const sizes = async (): Promise<{ body: string; para: string }> =>
    page.evaluate(`(() => {
      const body = getComputedStyle(document.body).fontSize;
      const p = Array.from(document.querySelectorAll('p')).find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 1 && r.height > 1 && (el.textContent || '').trim() !== '';
      });
      return { body, para: p === undefined ? '' : getComputedStyle(p).fontSize };
    })()`) as Promise<{ body: string; para: string }>;

  const atDefault = await sizes();
  await page.addStyleTag({ content: LARGE_ROOT });
  const atLarge = await sizes();
  expect(parseFloat(atDefault.para), 'a reading paragraph is on the screen').toBeGreaterThan(0);
  // 24 px in place of 16 is 1.5 times; the body copy must grow with it rather than stay at its px value.
  expect(parseFloat(atLarge.body)).toBeGreaterThanOrEqual(parseFloat(atDefault.body) * 1.4);
  expect(parseFloat(atLarge.para)).toBeGreaterThanOrEqual(parseFloat(atDefault.para) * 1.4);
});

// Visible text elements (labels, legends, buttons, headings, text inputs) whose font size is written inline
// in px keep their px value when the browser font size grows. Every one of them on the six screens must grow.
const collect = `(() => {
  const els = [];
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    const tag = el.tagName.toLowerCase();
    const control = tag === 'input' || tag === 'textarea' || tag === 'select';
    const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim() !== '');
    if (!control && !hasText) continue;
    if (control && tag !== 'select' && !(el.value || el.placeholder || '').trim()) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    els.push(el);
  }
  window.__ltEls = els;
  return els.map((el) => parseFloat(getComputedStyle(el).fontSize));
})()`;

const compare = `(() => {
  const before = window.__ltBefore || [];
  const out = [];
  window.__ltEls.forEach((el, i) => {
    if (!el.isConnected) return;
    const after = parseFloat(getComputedStyle(el).fontSize);
    const was = before[i];
    if (!(was > 0) || after >= was * 1.4) return;
    const text = ((el.getAttribute('aria-label') || el.textContent || el.placeholder || el.value || '')
      .replace(/\\s+/g, ' ').trim()).slice(0, 24);
    out.push(el.tagName.toLowerCase() + ' "' + text + '" ' + was + 'px -> ' + after + 'px');
  });
  return out;
})()`;

test('large text: labels, headings and buttons follow the browser font-size setting on all six screens', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(LAPTOP_AT_200);
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);

  const check = async (screen: string): Promise<void> => {
    await expect(page.getByRole('main').getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.evaluate(`window.__ltBefore = ${collect}`);
    const style = await page.addStyleTag({ content: LARGE_ROOT });
    const stayed = (await page.evaluate(compare)) as string[];
    await style.evaluate((el) => el.remove());
    expect(stayed, `text on ${screen} that ignored the browser font size`).toEqual([]);
  };

  await check('Drafts and the New draft form');
  await openNewDraft(page, 'Invented large text draft');
  await check('Brief');
  await openTab(page, 'Draft');
  await check('Draft');
  await openTab(page, 'Export');
  await check('Check and download');
  await openSettings(page);
  await check('Settings');
});
