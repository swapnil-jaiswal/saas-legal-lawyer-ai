// The role confirmation and Create of the new-paper form are in the first view, unticked, at a laptop and a phone
// width, in English and Hindi. Invented names only.
import { expect, test } from '@playwright/test';
import { LANGS, NAME, openCarryForm, tr, VIEWPORTS } from './fixtures/carryForm';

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
      // The role select is read before the confirmation that approves it.
      const roleSelect = dialog.getByRole('combobox', { name: tr(lang, 'new_paper.role_of', { name: NAME }) });
      await expect(roleSelect).toBeVisible();
      const controls = await dialog.locator('input, select, textarea').evaluateAll((els) => els.map((el) => ({
        tag: el.tagName, label: el.getAttribute('aria-label'), row: (el.closest('li')?.textContent ?? '').trim(),
      })));
      const roleIndex = controls.findIndex((control) => control.label === tr(lang, 'new_paper.role_of', { name: NAME }));
      const confirmIndex = controls.findIndex((control) =>
        control.tag === 'INPUT' && control.row === tr(lang, 'new_paper.roles_confirm'));
      expect(roleIndex).toBeGreaterThanOrEqual(0);
      expect(confirmIndex).toBeGreaterThan(roleIndex);
      const roleBox = await roleSelect.boundingBox();
      expect(roleBox, 'the role select is laid out').not.toBeNull();
      expect(roleBox!.y + roleBox!.height, 'the role select is above the confirmation')
        .toBeLessThanOrEqual((await confirm.boundingBox())!.y);
      const create = dialog.getByRole('button', { name: tr(lang, 'stagesix_home.form.create'), exact: true });
      await expect(create).toBeVisible();
      const createBox = await create.boundingBox();
      expect(createBox, 'the Create button is laid out').not.toBeNull();
      for (const locator of [confirm, create]) {
        const box = await locator.boundingBox();
        expect(box, 'the control is laid out').not.toBeNull();
        expect(box!.y, 'the control is inside the first view').toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height, 'the control is inside the first view').toBeLessThanOrEqual(height);
        if (locator === confirm) {
          expect(box!.y + box!.height, 'the confirmation sits above the Create row')
            .toBeLessThanOrEqual(createBox!.y);
        }
      }
      const navBox = await page.locator('.app-layout__nav').boundingBox();
      if (navBox !== null && navBox.y > height / 2) {
        const confirmBox = await confirm.boundingBox();
        expect(confirmBox!.y + confirmBox!.height, 'the confirmation clears the bottom nav')
          .toBeLessThanOrEqual(navBox.y);
      }
      await create.click();
      await expect(dialog.getByRole('alert')).toContainText(tr(lang, 'new_paper.roles_required'));
    });
  }
}
