// The paper list of the new-paper form is grouped under headings and says "Not yet confirmed" once above the list,
// not on every row, at a laptop and a phone width, in English and Hindi. Invented names only.
import { expect, test } from '@playwright/test';
import { LANGS, openCarryForm, tr, VIEWPORTS } from './fixtures/carryForm';

for (const { width, height } of VIEWPORTS) {
  for (const lang of LANGS) {
    test(`new-paper form: the paper list is grouped and says unconfirmed once (${width}px ${lang})`, async ({ page }) => {
      test.setTimeout(90_000);
      const dialog = await openCarryForm(page, width, height, lang, `Invented grouped paper ${width} ${lang}`);
      await dialog.getByRole('radio', { name: tr(lang, 'stagesix_home.type.other') }).check();
      const select = dialog.getByRole('combobox', { name: tr(lang, 'doctype.label'), exact: true });
      await expect(select).toBeVisible();
      // "Other document types" lists the definitions that are not the two named rows above it, so the petitions
      // group (writ petition only) has no paper here; the four groups that hold one of the other definitions show.
      const groups = await select.locator('optgroup').evaluateAll((els) =>
        els.map((el) => el.getAttribute('label')));
      expect(groups).toEqual([
        tr(lang, 'doctype.group.applications'),
        tr(lang, 'doctype.group.appeals'),
        tr(lang, 'doctype.group.affidavits_and_replies'),
        tr(lang, 'doctype.group.notices'),
      ]);
      const optionTexts = await select.locator('option').evaluateAll((els) =>
        els.map((el) => el.textContent ?? ''));
      expect(optionTexts.filter((text) => text.includes(tr(lang, 'doctype.unconfirmed')))).toEqual([]);
      await expect(dialog.getByText(tr(lang, 'doctype.unconfirmed'))).toHaveCount(1);
      // The line stands above the list, with the short hint under it; the paper list follows them.
      const above = await dialog.getByRole('status').evaluate((el) => {
        const next = el.nextElementSibling;
        const select = next?.nextElementSibling?.tagName === 'SELECT'
          ? next.nextElementSibling
          : next?.tagName === 'SELECT' ? next : null;
        return select !== null && (el.compareDocumentPosition(select) & 4 /* DOCUMENT_POSITION_FOLLOWING */) !== 0;
      });
      expect(above).toBe(true);
      // The groups are named for a screen reader and the list keeps its own controls in keyboard order.
      const firstGroup = select.locator('optgroup').first();
      await expect(firstGroup).toHaveAttribute('label', tr(lang, 'doctype.group.applications'));
      await select.focus();
      await page.keyboard.press('Tab');
      await expect(select).not.toBeFocused();
    });
  }
}
