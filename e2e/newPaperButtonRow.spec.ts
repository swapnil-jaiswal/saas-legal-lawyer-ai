// The Create row of the new-paper form is pinned to the foot of its window: the whole of both buttons is in sight, nothing
// is drawn over them and no line of the form shows below the row, at a laptop and two phone widths and in a phone window
// that the keyboard has made short, in English and Hindi. A press that succeeds does not show this: the app's menu bar is
// inert while the form is open, so a press goes through it even where it covers the button. Invented names only.
import { expect, test } from '@playwright/test';
import { LANGS, openCarryForm, tr } from './fixtures/carryForm';

const WINDOWS = [
  { name: '375 px', width: 375, height: 667, short: null },
  { name: '390 px', width: 390, height: 844, short: null },
  { name: '390 px with the keyboard open', width: 390, height: 844, short: 500 },
  { name: '1280 px', width: 1280, height: 800, short: null },
] as const;

// Faults of the row, in words; an empty list is a pass. The inert marks are lifted for the look only: an inert element is
// skipped by elementFromPoint although it is painted. The e2e programme has no DOM types, so this is a script string.
const ROW_FAULTS = `(() => {
  const out = [];
  const dialog = document.querySelector('[role=dialog]');
  const row = dialog.querySelector('button[type=submit]').parentElement;
  const inert = [...document.querySelectorAll('[inert]')];
  for (const el of inert) el.removeAttribute('inert');
  for (const button of row.querySelectorAll('button')) {
    const r = button.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) out.push('not in the window: ' + button.innerText);
    for (const x of [0.1, 0.5, 0.9]) for (const y of [0.15, 0.5, 0.85]) {
      const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height * y);
      if (top === null || !button.contains(top)) out.push('covered: ' + button.innerText + ' by ' + (top === null ? 'nothing' : top.tagName + ' ' + String(top.innerText || '').slice(0, 20)));
    }
  }
  for (const el of inert) el.setAttribute('inert', '');
  const gap = innerHeight - row.getBoundingClientRect().bottom;
  if (gap > 1) out.push('the form shows below the row: ' + Math.round(gap) + ' px');
  return [...new Set(out)];
})()`;
const scrollForm = (part: number): string => `(() => {
  const row = document.querySelector('[role=dialog] button[type=submit]').parentElement;
  let el = row.parentElement;
  while (el !== null && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
  if (el !== null) el.scrollTop = (el.scrollHeight - el.clientHeight) * ${part};
})()`;
const LAST_LINE_CLEAR = `(() => {
  const row = document.querySelector('[role=dialog] button[type=submit]').parentElement;
  return row.previousElementSibling.getBoundingClientRect().bottom <= row.getBoundingClientRect().top + 1;
})()`;

for (const { name, width, height, short } of WINDOWS) {
  for (const lang of LANGS) {
    test(`new-paper form: the Create row is whole and uncovered at ${name} (${lang})`, async ({ page }) => {
      const dialog = await openCarryForm(page, width, height, lang, `Invented row paper ${width} ${lang}`);
      if (short !== null) {
        await dialog.getByRole('textbox', { name: tr(lang, 'polish_due_drafts.form.case_title') }).click();
        await page.setViewportSize({ width, height: short });
      }
      for (const [where, part] of [['at the top', 0], ['halfway', 0.5], ['at the end', 1]] as const) {
        await page.evaluate(scrollForm(part));
        await expect.poll(() => page.evaluate<string[]>(ROW_FAULTS), { message: where, timeout: 5_000 }).toEqual([]);
      }
      expect(await page.evaluate<boolean>(LAST_LINE_CLEAR), 'the last line stands above the row').toBe(true);
    });
  }
}
