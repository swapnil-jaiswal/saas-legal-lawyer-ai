// The phone one-topic interview asks the paper's real catalogue question, the same one the wide screen asks, in
// English and in Hindi. Keyboard and screen reader order: the answer box is named by the question, inside the topic's
// group. Only the outside world is faked (fixtures/flow.ts); every name is invented.
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { fakeWorld, openNewDraft, openSettings, openStep, signIn } from './fixtures/flow';

const TOPIC_KEYS = [
  'interview.topic.territorial_jurisdiction',
  'interview.topic.maintainability_alternative_remedy',
];
const QUESTION_KEYS = [
  'stagesix_questions.question.territorial_jurisdiction',
  'stagesix_questions.question.maintainability_alternative_remedy',
];

const switchToHindi = async (page: Page): Promise<void> => {
  await openSettings(page);
  await page.getByRole('radiogroup', { name: 'Interface language' }).getByLabel('हिन्दी').check();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const menu = page.getByRole('button', { name: translate('hi', 'frame.layout.menu') });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: translate('hi', 'workspace.nav.main') })
    .getByRole('button', { name: translate('hi', 'nav.drafts'), exact: true }).click();
  await page.getByRole('button', { name: 'Invented phone question writ' }).click();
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

for (const width of [1366, 390]) {
  for (const lang of ['en', 'hi'] as const) {
    test(`the interview asks the real question at ${width}px in ${lang}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 900 });
      await fakeWorld(page);
      await page.goto('/');
      await signIn(page);
      await openNewDraft(page, 'Invented phone question writ');
      if (lang === 'hi') {
        await switchToHindi(page);
        await openQuestionsHi(page);
      } else {
        await openStep(page, 'Questions about the case');
      }
      await expect(page.getByRole('heading', { name: translate(lang, 'interview.heading') })).toBeVisible();

      const group = page.getByRole('group', { name: translate(lang, TOPIC_KEYS[0]!) });
      const topicTitle = translate(lang, TOPIC_KEYS[0]!);
      // The box is named by the real question on both widths, never by the topic word alone.
      await expect(page.getByRole('textbox', { name: translate(lang, QUESTION_KEYS[0]!) })).toBeVisible();
      await expect(page.getByRole('textbox', { name: topicTitle, exact: true })).toHaveCount(0);
      if (width === 390) {
        // On the phone the question stands as the label inside the topic's own group, above the box.
        await expect(group.getByLabel(translate(lang, QUESTION_KEYS[0]!))).toBeVisible();
        await expect(group.getByRole('checkbox', { name: translate(lang, 'interview.not_applicable') })).toBeVisible();
        await expect(page.getByText(/^Topic \d+ of \d+$|^विषय \d+ \/ \d+$/)).toBeVisible();
      }
    });
  }
}
