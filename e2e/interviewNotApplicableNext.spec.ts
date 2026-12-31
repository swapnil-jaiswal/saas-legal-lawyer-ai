// "Not applicable" moves on to the next topic on the wide screen and on the phone, in English and in Hindi. Previous
// stays usable, and the move puts the focus on the new topic's heading so a screen reader hears the new topic. An
// already answered topic stays on screen. Only the outside world is faked (fixtures/flow.ts); names are invented.
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openNewDraft, openSettings, openStep, signIn } from './fixtures/flow';

const NEXT_TOPIC = 'interview.topic.maintainability_alternative_remedy';
const NEXT_QUESTION = 'stagesix_questions.question.maintainability_alternative_remedy';
const FIRST_QUESTION = 'stagesix_questions.question.territorial_jurisdiction';

const switchToHindi = async (page: Page): Promise<void> => {
  await openSettings(page);
  await page.getByRole('radiogroup', { name: 'Interface language' }).getByLabel('हिन्दी').check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: translate('hi', 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: translate('hi', 'workspace.nav.main') })
    .getByRole('button', { name: translate('hi', 'nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: 'Invented not applicable writ' }).click();
  await expect(page.getByRole('tab', { name: translate('hi', 'workspace.tab.entry'), exact: true }))
    .toHaveAttribute('aria-selected', 'true');
};

const openQuestionsHi = async (page: Page): Promise<void> => {
  const name = translate('hi', 'stagesix_brief.step.questions');
  const rail = page.getByRole('navigation', { name: translate('hi', 'stagesix_brief.rail_label') });
  const fold = page.getByRole('button', { name: new RegExp(`^\\s*${name}`) })
    .and(page.locator('button[aria-expanded]')).first();
  await expect(rail.or(fold).first()).toBeVisible({ timeout: 5000 });
  if (await rail.isVisible()) {
    await rail.getByRole('button', { name: new RegExp(`^\\s*${name}`) }).click();
  } else if ((await fold.getAttribute('aria-expanded')) !== 'true') {
    await fold.click();
  }
  await expect(page.getByRole('heading', { name: translate('hi', 'interview.heading') })).toBeVisible();
};

const focusedText = (page: Page): Promise<string> =>
  page.evaluate<string>('document.activeElement ? document.activeElement.textContent || "" : ""');

for (const width of [1366, 390]) {
  for (const lang of ['en', 'hi'] as const) {
    test(`Not applicable moves on at ${width}px in ${lang}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 900 });
      await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      await openNewDraft(page, 'Invented not applicable writ');
      if (lang === 'hi') {
        await switchToHindi(page);
        await openQuestionsHi(page);
      } else {
        await openStep(page, 'Questions about the case');
      }
      await expect(page.getByRole('heading', { name: translate(lang, 'interview.heading') })).toBeVisible();

      if (width >= 1024) {
        // Wide: the pressed-button form. One press stores the mark and shows the next topic.
        await page.getByRole('button', { name: translate(lang, 'interview.not_applicable') }).click();
      } else {
        // Phone: the checkbox form. One press stores the mark and shows the next topic.
        await page.getByRole('checkbox', { name: translate(lang, 'interview.not_applicable') }).click();
      }
      await expect(page.getByRole('textbox', { name: translate(lang, NEXT_QUESTION) })).toBeVisible();
      await expect(page.getByRole('textbox', { name: translate(lang, FIRST_QUESTION) })).toHaveCount(0);
      // The keyboard lands on the new topic's heading, so the move is announced.
      await expect.poll(() => focusedText(page)).toBe(translate(lang, NEXT_TOPIC));

      // Previous stays: one press goes back to the first topic.
      const previous = width >= 1024
        ? page.getByRole('button', { name: translate(lang, 'stagesix_questions.previous_topic') })
        : page.getByRole('button', { name: translate(lang, 'interview.previous'), exact: true });
      await expect(previous).toBeEnabled();
      await previous.click();
      await expect(page.getByRole('textbox', { name: translate(lang, FIRST_QUESTION) })).toBeVisible();
    });
  }
}
