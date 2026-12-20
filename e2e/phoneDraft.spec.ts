// Phone round, piece B, in a real browser at 390 x 844 (port 5432): the Draft stage's reading view, the paragraph
// editor on it and the citation marks in that editor.
//   Item 4: \"Review Facts\" takes the reader to the first section awaiting approval with no box focused (keyboard
//           closed); each Outline row is a 48 px button that jumps to its section; the sheet runs edge to edge with
//           16 px of its own a side and the words stay 17 px. Final design check, item 4: the stack above the draft
//           is one 48 px row (the two-part \"Reading | Edit\" switch and Outline), the outline opens in a sheet with
//           \"View citations\" inside it and the note on the layout at its foot, and the first words of the paper
//           start near y = 450. Item 11 on a laptop: the outline starts at the header's left edge on the white card
//           ground and the sheet ends at its right edge, \"Review\" and \"Draft the next section\" in one row 8 px apart.
//   Item 5: the box grows to its text from six rows to the space above the keyboard; Approve is a quiet outline button
//           while the editor is open and asks to save or cancel first; the notes under the box are 14 px.
//   Item 6: the box lists the citations it holds by their short names. Review 16: a Save that leaves a citation
//           broken or drops one stops, lists the problem and never changes the words itself: \"Keep editing\" selects
//           the broken code, \"Undo my changes to this paragraph\" asks once, then puts the stored words back exactly, and \"Save
//           without <name>\" (only when nothing in the box is broken) saves exactly what the box holds. The draft cites
//           a known authority, so a whole mark of its marked passage saves normally.
//   Final design check, item 2 (phone and laptop): the box shows that mark as the short token {{cite:1}}, numbered as
//           in the list under it, and Save puts the stored mark back; a number not on the list is unknown; the notes
//           are one 14 px block above Save; Basis of verification has its label on its own line above its list.
// Only the outside world is faked (Google and the relay, see fixtures/flow.ts).
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, PASSAGE, docMeta, expectNoHorizontalScroll, fakeWorld, openNewDraft, openStep, openTab,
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
// Final design check, item 2: the box shows that mark as its short numbered token.
const TOKEN = '{{cite:1}}';

// The spec's own types hold no DOM: the box, the clipboard data and the event are named by what is used of them.
interface Area {
  value: string;
  focus(): void;
  setSelectionRange(start: number, end: number): void;
  dispatchEvent(event: unknown): boolean;
}
interface Clip { getData(type: string): string; setData(type: string, value: string): void }
interface PageWindow {
  DataTransfer: new () => Clip;
  ClipboardEvent: new (type: string, init: { clipboardData: Clip; bubbles: boolean; cancelable: boolean }) => unknown;
}

/**
 * Review 22 (B2): what a copy of the whole box puts on the clipboard. The copy event is the browser's own, with its
 * own clipboard data, so the page's handler writes the selection read back, with full marks.
 */
const copyAll = (box: Locator): Promise<string> => box.evaluate((el) => {
  const area = el as unknown as Area;
  const view = globalThis as unknown as PageWindow;
  area.focus();
  area.setSelectionRange(0, area.value.length);
  const data = new view.DataTransfer();
  area.dispatchEvent(new view.ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
  return data.getData('text/plain');
});

/** Review 22 (B2): pastes words at the end of the box, as the browser's paste event carries them. */
const pasteAtEnd = (box: Locator, text: string): Promise<void> => box.evaluate((el, words) => {
  const area = el as unknown as Area;
  const view = globalThis as unknown as PageWindow;
  area.focus();
  area.setSelectionRange(area.value.length, area.value.length);
  const data = new view.DataTransfer();
  data.setData('text/plain', words);
  area.dispatchEvent(new view.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, text);

/** PR 77 round 3: pastes words at a place in the box, as the browser's paste event carries them. */
const pasteAt = (box: Locator, at: number, text: string): Promise<void> => box.evaluate((el, [place, words]) => {
  const area = el as unknown as Area;
  const view = globalThis as unknown as PageWindow;
  area.focus();
  area.setSelectionRange(Number(place), Number(place));
  const data = new view.DataTransfer();
  data.setData('text/plain', String(words));
  area.dispatchEvent(new view.ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, [at, text] as const);

/** Selects [start, end) of the box. */
const selectIn = (box: Locator, start: number, end: number): Promise<void> => box.evaluate((el, [from, to]) => {
  const area = el as unknown as Area;
  area.focus();
  area.setSelectionRange(Number(from), Number(to));
}, [start, end] as const);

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
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Name', { exact: true }).last().fill(NAME_A);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByLabel('Not applicable').first().check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText(/^Topic 2 of \d+$/)).toBeVisible();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).click();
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
  await page.getByRole('button', { name: 'Confirm and send' }).click();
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

  // ---- Item 4: Review Facts lands on Facts, with no box focused ----
  const review = sheet.getByRole('button', { name: 'Review Facts' });
  await expect(review).toBeVisible();
  expect((await review.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
  await review.click();
  const factsHeading = sheet.getByRole('heading', { name: 'Facts', exact: true });
  await expect(factsHeading).toBeFocused();
  expect(await focusedIsBox(page)).toBe(false);
  await expect(factsHeading).toBeInViewport();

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

  // ---- Item 6, and final design check item 2: the box shows the citation as a short numbered token named in the
  //      list under it; a Save that breaks or drops one stops and asks ----
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  const original = await editor.inputValue();
  // The fake model cited the marked passage of the known authority: the box shows {{cite:1}}, never the long code.
  expect(original).toContain(TOKEN);
  expect(original).not.toMatch(MARK_PATTERN);
  // Review 22 (B2): a copy from the box carries the whole mark the token stands for.
  const MARK = MARK_PATTERN.exec(await copyAll(editor))?.[0] ?? '';
  expect(MARK).not.toBe('');
  expect(await copyAll(editor)).toBe(original.replace(TOKEN, MARK));
  const cites = sheet.getByRole('list', { name: 'Citations in this paragraph:' });
  await expect(cites.getByRole('listitem')).toHaveCount(1);
  // PR 77 round 3: the list says each citation's draft-wide number in its words, "[1] <name>".
  const citeItem = (await cites.getByRole('listitem').first().innerText()).trim();
  expect(citeItem.startsWith('[1] ')).toBe(true);
  const citeName = citeItem.slice('[1] '.length).trim();
  expect(citeName).not.toBe('');
  expect(await cites.getByRole('listitem').first().getAttribute('value')).toBe('1');
  // The notes are one 14 px block under the box and its list, above Save.
  const notes = sheet.locator('[data-editor-notes]');
  await expect(notes).toContainText('short number, such as {{cite:1}}');
  expect(await notes.evaluate((el) => getComputedStyle(el).fontSize)).toBe('14px');
  expect((await notes.boundingBox())?.y ?? 0).toBeGreaterThan((await editor.boundingBox())?.y ?? 0);
  expect((await notes.boundingBox())?.y ?? 0).toBeLessThan((await sheet.getByRole('button', { name: 'Save' }).boundingBox())?.y ?? 0);
  // Basis of verification: its label on its own line above its list.
  await expectBasisLabelAbove(sheet);
  const choice = sheet.locator('[data-cite-guard]');
  // A cut brace, as a phone cursor leaves it: Save stops, the words stay byte for byte, and there is no Save without.
  const cut = original.replace(TOKEN, TOKEN.slice(0, -1));
  await editor.fill(cut);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(choice.getByRole('alert')).toHaveText('Not saved. Check the citations in this paragraph:');
  await expect(choice.getByRole('listitem')).toHaveCount(2);
  await expect(choice).toContainText(`broken citation code “${TOKEN.slice(0, -1)}”`);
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
  const at = cut.indexOf(TOKEN.slice(0, -1));
  expect(await editor.evaluate((el) => {
    const box = el as unknown as { selectionStart: number; selectionEnd: number };
    return [box.selectionStart, box.selectionEnd];
  })).toEqual([at, at + TOKEN.length - 1]);
  // Undo my changes: the stored words come back as the box opened on them; they need no saving, so Save closes it.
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
  // Editing the prose keeps the mark: Save puts it back, the paper reads its citation, and the box opens on the token.
  // PR 77 round 3 (review 24, Opus M1 / Sol Major 2): with the prose edit pending, a lost brace stops the save; typed
  // back after Keep editing, the token is its citation again and the edit saves.
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  const edited = `Plainly, ${original}`;
  await editor.fill(`Plainly, ${cut}`);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(choice).toContainText(`broken citation code “${TOKEN.slice(0, -1)}”`);
  await choice.getByRole('button', { name: 'Keep editing' }).click();
  await expect(editor).toBeFocused();
  await editor.press('ArrowRight');
  await page.keyboard.type('}');
  await expect(editor).toHaveValue(edited);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toHaveCount(0);
  await expect(sheet).toContainText('Plainly,');
  await expect(sheet).not.toContainText('{{cite');
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  await expect(editor).toHaveValue(edited);
  await expect(cites.getByRole('listitem')).toHaveCount(1);
  // A number not on the list is unknown: Save stops and offers no Save without.
  await editor.fill(`${edited} {{cite:2}}`);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(choice).toContainText('“{{cite:2}}” is not a number on the list of citations in this paragraph.');
  await expect(choice.getByRole('button', { name: /^Save without/ })).toHaveCount(0);
  await expectNoHorizontalScroll(page, WIDTH, 'an unknown citation number on a phone');
  // A number not on the list pasted in stops the same way.
  await editor.fill(edited);
  await pasteAtEnd(editor, ' As held in {{cite:7}}.');
  await expect(editor).toHaveValue(`${edited} As held in {{cite:7}}.`);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(choice).toContainText('“{{cite:7}}” is not a number on the list of citations in this paragraph.');
  await expect(choice.getByRole('button', { name: /^Save without/ })).toHaveCount(0);
  // PR 77 round 3 (review 24, Sol Blocker 1): a bare token pasted right after the real one is the same citation (the
  // number is the citation, draft-wide); selected from the start of the real token to the start of the pasted one and
  // deleted natively, the token left is still that authority, so the box holds the stored words again.
  await editor.fill(edited);
  const real = edited.indexOf(TOKEN);
  await pasteAt(editor, real + TOKEN.length, TOKEN);
  await expect(editor).toHaveValue(`${edited.slice(0, real)}${TOKEN}${TOKEN}${edited.slice(real + TOKEN.length)}`);
  await expect(cites.getByRole('listitem')).toHaveCount(1);
  await selectIn(editor, real, real + TOKEN.length);
  await editor.press('Delete');
  await expect(editor).toHaveValue(edited);
  expect(await copyAll(editor)).toBe(edited.replace(TOKEN, MARK));
  // The token taken out on purpose: Save stops, then Save without stores exactly the words of the box.
  const without = edited.replace(TOKEN, '').trim();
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
  // The one step of Undo after a save puts the stored mark back: the box opens on its token again.
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await sheet.getByRole('button', { name: 'Undo paragraph 1' }).click();
  await expect(sheet).toContainText('Plainly,');
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  await expect(editor).toHaveValue(edited);
  await expect(cites.getByRole('listitem')).toHaveCount(1);
  // Review 22 (Opus m2, Sol 5): a whole mark of the known authority's marked passage, put back by hand into a paragraph
  // that holds none, saves as it is through the workspace: the paper reads its citation, the box shows its token, and
  // a copy of the box carries the exact mark.
  await editor.fill(without);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await choice.getByRole('button', { name: /^Save without / }).click();
  await expect(editor).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  await expect(editor).toHaveValue(without);
  await editor.fill(`${without} ${MARK}`);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toHaveCount(0);
  await expect(sheet).toContainText(citeName);
  await expect(sheet).not.toContainText('{{cite');
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  const restored = `${without} ${TOKEN}`;
  await expect(editor).toHaveValue(restored);
  await expect(cites.getByRole('listitem')).toHaveCount(1);
  expect(await copyAll(editor)).toBe(`${without} ${MARK}`);
  await expectNoHorizontalScroll(page, WIDTH, 'the paper after the citation checks');

  // ---- A laptop keeps its sheet as before: 72 px a side and its border; item 11 sets its width and the grid ----
  await editor.press('Escape');
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(() => sheet.evaluate((el) => getComputedStyle(el).paddingLeft)).toBe('72px');
  expect(await sheet.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe('1px');
  // Final design check, item 2 on a laptop: the token in the box, the numbered list, the 14 px notes block above
  // Save, and the Basis label on its own line.
  await sheet.getByRole('button', { name: 'Edit paragraph 1' }).click();
  await expect(editor).toHaveValue(restored);
  expect(await editor.inputValue()).not.toMatch(MARK_PATTERN);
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
  // "Review <section>" and "Draft the next section" sit in one row with an 8 px gap.
  const topRow = sheet.locator('.paper-sheet__top');
  const reviewBox = await topRow.getByRole('button', { name: 'Review Facts' }).boundingBox();
  const nextBox = await topRow.getByRole('button', { name: /^Draft the next section/ }).boundingBox();
  // One row: the two buttons share a middle line, 8 px apart.
  expect(Math.abs(((nextBox?.y ?? 0) + (nextBox?.height ?? 0) / 2)
    - ((reviewBox?.y ?? 0) + (reviewBox?.height ?? 0) / 2))).toBeLessThanOrEqual(1);
  expect(Math.round((nextBox?.x ?? 0) - ((reviewBox?.x ?? 0) + (reviewBox?.width ?? 0)))).toBe(8);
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
