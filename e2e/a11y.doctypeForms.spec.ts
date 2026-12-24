// Accessibility of the counter affidavit form and the interim relief application form (same helper and rules as
// e2e/a11y.spec.ts): the new-draft form with the document type picker, and the Questions step with its interview
// topics and its own questions. English at 375 and 1280 px and once in Hindi. Only new spec: no existing file changed.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fakeWorld, openStep, signIn, showDrafts } from './fixtures/flow';

const WIDTHS = [375, 1280] as const;
const DOC_TYPES = ['counter_affidavit', 'interim_relief_application'] as const;
const CONTROLS = 'button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]';

/** Every visible control on the page (or inside `scope`) has a non-empty accessible name, computed by Playwright. */
const expectNamedControls = async (page: Page, view: string, scope?: Locator): Promise<void> => {
  const controls = (scope ?? page.locator('body')).locator(CONTROLS);
  const count = await controls.count();
  for (let i = 0; i < count; i += 1) {
    const control = controls.nth(i);
    if (!(await control.isVisible())) continue;
    const html = await control.evaluate((el) => el.outerHTML.slice(0, 120));
    await expect(control, `${view}: ${html}`).toHaveAccessibleName(/\S/);
  }
};

/** The focused element shows a focus indicator: an outline or a box shadow that is not none. */
const expectVisibleFocus = async (page: Page, view: string): Promise<void> => {
  const indicator = await page.evaluate<{ focused: boolean; outline: string; shadow: string }>(`(() => {
    const el = document.activeElement;
    if (el === null || el === document.body) return { focused: false, outline: '', shadow: '' };
    const style = getComputedStyle(el);
    return { focused: true, outline: style.outlineStyle + ' ' + style.outlineWidth, shadow: style.boxShadow };
  })()`);
  expect(indicator.focused, `${view}: something has focus`).toBe(true);
  const hasOutline = !indicator.outline.startsWith('none') && !/\b0px\b/.test(indicator.outline);
  expect(hasOutline || indicator.shadow !== 'none', `${view}: visible focus (${indicator.outline}; ${indicator.shadow})`)
    .toBe(true);
};

/** Doubles every element's computed text size (text-only zoom, not page zoom), measured before any change. */
const doubleText = async (page: Page): Promise<void> => {
  await page.evaluate(`(() => {
    const all = Array.from(document.querySelectorAll('html, body, body *'));
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => { el.style.setProperty('font-size', String(sizes[i] * 2) + 'px', 'important'); });
  })()`);
};

const scrollWidth = (page: Page): Promise<number> => page.evaluate<number>('document.documentElement.scrollWidth');

const expectReflowAt200 = async (page: Page, view: string): Promise<void> => {
  await doubleText(page);
  expect(await scrollWidth(page), `${view}: no horizontal scroll at 200% text on 375px`).toBeLessThanOrEqual(375);
};

const switchUiHindi = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Interface language' }).getByRole('radio', { name: 'हिन्दी' }).check();
  await expect(page.getByRole('heading', { name: 'सेटिंग्स', exact: true })).toBeVisible();
};

/** Opens the new-draft form's document type picker and fills the form without creating the draft yet. */
const chooseDocType = async (page: Page, title: string, docType: string): Promise<void> => {
  const titleBox = page.getByRole('textbox', { name: 'Case title' });
  // Wait until the Drafts view has settled: an instant isVisible() can see it still loading.
  await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
  if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
  await titleBox.fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await expectNamedControls(page, 'New draft form');
  await page.getByRole('combobox', { name: 'Document type', exact: true }).focus();
  await expectVisibleFocus(page, 'New draft: Document type');
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(docType);
  await expect(page.getByRole('combobox', { name: 'Document type', exact: true })).toHaveValue(docType);
};

const create = async (page: Page, title: string, docType: string): Promise<void> => {
  await showDrafts(page);
  await chooseDocType(page, title, docType);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

/** Checks the Questions step: interview topic controls, own questions, labels, keyboard reach and focus. */
const checkQuestions = async (page: Page, docType: string): Promise<void> => {
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  const topics = page.getByRole('navigation', { name: 'Topics' });
  // The one-at-a-time interview on a phone has no topic row; the wide screen does, and its controls carry names too.
  if (await topics.isVisible()) await expectNamedControls(page, 'Interview topics', topics);
  const panel = page.getByRole('region', { name: 'Questions this document type asks' });
  await expect(panel).toBeVisible();
  await expectNamedControls(page, `Questions ${docType}`, panel);
  const field = docType === 'counter_affidavit'
    ? panel.getByLabel('Which writ petition this answers')
    : panel.getByLabel('Filed under (section, order or rule, and the Act)');
  await expect(field).toBeVisible();
  await field.focus();
  await expectVisibleFocus(page, `Questions ${docType}: field`);
  await page.keyboard.press('Tab');
  await expectVisibleFocus(page, `Questions ${docType}: next control`);
  await field.focus();
  await page.keyboard.press('Shift+Tab');
  await expectVisibleFocus(page, `Questions ${docType}: previous control`);
  // No control takes a positive tabIndex.
  const positives = await page.evaluate<number[]>(`(() => {
    return Array.from(document.querySelectorAll('[tabindex]'))
      .map((el) => Number(el.getAttribute('tabindex')))
      .filter((n) => Number.isFinite(n) && n > 0);
  })()`);
  expect(positives, 'no positive tabIndex').toEqual([]);
};

for (const width of WIDTHS) {
  test(`counter affidavit and interim relief forms are named, keyboard reachable and keep visible focus (${width}px)`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    for (const docType of DOC_TYPES) {
      await create(page, `Invented a11y form ${docType} ${width}`, docType);
      await checkQuestions(page, docType);
      await openStep(page, 'Court and counsel');
      await expectNamedControls(page, `Court and counsel ${docType}`);
      if (width === 375) await expectReflowAt200(page, `Form ${docType}`);
    }
  });
}

test('counter affidavit and interim relief forms in Hindi (1280px)', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await switchUiHindi(page);
  await page.getByRole('navigation', { name: /^(Main|मुख्य)$/ }).getByRole('button', { name: 'मसौदे', exact: true }).click();
  for (const docType of DOC_TYPES) {
    const title = `Invented a11y form hindi ${docType}`;
    await page.getByRole('navigation', { name: /^(Main|मुख्य)$/ }).getByRole('button', { name: 'मसौदे', exact: true }).click();
    const titleBox = page.getByRole('textbox', { name: 'मुकदमे का शीर्षक' });
    if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ नया मसौदा' }).click();
    await titleBox.fill(title);
    await page.getByRole('radio', { name: 'अन्य प्रकार के दस्तावेज़' }).check();
    const picker = page.getByRole('combobox', { name: 'दस्तावेज़ का प्रकार', exact: true });
    await picker.selectOption(docType);
    await expectNamedControls(page, `New draft form Hindi ${docType}`);
    await picker.focus();
    await expectVisibleFocus(page, 'New draft Hindi: Document type');
    await page.getByRole('button', { name: 'मसौदा बनाकर खोलें' }).click();
    await expect(page.getByRole('tab', { name: 'सार', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: /^एक नज़र में/ }).first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole('tab', { name: 'सार', exact: true }).click();
    const rail = page.getByRole('navigation', { name: 'सार के चरण' });
    await expect(rail).toBeVisible();
    await rail.getByRole('button', { name: /^\s*मामले के प्रश्न/ }).click();
    await expect(page.getByRole('heading', { name: /^\s*मामले के प्रश्न/ }).first()).toBeVisible();
    const panel = page.getByRole('region', { name: 'इस दस्तावेज़ के प्रकार के प्रश्न' });
    await expect(panel).toBeVisible();
    await expectNamedControls(page, `Questions Hindi ${docType}`, panel);
    const label = docType === 'counter_affidavit'
      ? 'यह किस रिट याचिका का जवाब है (Which writ petition this answers)'
      : 'किस धारा, आदेश या नियम और अधिनियम के अंतर्गत दायर';
    const field = panel.getByLabel(label);
    await field.focus();
    await expectVisibleFocus(page, `Questions Hindi ${docType}: field`);
  }
});
