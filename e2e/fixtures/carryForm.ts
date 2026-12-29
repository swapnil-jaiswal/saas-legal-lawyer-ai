// Shared steps for the new-paper form specs at a laptop and a phone width, in English and Hindi. Invented names only.
import { expect, type Locator, type Page } from '@playwright/test';
import { translate } from '../../packages/core/src/i18n';
import { addParty, fakeWorld, showDrafts, signIn } from './flow';

export const tr = (lang: 'en' | 'hi', key: string, params?: Record<string, string | number>): string =>
  translate(lang, key, params);
export const NAME = 'Zorvan Quillfeather';
export const VIEWPORTS = [{ width: 1366, height: 900 }, { width: 390, height: 844 }] as const;
export const LANGS = ['en', 'hi'] as const;

const switchUiHindi = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Interface language' }).getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.getByRole('heading', { name: 'सेटिंग्स', exact: true })).toBeVisible();
};

export const openCarryForm = async (
  page: Page, width: number, height: number, lang: 'en' | 'hi', title: string,
): Promise<Locator> => {
  await page.setViewportSize({ width, height });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await addParty(page, NAME);
  if (lang === 'hi') {
    await switchUiHindi(page);
    await page.getByRole('navigation', { name: /^(Main|मुख्य)$/ })
      .getByRole('button', { name: tr('hi', 'nav.drafts'), exact: true }).click();
    await page.getByRole('button', { name: title }).click();
  }
  const more = page.getByRole('button', { name: tr(lang, 'polish_shell.more'), exact: true });
  await expect(more).toBeVisible({ timeout: 10_000 });
  if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
  await page.getByRole('button', { name: tr(lang, 'new_paper.open'), exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
};
