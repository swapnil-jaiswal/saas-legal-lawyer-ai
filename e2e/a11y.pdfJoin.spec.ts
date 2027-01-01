// Accessibility of the joined-PDF panel's per-application controls (same helper and rules as e2e/a11y.spec.ts).
// Screens: the export screen's "One PDF for e-filing" panel with "One PDF per application" switched on, the two
// annexures assigned through "Filed with", the missing principal paper, and the disabled Make button with its reason.
// English at 375 and 1280 px and once in Hindi. Only new spec: no existing file is changed.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { fakeWorld, openNewDraft, openStep, openTab, signIn } from './fixtures/flow';

const WIDTHS = [375, 1280] as const;
const CONTROLS = 'button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"]';

/** Every visible control on the page (or inside `scope`) has a non-empty accessible name, computed by Playwright. */
const expectNamedControls = async (page: Page, view: string, scope?: Locator): Promise<void> => {
  const controls = (scope ?? page.locator('body')).locator(CONTROLS);
  const count = await controls.count();
  for (let i = 0; i < count; i += 1) {
    const control = controls.nth(i);
    if (!(await control.isVisible())) continue;
    // The visually-hidden file input is aria-hidden on purpose; its visible FileButton carries the name and the tab stop.
    if ((await control.getAttribute('aria-hidden')) === 'true') continue;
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

/** Presses Tab until a control matching `name` has focus; returns the names passed on the way. */
const tabUntil = async (page: Page, name: RegExp, max = 60): Promise<string[]> => {
  const seen: string[] = [];
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    const label = await page.evaluate<string>(`(() => {
      const el = document.activeElement;
      if (el === null) return '';
      const labelled = el.id === '' ? null : document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      return (el.getAttribute('aria-label') || (labelled && labelled.textContent) || el.textContent || '').trim();
    })()`);
    seen.push(label);
    if (name.test(label)) return seen;
  }
  throw new Error(`Tab never reached ${String(name)}; passed: ${seen.join(' | ')}`);
};

const activeId = (page: Page): Promise<string> => page.evaluate<string>(
  `(() => { const el = document.activeElement; return el === null ? '' : (el.id || ''); })()`,
);

/** The one fold of the shorter Check and download screen: the join panel sits under it, closed at first. One press. */
const openMore = async (page: Page): Promise<void> => {
  const more = page.getByRole('button', { name: /^(More checks and settings|और जाँचें और सेटिंग)$/ });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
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

const addAnnexures = async (page: Page): Promise<void> => {
  await openStep(page, 'Annexures');
  for (const description of ['Notice to Zorvan Quillfeather', 'Reply of Mirel Tandakar']) {
    await page.getByRole('button', { name: 'Add annexure' }).click();
    await page.getByLabel('Description', { exact: true }).last().fill(description);
  }
};

const buildPdf = async (word: string): Promise<Buffer> => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([595.28, 841.89]).drawText(word, { x: 50, y: 700, size: 12, font });
  return Buffer.from(await doc.save());
};

const describedText = async (page: Page, locator: Locator): Promise<string> => {
  const ids = (await locator.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((one) => one !== '');
  const texts: string[] = [];
  for (const id of ids) texts.push((await page.locator(`[id="${id}"]`).textContent()) ?? '');
  return texts.join(' ');
};

for (const width of WIDTHS) {
  test(`joined-PDF per-application controls: switch, assignment, missing paper and disabled Make (${width}px)`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 860 });
    await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openNewDraft(page, `Invented a11y join writ ${width}`);
    await addAnnexures(page);
    await openTab(page, 'Export');
    await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
    await openMore(page);

    const toggle = page.getByRole('button', { name: 'One PDF for e-filing' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await page.getByLabel('Paper size').focus();
    await tabUntil(page, /^One PDF for e-filing$/);
    await expectVisibleFocus(page, 'PDF join: open control');
    const toggleId = await activeId(page);
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await activeId(page), 'focus stays on the panel open control').toBe(toggleId);

    const panel = page.getByRole('region', { name: 'One PDF for e-filing' });
    await expect(panel).toBeVisible();
    await expectNamedControls(page, 'PDF join panel', panel);

    // The switch is named, has a full target, toggles from the keyboard and keeps focus when the warning appears.
    const box = panel.getByLabel('One PDF per application');
    await expect(box).not.toBeChecked();
    const boxId = await box.getAttribute('id');
    await tabUntil(page, /^One PDF per application$/);
    await expectVisibleFocus(page, 'PDF join: One PDF per application');
    await page.keyboard.press('Space');
    await expect(box).toBeChecked();
    expect(await activeId(page), 'focus stays on the switch').toBe(boxId ?? '');

    // Assign the second annexure to the stay application; its principal-paper field appears and focus stays put.
    const selects = panel.getByRole('combobox', { name: 'Filed with' });
    await expect(selects).toHaveCount(3);
    const staySelect = selects.nth(2);
    await staySelect.focus();
    await expectVisibleFocus(page, 'PDF join: Filed with');
    const selectId = await activeId(page);
    await staySelect.selectOption('stay');
    expect(await activeId(page), 'focus stays on the Filed with select').toBe(selectId);
    await panel.getByLabel('The file of Annexure No. 2').setInputFiles({
      name: 'two.pdf', mimeType: 'application/pdf', buffer: await buildPdf('chartwo'),
    });
    const withoutPaper = panel.getByRole('alert').filter({ hasText: 'has annexures filed with it but no principal paper' });
    await expect(withoutPaper).toBeVisible();
    await expect(withoutPaper).toContainText('Stay application');
    const principal = panel.getByLabel(/^The principal paper of the Stay application, saved as PDF/);
    await expect(principal).toBeVisible();
    await expectNamedControls(page, 'PDF join panel after assignment', panel);

    // Make is disabled and names its reason; the reason is in the page and tied to the button.
    const make = panel.getByRole('button', { name: 'Make the PDF' });
    await expect(make).toBeDisabled();
    // The application without its principal paper is named first; once that paper is chosen, the missing files are.
    expect(await describedText(page, make), 'Make names the application without a principal paper').toContain(
      'annexures and no principal paper',
    );
    await principal.setInputFiles({ name: 'stay.pdf', mimeType: 'application/pdf', buffer: await buildPdf('charstay') });
    await expect(withoutPaper).toHaveCount(0);
    await expect.poll(() => describedText(page, make), { message: 'Make names its missing-file reason' }).toContain(
      'choose the file of every annexure and of the main paper first',
    );
    await expect(make).toBeDisabled();

    if (width === 375) await expectReflowAt200(page, 'PDF join');
  });
}

test('joined-PDF per-application controls in Hindi (1280px)', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented a11y join hindi';
  await openNewDraft(page, title);
  await addAnnexures(page);
  await switchUiHindi(page);
  await page.getByRole('navigation', { name: /^(Main|मुख्य)$/ }).getByRole('button', { name: 'मसौदे', exact: true }).click();
  await page.getByRole('button', { name: title }).click();
  await expect(page.getByRole('tab', { name: 'सार', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'निर्यात', exact: true })).toBeVisible();
  await openMore(page);

  const toggle = page.getByRole('button', { name: 'ई फाइलिंग के लिए एक पीडीएफ' });
  await toggle.click();
  const panel = page.getByRole('region', { name: 'ई फाइलिंग के लिए एक पीडीएफ' });
  await expect(panel).toBeVisible();
  await expectNamedControls(page, 'PDF join panel Hindi', panel);
  const box = panel.getByLabel('हर आवेदन के लिए एक पीडीएफ');
  await box.focus();
  await page.keyboard.press('Space');
  await expect(box).toBeChecked();
  const selects = panel.getByRole('combobox', { name: 'किसके साथ दायर' });
  await expect(selects).toHaveCount(3);
  await selects.nth(2).selectOption('stay');
  await panel.getByLabel('Annexure No. 2 की फ़ाइल').setInputFiles({
    name: 'two.pdf', mimeType: 'application/pdf', buffer: await buildPdf('chartwo'),
  });
  await expect(panel.getByRole('alert').filter({ hasText: 'मुख्य काग़ज़ नहीं' })).toBeVisible();
  const make = panel.getByRole('button', { name: 'पीडीएफ बनाएँ' });
  await expect(make).toBeDisabled();
  expect(await describedText(page, make)).toContain('मुख्य काग़ज़');
  await panel.getByLabel(/का मुख्य काग़ज़, पीडीएफ में सहेजा हुआ/).setInputFiles({
    name: 'stay.pdf', mimeType: 'application/pdf', buffer: await buildPdf('charstay'),
  });
  await expect.poll(() => describedText(page, make)).toContain('पहले हर संलग्नक');
  await expect(make).toBeDisabled();
});
