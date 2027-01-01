// Accessibility of the "Filed under" question and its blocking message on the export screen (same helper and rules
// as e2e/a11y.spec.ts): empty, filled, the check row that blocks Download, and the repair path. English at 375 and
// 1280 px and once in Hindi. Only new spec: no existing file is changed.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, addParty, fakeWorld, openStep, openTab, setCaseDetail, signIn, showDrafts, type World,
} from './fixtures/flow';

const FILED_UNDER = 'Section 9 of the Invented Relief Act, 2031';
const MAIN_CASE = 'Writ Petition No. 11 of 2031 between the petitioner and the respondent';
const INTERIM_RELIEF = 'Stay the felling of the invented avenue trees until the writ petition is decided.';
const URGENCY_ANSWER = 'The invented avenue trees are to be cut in the coming week without any notice.';
const WIDTHS = [375, 1280] as const;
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

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const openDraftOfType = async (page: Page, title: string, docType: string): Promise<void> => {
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(title);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByLabel('Document type', { exact: true }).selectOption(docType);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
};

const fillCaseDetails = async (page: Page): Promise<void> => {
  await openStep(page, 'Court and counsel');
  await setCaseDetail(page, 'Court', 'Invented High Court of Qorvath');
  await setCaseDetail(page, 'Bench', 'Invented Bench at Qorvath');
  await page.getByLabel('Case number', { exact: true }).fill('Writ Petition No. 11 of 2031');
  await page.getByLabel('Advocate name', { exact: true }).fill('Adv. L. Wrenfield');
  await page.getByLabel('Advocate enrolment', { exact: true }).fill('ENR-11-11');
  await page.getByLabel('Counsel for', { exact: true }).fill('Petitioner');
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);
  await page.getByLabel('Place', { exact: true }).fill('Invented Qorvath');
  await page.getByLabel('Date', { exact: true }).fill('2031-04-05');
  await page.getByLabel('Date', { exact: true }).blur();
};

const enterFacts = async (page: Page, world: World): Promise<void> => {
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

const openCards = async (page: Page): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
};

const draftSection = async (page: Page, world: World, title: string): Promise<Locator> => {
  const card = page.getByRole('region', { name: title, exact: true });
  await expect(card).toBeVisible();
  const before = modelCalls(world, 'draft_section');
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  // From the second preview of a draft on, the sheet shows the confirm at the top as well as in the foot; the top
  // one is the first in reading order.
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
  await expect(card).toContainText(NAME_A);
  return card;
};

const setBasis = async (card: Locator, label: string): Promise<void> => {
  const select = card.getByRole('combobox', { name: 'Basis of verification' });
  await select.selectOption({ label });
};

const exportScreen = async (page: Page): Promise<{ checks: Locator; section: Locator; plain: Locator; anyway: Locator }> => {
  await openTab(page, 'Export');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  return {
    checks: page.getByRole('list', { name: 'Export checks' }),
    // The checks section itself is always drawn, even when nothing needs fixing and no list stands inside it.
    section: page.locator('section[aria-labelledby="doctype-checks-heading"]'),
    // The one download control: a hard block shows the plain button, and open points on a released paper show "Download anyway".
    plain: page.getByRole('button', { name: 'Download Word file', exact: true }),
    anyway: page.getByRole('button', { name: 'Download anyway', exact: true }),
  };
};

/** Reaches the Questions step with Filed under empty and the two other panel questions answered. */
const answerInterview = async (page: Page): Promise<void> => {
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  const topics = page.getByRole('navigation', { name: 'Topics' });
  if (await topics.isVisible()) {
    await topics.getByRole('button', { name: 'Urgency' }).click();
  } else {
    // The phone interview asks one topic at a time; the full form shows every topic's own box.
    await page.getByRole('button', { name: 'Show full form' }).click();
  }
  // Both layouts put this paper's own question above the box.
  const urgency = page.getByLabel('Why is the interim relief urgent?');
  await urgency.fill(URGENCY_ANSWER);
  const panel = page.getByRole('region', { name: 'Questions this document type asks' });
  await panel.getByLabel('In which pending case is this application filed?').fill(MAIN_CASE);
  await panel.getByLabel('What interim relief is sought?').fill(INTERIM_RELIEF);
  await expect(panel.getByLabel('Filed under (section, order or rule, and the Act)')).toHaveValue('');
};

/** Drafts the two narrative sections and the affidavit, clears verification, and leaves Filed under blocking. */
const reachBlockedExport = async (page: Page, world: World): Promise<void> => {
  await addParty(page, NAME_A, 'Petitioner', { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' });
  await addParty(page, NAME_B, 'Respondent');
  await fillCaseDetails(page);
  await answerInterview(page);
  await enterFacts(page, world);
  await openCards(page);
  await setBasis(await draftSection(page, world, 'Application'), 'Personal knowledge');
  await draftSection(page, world, 'Prayer');
  await draftSection(page, world, 'Affidavit in support');
  await openCards(page);
  await setBasis(page.getByRole('region', { name: 'Affidavit in support', exact: true }), 'Personal knowledge');
};

for (const width of WIDTHS) {
  test(`Filed under: empty, filled, and its blocking message on export (${width}px)`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 860 });
    const world = await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openDraftOfType(page, `Invented a11y filed under ${width}`, 'interim_relief_application');

    await addParty(page, NAME_A, 'Petitioner', { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' });
    await addParty(page, NAME_B, 'Respondent');
    await fillCaseDetails(page);
    await answerInterview(page);

    const panel = page.getByRole('region', { name: 'Questions this document type asks' });
    const field = panel.getByLabel('Filed under (section, order or rule, and the Act)');
    await expect(field).toHaveValue('');
    await expect(field).not.toHaveAttribute('aria-invalid', 'true');
    await expect(panel.getByRole('alert')).toHaveCount(0);
    await expectNamedControls(page, 'Interim questions', panel);

    // Keyboard reach and visible focus on the question, and the next Tab lands on a visible focus target.
    await field.focus();
    await expectVisibleFocus(page, 'Filed under: empty field');
    await page.keyboard.press('Tab');
    await expectVisibleFocus(page, 'Filed under: next control');

    // Filled: the value is kept when the advocate leaves the step and comes back.
    await field.fill(FILED_UNDER);
    await expect(field).toHaveValue(FILED_UNDER);
    await openStep(page, 'Court and counsel');
    await openStep(page, 'Questions about the case');
    await expect(page.getByLabel('Filed under (section, order or rule, and the Act)')).toHaveValue(FILED_UNDER);
    // Clear it again so the export screen blocks on it.
    await page.getByLabel('Filed under (section, order or rule, and the Act)').fill('');
    await expect(page.getByLabel('Filed under (section, order or rule, and the Act)')).toHaveValue('');

    await enterFacts(page, world);
    await openCards(page);
    await setBasis(await draftSection(page, world, 'Application'), 'Personal knowledge');
    await draftSection(page, world, 'Prayer');
    await draftSection(page, world, 'Affidavit in support');
    await openCards(page);
    await setBasis(page.getByRole('region', { name: 'Affidavit in support', exact: true }), 'Personal knowledge');

    // The blocking message on the export screen names the field and its Blocked state as a word.
    let screen = await exportScreen(page);
    await expect(screen.plain).toBeDisabled();
    await expect(screen.anyway).toHaveCount(0);
    const blockedRow = screen.checks.locator(':scope > li').filter({ hasText: 'Filed under' });
    await expect(blockedRow).toBeVisible();
    await expect(blockedRow.locator('.export-check-status')).toHaveText('Blocked');
    await expect(blockedRow).toContainText('Enter it in Filed under');
    await expect(screen.checks).not.toContainText('its verification is empty');
    if (width === 375) await expectReflowAt200(page, 'Filed under export');

    // Answer it on the Brief: the block clears, Download is enabled and focus stays reachable.
    await page.getByRole('tab', { name: 'Brief', exact: true }).click();
    await openStep(page, 'Questions about the case');
    const again = page.getByLabel('Filed under (section, order or rule, and the Act)');
    await again.fill(FILED_UNDER);
    await expect(again).toHaveValue(FILED_UNDER);
    screen = await exportScreen(page);
    await expect(screen.section).not.toContainText('Blocked');
    // The drafted sections are not approved yet, so the paper still stands open: the deliberate "Download anyway".
    await expect(screen.plain).toHaveCount(0);
    await expect(screen.anyway).toBeEnabled();
    await screen.anyway.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expectVisibleFocus(page, 'Filed under cleared: Download');
  });
}

test('Filed under in Hindi: empty, filled and the blocking message on export (1280px)', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented a11y filed under hindi';
  await openDraftOfType(page, title, 'interim_relief_application');
  await reachBlockedExport(page, world);
  await switchUiHindi(page);
  await page.getByRole('navigation', { name: /^(Main|मुख्य)$/ }).getByRole('button', { name: 'मसौदे', exact: true }).click();
  await page.getByRole('button', { name: title }).click();
  // A draft reopens on the stage it was left on.
  await expect(page.getByRole('tab', { name: 'मसौदा', exact: true })).toHaveAttribute('aria-selected', 'true');

  // The blocking row on the export screen, in Hindi, says the status as a word.
  await page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'निर्यात', exact: true })).toBeVisible();
  const checks = page.getByRole('list', { name: 'निर्यात की जाँचें' });
  const blockedRow = checks.locator(':scope > li').filter({ hasText: 'किसके अंतर्गत दायर' });
  await expect(blockedRow).toBeVisible();
  await expect(blockedRow.locator('.export-check-status')).toHaveText('रुका हुआ');

  // The empty question, its label and focus in Hindi.
  await page.getByRole('tab', { name: 'सार', exact: true }).click();
  const rail = page.getByRole('navigation', { name: 'सार के चरण' });
  await expect(rail).toBeVisible();
  await rail.getByRole('button', { name: /^\s*मामले के प्रश्न/ }).click();
  await expect(page.getByRole('heading', { name: /^\s*मामले के प्रश्न/ }).first()).toBeVisible();
  const panel = page.getByRole('region', { name: 'इस दस्तावेज़ के प्रकार के प्रश्न' });
  const field = panel.getByLabel('किस धारा, आदेश या नियम और अधिनियम के अंतर्गत दायर');
  await expect(field).toHaveValue('');
  await expectNamedControls(page, 'Interim questions Hindi', panel);
  await field.focus();
  await expectVisibleFocus(page, 'Filed under Hindi: empty field');
  await field.fill(FILED_UNDER);
  await expect(field).toHaveValue(FILED_UNDER);

  // Filled: the block clears and Download is enabled.
  await page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true }).click();
  await expect(page.locator('section[aria-labelledby="doctype-checks-heading"]')).not.toContainText('रुका हुआ');
  await expect(page.getByRole('tab', { name: 'जाँच और डाउनलोड', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button').filter({ hasText: /डाउनलोड/ }).first()).toBeVisible();
});

for (const width of [1280, 375] as const) {
  test(`the blocked Filed under row offers a keyboard route to its field (${width}px)`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 860 });
    const world = await fakeWorld(page);
    await page.goto('/');
    await signIn(page);
    await openDraftOfType(page, `Invented a11y filed under repair ${width}`, 'interim_relief_application');
    await reachBlockedExport(page, world);
    const screen = await exportScreen(page);
    const blockedRow = screen.checks.locator(':scope > li').filter({ hasText: 'Filed under' });
    await expect(blockedRow).toBeVisible();
    const repair = blockedRow.getByRole('button', { name: 'Fix this in Brief' });
    await expect(repair).toBeVisible();
    await repair.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
    // Finding 3 (review 2): the repair lands the keyboard in the answer box, not on the step heading, on a
    // laptop and a phone (the phone fold opens with the box focused too).
    const field = page.getByLabel('Filed under (section, order or rule, and the Act)');
    await expect(field).toBeFocused();
    await expect(field).toBeVisible();
  });
}
