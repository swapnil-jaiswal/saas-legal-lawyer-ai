// Pictures for the PDF guide and the tutorial video: one invented writ petition walked on the real screens, from
// sign-in to the backup, at a laptop size, with a picture saved at each screen. Only the outside world is faked
// (fixtures/flow.ts): Google, the relay and every other off-origin request. The app, its store, masking, sections,
// gate, builder and .docx writer are the real ones. Every name and sentence is invented, and the only email is
// advocate@example.com. No admin screen is walked.
//
// Run only on demand, never in CI: the spec skips itself unless GUIDE_PICTURES names the folder to write into, under
// docs/guide/pictures. The pictures are not committed (.gitignore names that folder).
//
//   GUIDE_PICTURES=first-run npx playwright test e2e/guide-pictures.spec.ts --trace off --workers=1
import { mkdir, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, PASSAGE, docMeta, fakeWorld, openStep, openTab, selectInJudgment, setCaseDetail, signIn,
  type World,
} from './fixtures/flow';

const FOLDER = (process.env.GUIDE_PICTURES ?? '').trim();
const SHOTS = FOLDER === '' ? '' : resolve(process.cwd(), 'docs', 'guide', 'pictures', FOLDER);
const TITLE = 'Invented first petition guide pictures';
const ORDER = 'The invented authority passed the impugned order on 3 March 2026.';
const PASSWORD = ['invented', 'pass', 'word'].join('-');
const PICTURES = [
  '01-sign-in', '02-dates-due', '03-new-draft', '04-new-draft-more-choices', '05-brief-overview',
  '06-order-and-facts', '07-party-sheet', '08-parties', '09-questions', '10-masked-text', '11-facts',
  '12-draft-sections', '13-draft-approved', '14-revise-section', '15-authorities-search', '16-marked-passage',
  '17-citation-checks', '18-check-and-download', '19-drafts-list', '20-tracker', '21-week', '22-settings', '23-backup',
];

test.skip(FOLDER === '', 'set GUIDE_PICTURES to a folder name under docs/guide/pictures to take the guide pictures');
test.skip(FOLDER !== '' && !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(FOLDER), 'GUIDE_PICTURES is one folder name');
test.use({ deviceScaleFactor: 2 });

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** One picture of the screen as it stands, into the folder named by GUIDE_PICTURES. */
const shot = async (page: Page, name: string): Promise<void> => {
  await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled' });
};

/** Scrolls the screen so this element sits just under the sticky header and tabs. */
const showUnderHeader = async (locator: Locator): Promise<void> => {
  await locator.evaluate((el: unknown) => {
    const here = globalThis as unknown as { scrollBy(x: number, y: number): void };
    (el as { scrollIntoView(o: { block: string }): void }).scrollIntoView({ block: 'start' });
    here.scrollBy(0, -200);
  });
};

/** Scrolls the screen so this element sits in the middle of the frame, then moves the screen by `by`. */
const showInMiddle = async (locator: Locator, by = 0): Promise<void> => {
  await locator.evaluate((el: unknown, move: number) => {
    const here = globalThis as unknown as { scrollBy(x: number, y: number): void };
    (el as { scrollIntoView(o: { block: string }): void }).scrollIntoView({ block: 'center' });
    if (move !== 0) here.scrollBy(0, move);
  }, by);
};

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };

/** Waits until the element is on screen and not covered by the sticky header or tabs. */
const expectOnScreen = async (locator: Locator): Promise<void> => {
  await expect(locator).toBeVisible();
  await expect.poll(() => locator.evaluate((el: unknown): boolean => {
    const here = globalThis as unknown as { innerHeight: number; document: { elementFromPoint(x: number, y: number): unknown } };
    const node = el as { getBoundingClientRect(): Box; contains(other: unknown): boolean };
    const r = node.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    if (r.top < 0 || r.bottom > here.innerHeight) return false;
    const hit = here.document.elementFromPoint(r.left + Math.min(r.width / 2, 60), r.top + Math.min(r.height / 2, 10));
    const holder = hit as { contains?(other: unknown): boolean } | null;
    return hit !== null && (hit === node || node.contains(hit) || holder?.contains?.(node) === true);
  })).toBe(true);
};

/** Opens the cards of the Draft stage. */
const openCards = async (page: Page): Promise<void> => {
  const edit = page.getByRole('button', { name: 'Edit sections', exact: true });
  await expect(edit).toBeVisible();
  await edit.click();
  await expect(edit).toHaveAttribute('aria-pressed', 'true');
};

/** One section card, drafted and sent with the fake model's answer. */
const draftSection = async (page: Page, world: World, title: string): Promise<void> => {
  const card = page.getByRole('region', { name: title, exact: true });
  const before = modelCalls(world, 'draft_section');
  await card.getByRole('button', { name: `Draft this section ${title}`, exact: true }).click();
  await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
  await expect(card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible({ timeout: 15_000 });
};

/** One paragraph of a card that asks for a basis gets Personal knowledge. */
const setBasis = async (page: Page, title: string): Promise<void> => {
  const card = page.getByRole('region', { name: title, exact: true });
  const select = card.getByRole('combobox', { name: 'Basis of verification' }).first();
  await expect(select).toBeVisible();
  await select.selectOption({ label: 'Personal knowledge' });
  await expect(select).toHaveValue('personal_knowledge');
};

test('the invented case, one picture at each screen', async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir(SHOTS, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  const world = await fakeWorld(page);

  // Sign in.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to Arzi', exact: true })).toBeVisible();
  await shot(page, '01-sign-in');
  await signIn(page);

  // Dates due, the view the app opens on.
  await expect(page.getByRole('heading', { name: 'Dates due', exact: true })).toBeVisible();
  await shot(page, '02-dates-due');

  // Drafts: the new-draft form, filled in.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByRole('textbox', { name: 'Case title', exact: true }).fill(TITLE);
  await expect(page.getByRole('group', { name: 'Document type' })).toBeVisible();
  await shot(page, '03-new-draft');
  await page.getByRole('button', { name: 'More choices', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Paper size' })).toBeVisible();
  await shot(page, '04-new-draft-more-choices');
  await page.getByRole('button', { name: 'Create and open draft', exact: true }).click();

  // Brief: Overview and the steps of the rail.
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
  await shot(page, '05-brief-overview');

  // The order and the facts.
  await openStep(page, 'The order and the facts');
  await expect(page.getByText('Impugned order', { exact: true })).toBeVisible();
  await page.getByLabel('Impugned order').fill(ORDER);
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await showInMiddle(page.getByLabel('Impugned order'), 120);
  await expectOnScreen(page.getByText('Impugned order', { exact: true }));
  await expectOnScreen(page.getByLabel('Impugned order'));
  await expectOnScreen(page.getByLabel('Bare facts'));
  await shot(page, '06-order-and-facts');

  // Parties: the side sheet with a name and another spelling, then the list.
  await openStep(page, 'Parties');
  const foundA = page.getByRole('group', { name: `Role of ${NAME_A}` });
  await expect(foundA).toBeVisible();
  await foundA.getByRole('button', { name: 'Petitioner', exact: true }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const partySheet = page.getByRole('dialog');
  await expect(partySheet).toBeVisible();
  await partySheet.getByRole('button', { name: 'Address and other details', exact: true }).click();
  await expect(partySheet.getByText('Other spellings of this name', { exact: true })).toBeVisible();
  await partySheet.getByRole('button', { name: 'Add another spelling', exact: true }).click();
  await partySheet.getByLabel('Other spellings of this name').fill('Z. Quillfeather');
  await partySheet.getByLabel('Age', { exact: true }).fill('42');
  await partySheet.getByLabel('Parentage (for example son of ...)', { exact: true }).fill('son of Invented Elder');
  await partySheet.getByLabel('Address', { exact: true }).fill('1 Invented Lane, Invented Town');
  await shot(page, '07-party-sheet');
  await partySheet.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(partySheet).toBeHidden();
  const foundB = page.getByRole('group', { name: `Role of ${NAME_B}` });
  await expect(foundB).toBeVisible();
  await foundB.getByRole('button', { name: 'Respondent', exact: true }).click();
  await expect(page.getByText(NAME_B, { exact: true })).toBeVisible();
  await shot(page, '08-parties');

  // The interview.
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview', exact: true })).toBeVisible();
  await page.getByLabel('Where did the events in this case take place?').fill('The events took place in the invented city.');
  await shot(page, '09-questions');

  // The masked text that is sent.
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent', exact: true })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: 'Masked text', exact: true })).toBeVisible();
  await shot(page, '10-masked-text');
  await sheet.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);

  // The facts extracted from the order.
  await openStep(page, 'Check facts and dates');
  const factsList = page.getByRole('list', { name: 'Facts', exact: true });
  await expect(factsList.getByRole('button', { name: 'Confirm this fact', exact: true })).toBeVisible();
  await factsList.getByRole('button', { name: 'Confirm this fact', exact: true }).click();
  await expect(factsList.getByText('Confirmed', { exact: true }).first()).toBeVisible();
  await shot(page, '11-facts');

  // Court and counsel: the court and the bench the paper prints.
  await openStep(page, 'Court and counsel');
  await expect(page.getByRole('heading', { name: /^Court and counsel/ }).first()).toBeVisible();
  await setCaseDetail(page, 'Deponent', 'Zorvan Quillfeather');
  await setCaseDetail(page, 'Place', 'Invented Town');
  await setCaseDetail(page, 'Date', '2 December 2026');
  await setCaseDetail(page, 'Bench', 'Invented Bench');
  await setCaseDetail(page, 'Court', 'Invented High Court');

  // Draft: the reading view, then the section cards.
  await openTab(page, 'Draft');
  await expect(page.getByRole('button', { name: 'Reading view', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await openCards(page);
  await page.getByRole('tablist', { name: 'Document' }).getByRole('tab', { name: 'Petition', exact: true }).click();
  await shot(page, '12-draft-sections');
  await draftSection(page, world, 'Synopsis');
  await draftSection(page, world, 'Facts');
  await setBasis(page, 'Facts');
  await draftSection(page, world, 'Grounds');
  await draftSection(page, world, 'Prayer');
  await draftSection(page, world, 'Affidavit');
  await setBasis(page, 'Affidavit');
  await draftSection(page, world, 'Verification');
  await setBasis(page, 'Verification');
  const synopsis = page.getByRole('region', { name: 'Synopsis', exact: true });
  const approveSynopsis = synopsis.getByRole('button', { name: 'Approve', exact: true });
  await showInMiddle(approveSynopsis);
  await expect(approveSynopsis).toBeInViewport();
  await shot(page, '13-draft-approved');
  await synopsis.getByLabel('Tell Arzi what to change').fill('Make the sentence shorter.');
  const revisionsBefore = modelCalls(world, 'revise_section');
  await synopsis.getByRole('button', { name: 'Redraft', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  await expect.poll(() => modelCalls(world, 'revise_section')).toBe(revisionsBefore + 1);
  await expect(synopsis.getByRole('button', { name: 'Earlier versions', exact: true })).toBeVisible();
  await showUnderHeader(synopsis.getByLabel('Tell Arzi what to change'));
  await expect(synopsis.getByLabel('Tell Arzi what to change')).toBeInViewport();
  await expect(synopsis.getByRole('button', { name: 'Earlier versions', exact: true })).toBeInViewport();
  await shot(page, '14-revise-section');

  // Authorities: search, the judgment, the passage marked.
  await openTab(page, 'Authorities');
  await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results).toContainText(docMeta.title);
  await shot(page, '15-authorities-search');
  await results.getByRole('button', { name: 'Add', exact: true }).first().click();
  const authorities = page.getByRole('list', { name: 'Authorities' });
  await expect(authorities).toContainText(docMeta.title);
  await authorities.getByRole('button', { name: 'Open', exact: true }).first().click();
  await expect(page.getByRole('region', { name: 'Judgment text' })).toContainText(PASSAGE);
  await selectInJudgment(page, PASSAGE);
  await page.getByRole('button', { name: 'Mark passage', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Marked passages' })).toContainText(PASSAGE);
  await shot(page, '16-marked-passage');

  // Redraft Grounds so the paragraph carries the citation, then check the citations.
  await openTab(page, 'Draft');
  await openCards(page);
  await page.getByRole('tablist', { name: 'Document' }).getByRole('tab', { name: 'Petition', exact: true }).click();
  const grounds = page.getByRole('region', { name: 'Grounds', exact: true });
  await grounds.getByLabel('Tell Arzi what to change').fill('Repeat the point plainly.');
  const groundRevisions = modelCalls(world, 'revise_section');
  await grounds.getByRole('button', { name: 'Redraft', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm and send', exact: true }).click();
  await expect.poll(() => modelCalls(world, 'revise_section')).toBe(groundRevisions + 1);
  await openTab(page, 'Authorities');
  await page.getByRole('button', { name: 'Check citations', exact: true }).click();
  const checks = page.getByRole('list', { name: 'Citation checks' });
  await expect(checks.getByRole('listitem')).toHaveCount(1);
  await checks.getByRole('listitem').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Citation checks' })).toContainText('1 citation confirmed by you');
  await shot(page, '17-citation-checks');

  // Check and download.
  await openTab(page, 'Check and download');
  const verdict = page.locator('.check-verdict').first();
  await expect(verdict).toBeVisible();
  await expect(verdict).toContainText('Ready to download.');
  const beforeFile = page.getByRole('heading', { name: 'Before the file is written', exact: true });
  await expect(beforeFile).toBeVisible();
  await showUnderHeader(beforeFile);
  await expectOnScreen(beforeFile);
  await shot(page, '18-check-and-download');

  // The Drafts list with a draft in it, the tracker and the week.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Drafts', exact: true }).click();
  await expect(page.getByRole('button', { name: TITLE })).toBeVisible();
  await shot(page, '19-drafts-list');
  const tracker = page.getByRole('button', { name: 'Tracker', exact: true });
  await expect(tracker).toBeVisible();
  await tracker.click();
  await expect(page.locator('table').first()).toBeVisible();
  await shot(page, '20-tracker');
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByText(/^Week of /).first()).toBeVisible();
  await shot(page, '21-week');

  // Settings: the usage meter and the language settings.
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await shot(page, '22-settings');

  // Backup: the export form, filled in with an invented password.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Backup', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Export a backup', exact: true })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
  await shot(page, '23-backup');

  expect(world.escaped, 'no real network').toEqual([]);
  const written = (await readdir(SHOTS)).filter((name) => name.endsWith('.png'));
  expect(written.sort(), 'every picture is written').toEqual(PICTURES.map((name) => `${name}.png`).sort());
});
