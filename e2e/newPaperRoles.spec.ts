// The role confirmation and Create of the new-paper form are in the first view, unticked, at a laptop and a phone
// width, in English and Hindi. Invented names only.
import { expect, test } from '@playwright/test';
import { LANGS, openCarryForm, tr, VIEWPORTS } from './fixtures/carryForm';

for (const { width, height } of VIEWPORTS) {
  for (const lang of LANGS) {
    test(`new-paper form: role confirmation and Create are in the first view, unticked (${width}px ${lang})`, async ({ page }) => {
      test.setTimeout(90_000);
      const dialog = await openCarryForm(page, width, height, lang, `Invented roles paper ${width} ${lang}`);
      const confirm = dialog.getByRole('checkbox', { name: tr(lang, 'new_paper.roles_confirm') });
      await expect(confirm).toBeVisible();
      await expect(confirm).not.toBeChecked();
      const boxes = await dialog.locator('input[type="checkbox"]').evaluateAll((els) =>
        els.map((el) => (el.closest('li')?.textContent ?? '').trim()).slice(0, 3));
      expect(boxes[0]).toContain(tr(lang, 'new_paper.carry.parties', { count: 1 }));
      expect(boxes[1]).toBe(tr(lang, 'new_paper.roles_confirm'));
      expect(boxes[2]).toBe(tr(lang, 'new_paper.carry.court'));
      const create = dialog.getByRole('button', { name: tr(lang, 'stagesix_home.form.create'), exact: true });
      await expect(create).toBeVisible();
      for (const locator of [confirm, create]) {
        const box = await locator.boundingBox();
        expect(box, 'the control is laid out').not.toBeNull();
        expect(box!.y, 'the control is inside the first view').toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height, 'the control is inside the first view').toBeLessThanOrEqual(height);
      }
      await create.click();
      await expect(dialog.getByRole('alert')).toContainText(tr(lang, 'new_paper.roles_required'));
    });
  }
}
