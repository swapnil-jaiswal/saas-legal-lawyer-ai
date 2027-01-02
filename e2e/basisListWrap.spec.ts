// End-to-end: the list of sworn paragraphs under "Give selected paragraphs one basis" keeps each section's name and
// label in whole words beside a long paragraph, in English and Hindi at 1280 and 390 px, with no sideways scroll.
// Only the outside world is faked (fixtures/flow.ts). Invented names only.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { addParty, expectNoHorizontalScroll, fakeWorld, NAME_A, openSettings, openStep, openTab, showDrafts, signIn }
  from './fixtures/flow';

const FACT = 'The suit was filed in the invented year 2091 and is pending.';
const LONG = 'The invented notice was served at the invented address and the reply that followed it was read in full '
  + 'before the invented order was passed on the same day without any further hearing of the petitioner.';

// What runs inside the page, named here because the browser tests are typed without the page's own library.
type PageElement = { textContent: string | null; getBoundingClientRect(): { height: number } };
declare const getComputedStyle: (el: unknown) => { lineHeight: string; fontSize: string };

type Row = { title: string; lines: number; words: number; label: string; labelLines: number };

const rowsOf = async (page: Page, lang: 'en' | 'hi'): Promise<Row[]> => {
  const list = page.getByRole('list', { name: translate(lang, 'sections.basis_selected_list') });
  await expect(list).toBeVisible({ timeout: 10_000 });
  await expect(list.locator('li').first()).toBeVisible();
  return list.locator('li label').evaluateAll((labels) => labels.map((label) => {
    const spans = Array.from(label.querySelectorAll(':scope > span')) as PageElement[];
    const linesOf = (el: PageElement | undefined): number => {
      if (el === undefined) return 0;
      const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.4;
      return Math.round(el.getBoundingClientRect().height / lh);
    };
    const title = spans[0];
    // A paragraph label (1, 2, a) stands between the title and the text when the paper prints one.
    const label2 = spans.length > 2 ? spans[1] : undefined;
    return { title: title?.textContent ?? '', lines: linesOf(title),
      words: (title?.textContent ?? '').trim().split(/\s+/u).length,
      label: label2?.textContent ?? '', labelLines: label2 === undefined ? 0 : linesOf(label2) };
  }));
};

const expectWholeWords = async (page: Page, lang: 'en' | 'hi'): Promise<void> => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const rows = await rowsOf(page, lang);
    expect(rows.length, `${lang} ${width}: sworn paragraphs listed`).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.lines, `${lang} ${width}: "${row.title}" keeps whole words`).toBeLessThanOrEqual(row.words);
      if (row.label !== '') expect(row.labelLines, `${lang} ${width}: label ${row.label} on one line`).toBe(1);
    }
    await expectNoHorizontalScroll(page, width, `${lang}-${width}-basis-list`);
  }
};

test('the sworn paragraph list keeps section names whole in English and Hindi at 1280 and 390 px', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const world = await fakeWorld(page, { draftWords: (id) => (id === 'facts' ? LONG : '') });
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill('Invented basis list draft');
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await addParty(page, NAME_A);
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(FACT);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await openTab(page, 'Sections');
  const edit = page.getByRole('button', { name: 'Edit sections' });
  if (await edit.isVisible()) await edit.click();
  const facts2 = page.getByRole('region', { name: 'Facts', exact: true });
  await facts2.getByRole('button', { name: 'Draft this section' }).click();
  const preview = page.getByRole('region', { name: 'What will be sent' });
  await preview.getByRole('button', { name: 'Confirm and send' }).last().click();
  await expect.poll(() => world.sent.filter((s) => s.body.includes('"task":"draft_section"')).length).toBe(1);
  await expectWholeWords(page, 'en');

  await page.setViewportSize({ width: 1280, height: 900 });
  await openSettings(page);
  await page.getByRole('radiogroup').first().getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: translate('hi', 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation').first().getByRole('button', { name: translate('hi', 'nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: 'Invented basis list draft' }).click();
  await page.getByRole('tab', { name: translate('hi', 'workspace.tab.sections'), exact: true }).click();
  const editHi = page.getByRole('button', { name: translate('hi', 'stagesix_paper.view_edit') });
  if (await editHi.isVisible()) await editHi.click();
  await expectWholeWords(page, 'hi');
  expect(world.escaped, 'no real network').toEqual([]);
});
