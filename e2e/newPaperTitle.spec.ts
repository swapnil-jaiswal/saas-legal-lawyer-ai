// The prefilled title of the new-paper form selects when the title field takes focus, while the heading keeps the
// first focus, at a laptop and a phone width, in English and Hindi. Invented names only.
import { expect, test } from '@playwright/test';
import { LANGS, openCarryForm, tr, VIEWPORTS } from './fixtures/carryForm';

for (const { width, height } of VIEWPORTS) {
  for (const lang of LANGS) {
    test(`new-paper form: title selects on focus and the first focus stays on the heading (${width}px ${lang})`, async ({ page }) => {
      test.setTimeout(90_000);
      const title = `Invented source paper ${width} ${lang}`;
      const dialog = await openCarryForm(page, width, height, lang, title);
      const heading = dialog.getByRole('heading', { name: tr(lang, 'new_paper.heading') });
      await expect(heading).toBeFocused();
      await page.keyboard.press('Tab');
      const box = dialog.getByRole('textbox', { name: tr(lang, 'polish_due_drafts.form.case_title') });
      await expect(box).toBeFocused();
      const selection = await box.evaluate((el) => {
        const input = el as unknown as { selectionStart: number | null; selectionEnd: number | null; value: string };
        return { start: input.selectionStart, end: input.selectionEnd, value: input.value };
      });
      expect(selection.start).toBe(0);
      expect(selection.end).toBe(title.length);
      await page.keyboard.type('X');
      await expect(box).toHaveValue('X');
    });

    test(`new-paper form: title selects on a click as well as on Tab (${width}px ${lang})`, async ({ page }) => {
      test.setTimeout(90_000);
      const title = `Invented clicked paper ${width} ${lang}`;
      const dialog = await openCarryForm(page, width, height, lang, title);
      const box = dialog.getByRole('textbox', { name: tr(lang, 'polish_due_drafts.form.case_title') });
      await box.click();
      await expect(box).toBeFocused();
      const selection = await box.evaluate((el) => {
        const input = el as unknown as { selectionStart: number | null; selectionEnd: number | null; value: string };
        return { start: input.selectionStart, end: input.selectionEnd, value: input.value };
      });
      expect(selection.start).toBe(0);
      expect(selection.end).toBe(title.length);
      await page.keyboard.type('Y');
      await expect(box).toHaveValue('Y');
    });
  }
}
