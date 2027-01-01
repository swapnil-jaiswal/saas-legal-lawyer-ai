// End-to-end stage 4 and 5 flow (P5-E2E-FLOW) at 375 and 1280 px. Only the outside world is faked (see
// fixtures/flow.ts): Google, the relay and the browser's save, which Playwright catches as a download. The app's own
// store, masking, numbering, gate, document builder, .docx writer and ZIP reader are the real ones.
// Steps: sign in, new draft, paste, interview, preview, draft a section, add and confirm an authority, export,
// download, unzip, and prove that names stay local.
// Export screen labels come from the real ExportPanel: heading "Export", select "Document" and "Paper size", list
// "Export checks" with the words Pass / Warning / Blocked, buttons "Back up first" and "Download". The tab itself
// is "Export" in the workspace tab list (P4-WEB-WIRING).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { messageFor } from '../packages/core/src/messages';
import {
  BARE_FACTS, NAME_A, NAME_B, NAME_PARTS, PASSAGE, docMeta, expectNoHorizontalScroll, expectNoNameSent,
  fakeWorld, fillRequiredSections, openNewDraft, openStep, openTab, readDocxPart, reopenDraft, selectInJudgment,
  setCaseDetail, setStoredTemplateId, signIn, wordText, type World,
} from './fixtures/flow';

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** Add a party with its role chosen: a party left without a role holds the export gate (piece K3). */
const addPartyWithRole = async (page: Page, name: string, role: 'Petitioner' | 'Respondent',
  particulars?: { age: string; parentage: string; address: string }): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  if (particulars !== undefined) {
    const more = sheet.getByRole('button', { name: 'Address and other details' });
    if (await more.getAttribute('aria-expanded') === 'false') await more.click();
    await sheet.getByLabel('Age', { exact: true }).fill(particulars.age);
    await sheet.getByLabel('Parentage (for example son of ...)', { exact: true }).fill(particulars.parentage);
    await sheet.getByLabel('Address', { exact: true }).fill(particulars.address);
  }
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

/** Entry, interview, preview and extraction; the extracted fact is confirmed so a section can stand on it. */
const enterMatter = async (page: Page, world: World, width: number): Promise<void> => {
  await addPartyWithRole(page, NAME_A, 'Petitioner', { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' });
  await addPartyWithRole(page, NAME_B, 'Respondent');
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
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);

  // The interview: one topic answered as not applicable, which shows the next topic.
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  if (width >= 1024) {
    // One topic per screen on a laptop: the two answer buttons and the topic row.
    await page.getByRole('button', { name: 'Not applicable' }).click();
    await expect(page.getByRole('navigation', { name: 'Topics' })
      .getByRole('button', { name: 'Maintainability and alternative remedy' })).toHaveAttribute('aria-current', 'true');
  } else {
    await page.getByRole('checkbox', { name: 'Not applicable' }).click();
    await expect(page.getByText(/^Topic 2 of \d+$/)).toBeVisible();
  }
  await expectNoHorizontalScroll(page, width, 'Entry');

  // Send opens the confirmation sheet first; nothing reaches the model until the advocate confirms.
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  expect(modelCalls(world, 'extract')).toBe(0);
  await expectNoHorizontalScroll(page, width, 'Preview');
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

/** Search, add, open the judgment and mark the passage the section will cite. */
const addAuthority = async (page: Page, width: number): Promise<void> => {
  await openTab(page, 'Authorities');
  await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results).toContainText(docMeta.title);
  await results.getByRole('button', { name: 'Add' }).first().click();
  const list = page.getByRole('list', { name: 'Authorities' });
  await expect(list).toContainText(docMeta.title);
  await list.getByRole('button', { name: 'Open' }).first().click();
  await expect(page.getByRole('region', { name: 'Judgment text' })).toContainText(PASSAGE);
  await selectInJudgment(page, PASSAGE);
  await page.getByRole('button', { name: 'Mark passage' }).click();
  await expect(page.getByRole('list', { name: 'Marked passages' })).toContainText(PASSAGE);
  await expectNoHorizontalScroll(page, width, 'Authorities');
};

/** The Facts section of the petition, drafted by the fake model from the confirmed fact and the marked passage. */
const draftFacts = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  // Generate makes the preview first: the exact masked body, byte for byte, and nothing is sent until the
  // advocate presses Confirm and send on it.
  expect(modelCalls(world, 'draft_section')).toBe(0);
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
  // The answer came back masked; the card shows the real names again, in the browser only.
  await expect(card).toContainText(NAME_A);
  await expect(card).toContainText(NAME_B);
};

const checkCitations = async (page: Page): Promise<void> => {
  await openTab(page, 'Authorities');
  await page.getByRole('button', { name: 'Check citations' }).click();
  const checks = page.getByRole('list', { name: 'Citation checks' });
  await expect(checks.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('region', { name: 'Citation checks' })).toContainText('Download blocked');
};

const exportScreen = async (page: Page) => {
  await openTab(page, 'Export');
  await expect(page.getByRole('heading', { name: 'Export', exact: true })).toBeVisible();
  return {
    // On the shorter screen the blocked items stand in the verdict, one line each, before any list is opened.
    checks: page.locator('.check-verdict'),
    // A hard block shows the plain button; open points on a released paper show "Download anyway".
    plain: page.getByRole('button', { name: 'Download Word file', exact: true }),
    anyway: page.getByRole('button', { name: 'Download anyway', exact: true }),
  };
};

/** The deliberate download while open points stand: "Download anyway" asks once, then writes the file. */
const clickDownload = async (page: Page, button: Locator): Promise<void> => {
  await button.click();
  const ask = page.getByRole('region', { name: 'Download anyway?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Yes, download anyway' }).click();
};

const downloadBytes = async (page: Page, click: () => Promise<void>): Promise<{ name: string; bytes: Uint8Array }> => {
  const [download] = await Promise.all([page.waitForEvent('download'), click()]);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return { name: download.suggestedFilename(), bytes: new Uint8Array(Buffer.concat(chunks)) };
};

for (const width of [375, 1280]) {
  test(`full flow: paste to downloaded .docx, names stay local (${width}px)`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 860 });
    const world = await fakeWorld(page);
    let downloads = 0;
    page.on('download', () => { downloads += 1; });

    await page.goto('/');
    await signIn(page);
    const title = `Invented full flow writ ${width}`;
    await openNewDraft(page, title);
    await enterMatter(page, world, width);
    await addAuthority(page, width);
    await draftFacts(page, world);
    await checkCitations(page);
    // A new draft stops while a required section is empty; give the empty required sections text, then reopen it.
    // The drafted Facts section already holds text, so it keeps its unapproved state.
    await fillRequiredSections(page, title);

    // A blocked citation gate: the export screen says so in words, Download is disabled and nothing is saved.
    let screen = await exportScreen(page);
    await expect(screen.checks).toContainText('Blocked');
    await expect(screen.plain).toBeDisabled();
    await expect(screen.anyway).toHaveCount(0);
    await screen.plain.click({ force: true }).catch(() => undefined);
    await page.waitForTimeout(300);
    expect(downloads, 'no download while the gate blocks').toBe(0);
    await expectNoHorizontalScroll(page, width, 'Export');

    // Confirm the citation against the marked passage; the gate opens.
    await openTab(page, 'Authorities');
    await page.getByRole('list', { name: 'Citation checks' }).getByRole('button', { name: 'Confirm' }).click();
    // Only the advocate has confirmed it, so the panel says so and never says that the checks passed.
    await expect(page.getByRole('region', { name: 'Citation checks' })).toContainText('1 citation confirmed by you');
    await expect(page.getByRole('region', { name: 'Citation checks' })).not.toContainText('Citation checks passed');

    screen = await exportScreen(page);
    // The drafted Facts section is not approved yet, so the paper still stands open: the deliberate "Download anyway".
    await expect(screen.plain).toHaveCount(0);
    await expect(screen.anyway).toBeEnabled();
    const relayBefore = world.sent.length;
    const meBefore = world.meCalls();
    const file = await downloadBytes(page, () => clickDownload(page, screen.anyway));
    expect(downloads).toBe(1);
    expect(file.name).toMatch(/\.docx$/);
    for (const n of NAME_PARTS) expect(file.name, 'the file name carries no client name').not.toContain(n);
    // The export never calls the relay.
    expect(world.sent.length).toBe(relayBefore);
    expect(world.meCalls()).toBe(meBefore);

    // The bytes open with the app's own ZIP reader and hold a complete Word package with the real names.
    expect(Array.from(file.bytes.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const types = await readDocxPart(file.bytes, '[Content_Types].xml');
    expect(types, '[Content_Types].xml').not.toBeNull();
    expect(await readDocxPart(file.bytes, '_rels/.rels'), '_rels/.rels').not.toBeNull();
    const xml = await readDocxPart(file.bytes, 'word/document.xml');
    expect(xml, 'word/document.xml').not.toBeNull();
    const text = wordText(xml ?? '');
    expect(text).toContain(NAME_A);
    expect(text).toContain(NAME_B);
    // No marker or mask token survives into the file.
    expect(text).not.toMatch(/\{\{\s*(cite|para)\s*:/);
    expect(text).not.toMatch(/\[\[PARTY_\d+\]\]/);

    // Names never left the browser: no /v1/model or /v1/ik body holds either name, and nothing else escaped.
    expect(world.sent.some((s) => s.path === '/v1/model')).toBe(true);
    expect(world.sent.some((s) => s.path.startsWith('/v1/ik/'))).toBe(true);
    expectNoNameSent(world);
    expect(world.escaped, 'no real network').toEqual([]);
  });
}

test('a draft whose templateId is unknown exports with the fallback warning', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  const title = 'Invented fallback writ';
  await openNewDraft(page, title);
  await enterMatter(page, world, 1280);
  await addAuthority(page, 1280);
  await draftFacts(page, world);
  await checkCitations(page);
  await page.getByRole('list', { name: 'Citation checks' }).getByRole('button', { name: 'Confirm' }).click();
  // Only the advocate has confirmed it, so the panel says so and never says that the checks passed.
  await expect(page.getByRole('region', { name: 'Citation checks' })).toContainText('1 citation confirmed by you');
  await expect(page.getByRole('region', { name: 'Citation checks' })).not.toContainText('Citation checks passed');
  // A new draft stops while a required section is empty; give the empty required sections text, then reopen it.
  // The drafted Facts section already holds text, so it keeps its unapproved state.
  await fillRequiredSections(page, title);
  await page.getByRole('button', { name: 'Back to drafts' }).click();

  // The stored draft now names a template this build does not have, as a copy from elsewhere would.
  await setStoredTemplateId(page, title, ['invented', 'missing', 'template'].join('-'));
  await page.reload();
  await signIn(page);
  // The Drafts row resumes the stage the draft was left on: Authorities, where its citations were checked.
  await reopenDraft(page, title, 'Authorities');
  // The judgment text lives in memory only, so the Authorities tab fetches it again before the export.
  await openTab(page, 'Authorities');
  // Only the advocate has confirmed it, so the panel says so and never says that the checks passed.
  await expect(page.getByRole('region', { name: 'Citation checks' })).toContainText('1 citation confirmed by you');
  await expect(page.getByRole('region', { name: 'Citation checks' })).not.toContainText('Citation checks passed');

  const screen = await exportScreen(page);
  // A fallback is a warning, never a block. The drafted Facts section is unapproved, so "Download anyway" asks once.
  await expect(screen.anyway).toBeEnabled();
  const file = await downloadBytes(page, () => clickDownload(page, screen.anyway));
  await expect(page.getByRole('status').filter({ hasText: messageFor('template_fallback') })).toBeVisible();
  const xml = await readDocxPart(file.bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  expect(wordText(xml ?? '')).toContain(NAME_A);
  expectNoNameSent(world);
  expect(world.escaped).toEqual([]);
});
