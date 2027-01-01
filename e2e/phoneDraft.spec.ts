// Phone round, piece B, in a real browser at 390 x 844 (port 5432): the Draft stage's reading view, the paragraph
// editor on it and the citation marks in that editor.
//   Item 4: the next-step line's "Read and approve" (41c1e8b25 replaced "Review Facts") takes the reader to the
//           Facts heading with no box focused (keyboard closed); each Outline row is a 48 px button that jumps to
//           its section; the sheet runs edge to edge with 16 px of its own a side and the words stay 17 px. Final
//           design check, item 4: the stack above the draft is one 48 px row (the two-part "Reading | Edit" switch
//           and Outline), the outline opens in a sheet with "View citations" inside it and the note on the layout at
//           its foot, and the first words of the paper start near y = 450. Item 11 on a laptop: the outline starts at
//           the header's left edge on the white card ground and the sheet ends at its right edge; the top row keeps
//           only "Draft the next section" and the next step stands in the header's next line.
//   Item 5: the box grows to its text from six rows to the space above the keyboard; Approve is a quiet outline button
//           while the editor is open and asks to save or cancel first; the notes under the box are 14 px.
//   Item 6: the box lists the citations it holds by their short names. Review 16: a Save that leaves a citation
//           broken or drops one stops, lists the problem and never changes the words itself: \"Keep editing\" selects
//           the broken code, \"Undo my changes to this paragraph\" asks once, then puts the stored words back exactly, and \"Save
//           without <name>\" (only when nothing in the box is broken) saves exactly what the box holds. The draft cites
//           a known authority, so a whole mark of its marked passage saves normally.
//   Final design check, item 2 (phone and laptop): the notes under the box are one 14 px block above Save; Basis of
//           verification has its label on its own line above its list.
// Only the outside world is faked (Google and the relay, see fixtures/flow.ts).
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, PASSAGE, addParty, docMeta, expectNoHorizontalScroll, fakeWorld, openNewDraft, openStep, openTab,
  selectInJudgment, signIn, type World,
} from './fixtures/flow';

// The e2e programme has no DOM types: the one browser function these checks call inside the page, declared here.
declare const getComputedStyle: (el: unknown) => {
  paddingLeft: string; paddingRight: string; fontSize: string; borderLeftWidth: string; backgroundColor: string;
};

const WIDTH = 390;
const HEIGHT = 844;
// A whole citation mark, as the box holds it.
const MARK_PATTERN = /\{\{cite:[A-Za-z0-9_-]+#[A-Za-z0-9_-]+\}\}/;

/** Basis of verification has its label on its own line, above its list. */
const expectBasisLabelAbove = async (sheet: Locator): Promise<void> => {
  const label = sheet.locator('label', { hasText: 'Basis of verification' }).first();
  const select = sheet.getByRole('combobox', { name: 'Basis of verification' }).first();
  const labelBox = await label.boundingBox();
  const selectBox = await select.boundingBox();
  expect(labelBox).not.toBeNull();
  expect(selectBox).not.toBeNull();
  expect((labelBox?.y ?? 0) + (labelBox?.height ?? 0)).toBeLessThanOrEqual((selectBox?.y ?? 0) + 1);
};

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

/** Entry, one interview topic, the send preview and the extracted fact confirmed (as paragraphEdit.spec does). */
const enterMatter = async (page: Page, world: World): Promise<void> => {
  // Both sides named and given their roles: the next-step line then asks to read and approve the drafted Facts
  // (41c1e8b25), instead of asking for the parties first.
  await addParty(page, NAME_A, 'Petitioner');
  await addParty(page, 'Mirel Tandakar', 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Not applicable' }).click();
  await expect(page.getByText(/^Topic 2 of \d+$/)).toBeVisible();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect(sheet).toBeHidden();
  await expect.poll(() => modelCalls(world, 'extract')).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  await expect(facts.getByText('Confirmed').first()).toBeVisible();
};

/** Search, add and open the invented judgment, then mark the passage Facts will cite: a known authority. */
const addAuthority = async (page: Page): Promise<void> => {
  await openTab(page, 'Authorities');
  await page.getByLabel('Search Indian Kanoon').fill('dismissal without notice');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results).toContainText(docMeta.title);
  await results.getByRole('button', { name: 'Add' }).first().click();
  const list = page.getByRole('list', { name: 'Authorities' });
  await list.getByRole('button', { name: 'Open' }).first().click();
  await expect(page.getByRole('region', { name: 'Judgment text' })).toContainText(PASSAGE);
  await selectInJudgment(page, PASSAGE);
  await page.getByRole('button', { name: 'Mark passage' }).click();
  await expect(page.getByRole('list', { name: 'Marked passages' })).toContainText(PASSAGE);
};

/** Facts drafted by the fake model (citing the marked passage), then the reading view. */
const draftFactsAndRead = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).first().click();
  await expect.poll(() => modelCalls(world, 'draft_section')).toBe(1);
  await expect(card).toContainText(NAME_A);
  await page.getByRole('button', { name: 'Reading view' }).click();
};

const focusedIsBox = (page: Page): Promise<boolean> =>
  page.evaluate<boolean>('["TEXTAREA", "INPUT", "SELECT"].includes(document.activeElement?.tagName ?? "")');

test('phone 390x844: reading view, paragraph edit and citation marks (items 4, 5 and 6)', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented phone reading writ');
  await enterMatter(page, world);
  await addAuthority(page);
  await draftFactsAndRead(page, world);
  const sheet = page.getByRole('article', { name: 'Reading view' });
  await expect(sheet).toContainText(NAME_A);

  // ---- Item 4: the sheet edge to edge, 16 px a side, type 17 px ----
  const box = await sheet.boundingBox();
  expect(box?.x).toBe(0);
  expect(box?.width).toBe(WIDTH);
  const sheetStyle = await sheet.evaluate((el) => {
    const s = getComputedStyle(el);
    return { left: s.paddingLeft, right: s.paddingRight };
  });
  expect(sheetStyle).toEqual({ left: '16px', right: '16px' });
  const paraSize = await sheet.locator('.paper-sheet__para').first().evaluate((el) => getComputedStyle(el).fontSize);
  expect(paraSize).toBe('17px');
  await expectNoHorizontalScroll(page, WIDTH, 'the reading view on a phone');

  // ---- Final design check, item 4: one 48 px row above the paper, the note moved out of the way ----
  const bar = page.locator('.paper-sheet__bar');
  await expect(bar).toBeVisible();
  expect(Math.round((await bar.boundingBox())?.height ?? 0)).toBe(48);
  const barButtons = bar.getByRole('button');
  await expect(barButtons).toHaveText(['Reading', 'Edit', 'Outline']);
  for (const height of await barButtons.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) {
    expect(height).toBeGreaterThanOrEqual(48);
  }
  // The note no longer stands above the words; it waits at the foot of the outline sheet (checked there below).
  await expect(page.getByText('Reading view, not the final Word layout')).toHaveCount(0);
  // The first words of the paper (its first section heading) start near y = 450 of the 844 px screen.
  await page.evaluate('window.scrollTo(0, 0)');
  const firstHeading = sheet.locator('.paper-sheet__heading').first();
  const firstHeadingY = (await firstHeading.boundingBox())?.y ?? 0;
  expect(firstHeadingY, 'first words of the draft on the first screen').toBeGreaterThan(400);
  expect(firstHeadingY, 'first words of the draft on the first screen').toBeLessThan(500);

  // ---- Item 4: the next-step line's "Read and approve" (41c1e8b25 replaced Review Facts) lands on Facts, with no
  // box focused ----
  const factsHeading = sheet.getByRole('heading', { name: 'Facts', exact: true });
  const review = page.getByRole('button', { name: 'Read and approve', exact: true });
  await expect(review).toBeVisible();
  expect((await review.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
  await review.click();
  const factsCardHeading = page.locator('section[data-section-key="facts"]')
    .getByRole('heading', { name: 'Facts', exact: true });
  await expect(factsCardHeading).toBeFocused();
  expect(await focusedIsBox(page)).toBe(false);
  await expect(factsCardHeading).toBeInViewport();
  // Back on the paper for the outline and the paragraph editor below.
  await page.getByRole('button', { name: 'Reading view' }).click();
  await expect(sheet).toBeVisible();

  // ---- Item 4: the Outline button opens the outline in a sheet; each row is a 48 px button that jumps ----
  await page.evaluate('window.scrollTo(0, 0)');
  await bar.getByRole('button', { name: 'Outline' }).click();
  const outlineSheet = page.getByRole('dialog', { name: 'Outline' });
  await expect(outlineSheet).toBeVisible();
  const outline = outlineSheet.getByRole('navigation', { name: 'Outline' });
  const rows = outline.getByRole('button');
  expect(await rows.count()).toBeGreaterThan(1);
  for (const height of await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) {
    expect(height).toBeGreaterThanOrEqual(48);
  }
  // Final design check, item 4: "View citations" lives in the sheet, and the note on the layout sits at its foot.
  await expect(outlineSheet.getByRole('button', { name: 'View citations' })).toBeVisible();
  await expect(outlineSheet.locator('.side-sheet__foot')).toHaveText('Reading view, not the final Word layout');
  await expectNoHorizontalScroll(page, WIDTH, 'the reading view with the outline open');
  await outline.getByRole('button', { name: /^Facts/ }).click();
  await expect(outlineSheet).toBeHidden();
  await expect(factsHeading).toBeFocused();
  await expect(factsHeading).toBeInViewport();

  // ---- Item 5: the box grows to its text, Approve is quiet and asks first, notes 14 px ----
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  const editor = sheet.getByRole('textbox', { name: 'Paragraph text' });
  await expect(editor).toBeFocused();
  expect(await editor.evaluate((el) => (el as unknown as { rows: number }).rows)).toBe(6);
  const short = (await editor.boundingBox())?.height ?? 0;
  // Six lines of 17 px type on a 1.6 line: never shorter.
  expect(short).toBeGreaterThanOrEqual(6 * 17 * 1.6);
  await editor.fill(Array.from({ length: 14 }, (_, n) => `Line ${String(n + 1)} of a long paragraph typed on a phone.`).join(' '));
  const grown = (await editor.boundingBox())?.height ?? 0;
  expect(grown).toBeGreaterThan(short);
  const room = await page.evaluate<number>('window.visualViewport ? window.visualViewport.height : window.innerHeight');
  expect(grown).toBeLessThanOrEqual(room);
  const noteSizes = await sheet.locator('.paragraph-editor__note').evaluateAll((els) =>
    els.map((el) => getComputedStyle(el).fontSize));
  expect(noteSizes.length).toBeGreaterThan(0);
  for (const size of noteSizes) expect(size).toBe('14px');

  const approve = sheet.getByRole('button', { name: 'Approve Facts' });
  expect(await approve.getAttribute('class') ?? '').not.toContain('btn-primary');
  await approve.click();
  await expect(sheet.getByRole('alert')).toHaveText('Save or cancel the paragraph you are changing before you approve Facts.');
  await expect(sheet.getByText('Approved', { exact: true })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Go to the paragraph' }).click();
  await expect(editor).toBeFocused();
  await expectNoHorizontalScroll(page, WIDTH, 'the paper with a paragraph open');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await sheet.getByRole('button', { name: 'Discard changes' }).click();
  await expect(editor).toHaveCount(0);
  expect(await sheet.getByRole('button', { name: 'Approve Facts' }).getAttribute('class') ?? '').toContain('btn-primary');

  // ---- Item 6: the citations the box holds are listed; a Save that breaks or drops one stops and asks ----
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  const original = await editor.inputValue();
  // The fake model cited the marked passage of the known authority.
  const MARK = MARK_PATTERN.exec(original)?.[0] ?? '';
  expect(MARK).not.toBe('');
  const cites = sheet.getByRole('list', { name: 'Citations in this paragraph:' });
  await expect(cites.getByRole('listitem')).toHaveCount(1);
  // Final design check, item 2: the notes are one 14 px block under the box and its list, above Save.
  const notes = sheet.locator('[data-editor-notes]');
  await expect(notes).toContainText('Marks of an authority and of a paragraph stay in the text.');
  expect(await notes.evaluate((el) => getComputedStyle(el).fontSize)).toBe('14px');
  expect((await notes.boundingBox())?.y ?? 0).toBeGreaterThan((await editor.boundingBox())?.y ?? 0);
  expect((await notes.boundingBox())?.y ?? 0).toBeLessThan((await sheet.getByRole('button', { name: 'Save' }).boundingBox())?.y ?? 0);
  // Basis of verification: its label on its own line above its list.
  await expectBasisLabelAbove(sheet);
  const choice = sheet.locator('[data-cite-guard]');
  // A cut brace, as a phone cursor leaves it: Save stops, the words stay byte for byte, and there is no Save without.
  const cut = original.replace(MARK, MARK.slice(0, -1));
  await editor.fill(cut);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(choice.getByRole('alert')).toHaveText('Not saved. Check the citations in this paragraph:');
  await expect(choice.getByRole('listitem')).toHaveCount(2);
  await expect(choice).toContainText(`broken citation code “${MARK.slice(0, -1)}”`);
  await expect(editor).toHaveValue(cut);
  await expect(choice.getByRole('button', { name: /^Save without/ })).toHaveCount(0);
  for (const name of ['Keep editing', 'Undo my changes to this paragraph']) {
    expect((await choice.getByRole('button', { name }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await expectNoHorizontalScroll(page, WIDTH, 'the citation check on a phone');
  // Keep editing: the box is focused with the broken code selected, and nothing changed.
  await choice.getByRole('button', { name: 'Keep editing' }).click();
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue(cut);
  const at = cut.indexOf(MARK.slice(0, -1));
  expect(await editor.evaluate((el) => {
    const box = el as unknown as { selectionStart: number; selectionEnd: number };
    return [box.selectionStart, box.selectionEnd];
  })).toEqual([at, at + MARK.length - 1]);
  // Undo my changes: the stored words come back exactly; they need no saving, so Save closes the box.
  await sheet.getByRole('button', { name: 'Save' }).click();
  await choice.getByRole('button', { name: 'Undo my changes to this paragraph' }).click();
  // Review 17: it asks once before the words are replaced; Undo there puts them back.
  const undoAsk = choice.getByRole('group', { name: 'Undo all your changes to this paragraph?' });
  await expect(editor).toHaveValue(cut);
  for (const name of ['Undo', 'Keep editing']) {
    expect((await undoAsk.getByRole('button', { name, exact: true }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await expectNoHorizontalScroll(page, WIDTH, 'the undo question on a phone');
  await undoAsk.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(editor).toHaveValue(original);
  await expect(sheet.locator('[data-cite-undone]')).toHaveText('The paragraph is back as it was saved.');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toHaveCount(0);
  // The mark taken out on purpose: Save stops, then Save without stores exactly the words of the box.
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  const without = original.replace(MARK, '').trim();
  await editor.fill(without);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(choice).toBeVisible();
  await expect(editor).toHaveValue(without);
  const saveWithout = choice.getByRole('button', { name: /^Save without / });
  expect((await saveWithout.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await saveWithout.click();
  await expect(editor).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  await expect(editor).toHaveValue(without);
  await expect(sheet.getByRole('list', { name: 'Citations in this paragraph:' })).toHaveCount(0);
  // A whole mark of the known authority's marked passage saves normally.
  await editor.fill(`${without} ${MARK}`);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  await expect(editor).toHaveValue(`${without} ${MARK}`);
  await expect(cites.getByRole('listitem')).toHaveCount(1);
  await expectNoHorizontalScroll(page, WIDTH, 'the paper after the citation checks');

  // ---- A laptop keeps its sheet as before: 72 px a side and its border; item 11 sets its width and the grid ----
  await editor.press('Escape');
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(() => sheet.evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px');
  expect(await sheet.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe('1px');
  // Final design check, item 2 on a laptop: the stored words in the box, the 14 px notes block above Save, and the
  // Basis label on its own line.
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  await expect(editor).toHaveValue(`${without} ${MARK}`);
  await expect(cites.getByRole('listitem')).toHaveCount(1);
  for (const size of await notes.locator('.paragraph-editor__note').evaluateAll((els) =>
    els.map((el) => getComputedStyle(el).fontSize))) expect(size).toBe('14px');
  expect((await notes.boundingBox())?.y ?? 0).toBeLessThan((await sheet.getByRole('button', { name: 'Save' }).boundingBox())?.y ?? 0);
  await expectBasisLabelAbove(sheet);
  await editor.press('Escape');
  await expect(editor).toHaveCount(0);
  const outlineRail = page.locator('.paper-sheet__outline');
  const [outlineBox, sheetBox, headerBox] = await Promise.all([
    outlineRail.boundingBox(), sheet.boundingBox(), page.locator('.draft-header').boundingBox(),
  ]);
  // 220px minmax(0, 1fr), justify-content start: the rail and the sheet start at the page's left edge, and the
  // sheet's right edge (at most 828 px) meets the header's right edge.
  expect(Math.round(outlineBox?.width ?? 0)).toBe(220);
  expect(Math.abs((outlineBox?.x ?? 0) - (headerBox?.x ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.round(sheetBox?.width ?? 0)).toBe(828);
  expect(Math.round((sheetBox?.x ?? 0) + (sheetBox?.width ?? 0))).toBe(
    Math.round((headerBox?.x ?? 0) + (headerBox?.width ?? 0)));
  // The outline stands on the white card ground.
  expect(await outlineRail.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
  // The one next step lives in the header's next line (41c1e8b25): the paper's top row keeps only "Draft the next
  // section", no Review button, and the Read and approve step stands in the next line above the paper.
  const topRow = sheet.locator('.paper-sheet__top');
  await expect(topRow.getByRole('button', { name: /^Review / })).toHaveCount(0);
  await expect(topRow.getByRole('button')).toHaveCount(1);
  const nextBox = await topRow.getByRole('button', { name: /^Draft the next section/ }).boundingBox();
  expect(nextBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  const nextLineButton = page.locator('.next-line').getByRole('button', { name: 'Read and approve' });
  await expect(nextLineButton).toBeVisible();
  const nextLineBox = await nextLineButton.boundingBox();
  expect(nextLineBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  // No phone row on a laptop: the switch and the note are the laptop's own, above the sheet.
  await expect(page.locator('.paper-sheet__bar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reading view' })).toHaveText('Reading view');
});

// Review 24, Sol 1: on a phone in the Reading view the switch lives in the paper's top row; on a laptop it stands
// above the paper. Crossing the laptop breakpoint with a half focused keeps the focus on the same half, never BODY.
test('the Reading | Edit switch keeps the focus across the laptop breakpoint', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented resize focus writ');
  await enterMatter(page, world);
  await addAuthority(page);
  await draftFactsAndRead(page, world);
  const phoneRow = page.locator('.paper-sheet__bar');
  await phoneRow.getByRole('button', { name: 'Reading view' }).focus();
  await expect(phoneRow.getByRole('button', { name: 'Reading view' })).toBeFocused();
  // Widening past the breakpoint moves the switch above the paper: the Reading half there takes the focus.
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('.paper-sheet__bar')).toHaveCount(0);
  const laptopReading = page.getByRole('button', { name: 'Reading view' });
  await expect(laptopReading).toBeFocused();
  expect(await page.evaluate<string>('document.activeElement ? document.activeElement.tagName : ""')).toBe('BUTTON');
  // Narrowing again puts it back on the phone row's Reading half.
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await expect(page.locator('.paper-sheet__bar').getByRole('button', { name: 'Reading view' })).toBeFocused();
  expect(await page.evaluate<string>('document.activeElement ? document.activeElement.tagName : ""')).toBe('BUTTON');
});

test('on a phone, Back with the More menu of a draft open closes the menu and leaves the draft open', async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: HEIGHT });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented menu Back writ');
  const more = page.getByRole('button', { name: 'More', exact: true });
  const remove = page.getByRole('button', { name: 'Delete this draft' });
  const brief = page.getByRole('tab', { name: 'Brief', exact: true });

  await more.click();
  await expect(remove).toBeVisible();
  await page.goBack();
  await expect(remove).toBeHidden();
  await expect(brief).toHaveAttribute('aria-selected', 'true');

  // The delete question inside the menu goes with the menu: it is asked afresh next time.
  await more.click();
  await remove.click();
  await page.goBack();
  await more.click();
  await expect(remove).toBeVisible();

  // Closed by its own button, the menu leaves no dead step: one Back goes to the drafts list.
  await more.click();
  await expect(remove).toBeHidden();
  await expect(brief).toBeVisible();
  await page.waitForTimeout(200);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Drafts', exact: true })).toBeVisible();
});
