// Design round 2 print check: the styles round 2 added for the screen must print exactly as 1.16.0 (e9f3b883)
// printed. Each expected value below was recorded by running this probe against a git worktree of e9f3b883 at
// port 5486 (since removed), with print emulated at 1440 px, 800 px and 600 px wide. The screens are the Overview, a
// Brief step with a fold, the paper with a List of dates and a citation, the draft header, Check and download (the
// cards, the layout note of an unconfirmed layout, the notes card, the annexure check and registry defects, the
// annexure warnings disclosure button), the Due list with a dated and an undated row, its open Dates side sheet, and
// the Settings and Due sync card in the error state.
// Only the world outside the browser is faked (e2e/fixtures/flow.ts and e2e/fixtures/oneSignIn.ts); every name, date
// and citation is invented. The registry-defect list ships empty, so the one invented defect check is served in place
// of registry-defects.v1.json for this spec alone, to draw the defects section that exists in the real app.
// One wanted change since 1.16.0: the paper's drafting controls (the row on top and the basis picker) no longer print,
// so they are not displayed and the paper is shorter.
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, PASSAGE, docMeta,
  fakeWorld, openNewDraft, openSettings, openStep, openTab, selectInJudgment, showDrafts, signIn, signedInReady,
} from './fixtures/flow';
import { fakeOneSignIn } from './fixtures/oneSignIn';

type World = Awaited<ReturnType<typeof fakeWorld>>;

const addPartyWithRole = async (page: Page, name: string, role: 'Petitioner' | 'Respondent'): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

/** Parties, the order's bare facts, the interview, extraction and a confirmed fact, a confirmed date, and a fact. */
const enterMatter = async (page: Page, world: World): Promise<void> => {
  await addPartyWithRole(page, NAME_A, 'Petitioner');
  await addPartyWithRole(page, NAME_B, 'Respondent');
  await openStep(page, 'The order and the facts');
  await page.getByLabel('Bare facts').fill(BARE_FACTS);
  await openStep(page, 'Questions about the case');
  await expect(page.getByRole('heading', { name: 'The interview' })).toBeVisible();
  await page.getByRole('button', { name: 'Not applicable' }).click();
  await page.getByRole('button', { name: 'Next topic' }).click();
  await openStep(page, 'The order and the facts');
  await page.getByRole('button', { name: 'Check what will be sent' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'This is what will be sent' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Confirm and send' }).click();
  await expect(sheet).toBeHidden();
  const extractCalls = (): number =>
    world.sent.filter((s) => s.path === '/v1/model' && s.body.includes('"task":"extract"')).length;
  await expect.poll(extractCalls).toBe(1);
  await openTab(page, 'Entry');
  await openStep(page, 'Check facts and dates');
  const facts = page.getByRole('list', { name: 'Facts' });
  await expect(facts.getByRole('button', { name: 'Confirm' }).first()).toBeVisible();
  while (await facts.getByRole('button', { name: 'Confirm' }).count() > 0) {
    await facts.getByRole('button', { name: 'Confirm' }).first().click();
  }
  // One date in the List of dates, confirmed, so the paper prints its table.
  const dates = page.locator('#chronology-list');
  await dates.getByRole('button', { name: 'Add date' }).click();
  await dates.getByLabel('Date as written').fill('3 March 2026');
  await dates.getByLabel('Date', { exact: true }).fill('2026-03-03');
  await dates.getByLabel('Event', { exact: true }).fill('The respondent dismissed the petitioner.');
  await dates.getByRole('button', { name: 'Confirm' }).click();
  await expect(dates.getByText('Confirmed').first()).toBeVisible();
};

/** One authority from the invented search result, its judgment opened and its passage marked. */
const addAuthority = async (page: Page): Promise<void> => {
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
};

/** The Facts section drafted by the fake model from the confirmed fact and the marked passage; it carries a cite. */
const draftFacts = async (page: Page, world: World): Promise<void> => {
  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  const card = page.getByRole('region', { name: 'Facts', exact: true });
  await card.getByRole('button', { name: 'Draft this section' }).click();
  await page.getByRole('button', { name: 'Confirm and send' }).click();
  const draftCalls = (): number =>
    world.sent.filter((s) => s.path === '/v1/model' && s.body.includes('"task":"draft_section"')).length;
  await expect.poll(draftCalls).toBe(1);
  await expect(card).toContainText(NAME_A);
  await expect(card).toContainText(NAME_B);
};

/** An invented registry-defect check served as the shipped (empty) registry-defects.v1.json module. */
const DEFECTS_MODULE = `export const kind = "registry-defects";
export const version = 1;
export const templateId = "default";
export const revision = 1;
export const checks = [{ id: "invented-defect", question: "Is every page of the invented index numbered?",
  lookAt: "The invented index, first page", severity: "fix" }];
export const provenance = null;
export default { kind, version, templateId, revision, checks, provenance };
`;

const serveDefect = async (page: Page): Promise<void> => {
  await page.route('**/templateData/registry-defects.v1.json*', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: DEFECTS_MODULE }),
  );
};

const indianDay = (days: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(Date.now() + days * 24 * 60 * 60 * 1000));

const goDue = async (page: Page): Promise<void> => {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Due', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Due', exact: true, level: 1 })).toBeVisible();
};

/** Creates one draft from the Drafts screen and returns to the list. */
const makeDraft = async (page: Page, title: string): Promise<void> => {
  const titleBox = page.getByRole('textbox', { name: 'Case title' });
  await expect(titleBox.or(page.getByRole('button', { name: '+ New draft' })).first()).toBeVisible();
  if (!(await titleBox.isVisible())) await page.getByRole('button', { name: '+ New draft' }).click();
  await titleBox.fill(title);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: /^Overview/ }).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Back to drafts' }).click();
  await expect(page.getByRole('heading', { name: 'Drafts', exact: true, level: 1 })).toBeVisible();
};

/** The computed properties the brief names, in the order the expected arrays below use. */
const PROPS = [
  'display',
  'fontSize',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'paddingTop',
  'paddingBottom',
  'paddingLeft',
  'paddingRight',
  'borderTopWidth',
  'borderTopStyle',
  'borderTopColor',
  'borderBottomWidth',
  'borderBottomStyle',
  'borderBottomColor',
  'borderLeftWidth',
  'borderLeftStyle',
  'borderLeftColor',
  'borderRightWidth',
  'borderRightStyle',
  'borderRightColor',
  'boxShadow',
  'fontFamily',
  'backgroundColor',
  'minHeight',
  'height',
  'textUnderlineOffset',
  'overflow',
  'position',
  'maxHeight',
] as const;

type El = readonly [name: string, selector: string, index?: number];
interface Group { scope: 'doc' | 'panel'; els: readonly El[] }

const HEADER: readonly El[] = [
  ['header', '.draft-header'],
  ['headerTitle', '.draft-header__title'],
  ['headerBack', '.draft-header__back'],
  ['headerSaved', '.draft-header__saved'],
  ['headerMore', '.draft-header__more'],
];

const GROUPS: Record<string, Group> = {
  overview: {
    scope: 'doc',
    els: [
      ['overview', '.draft-overview'],
      ['overviewStart', '.draft-overview__start'],
      ['overviewStartLi', '.draft-overview__start li'],
      ['overviewBtn', '.draft-overview .btn-primary'],
      ...HEADER,
    ],
  },
  header: { scope: 'doc', els: HEADER },
  brief1440: {
    scope: 'doc',
    els: [
      ['fold', '#step-order section.card.fold'],
      ['foldButton', '#step-order section.card.fold .fold__button'],
      ['foldBody', '#step-order section.card.fold .fold__body'],
      ['pane', '.entry-steps__pane:not([hidden])'],
      ['foot', '.entry-steps__pane:not([hidden]) .entry-steps__foot'],
      ['rail', '.entry-steps__rail'],
      ['stepBody', '#step-order'],
      ...HEADER,
    ],
  },
  brief800: {
    scope: 'doc',
    els: [
      ['fold', 'section.card.fold:has(#step-order)'],
      ['foldButton', '#step-order-fold-button'],
      ['foldBody', '#step-order'],
      ['foot', '.entry-steps__foot'],
      ['rail', '.entry-steps__rail'],
      ...HEADER,
    ],
  },
  paper: {
    scope: 'doc',
    els: [
      ['paper', 'article.paper-sheet'],
      ['paperTop', '.paper-sheet__top'],
      ['paperHeading', '.paper-sheet__heading'],
      ['paperPara', '.paper-sheet__para'],
      ['dates', '.paper-sheet__dates'],
      ['datesTh', '.paper-sheet__dates th'],
      ['datesTd', '.paper-sheet__dates td'],
      ['cite', '.paper-sheet__cite'],
      ['basis', '.paper-sheet__basis'],
      ...HEADER,
    ],
  },
  export: {
    scope: 'panel',
    els: [
      ['formPane', '.form-pane'],
      ['card0', '.card', 0],
      ['card1', '.card', 1],
      ['card2', '.card', 2],
      ['card3', '.card', 3],
      ['heading', 'h2', 0],
      ['foldButton', '.card.fold .fold__button', 0],
      ['foldBody', '.card.fold .fold__body', 0],
      ['notesCard', '.notes-before-download'],
      // The layout note's frame (.callout--warn) is new in round 2 and 1.16.0 had no such element, so it is skipped;
      // its paragraph and its button stand in both versions and are measured here.
      ['noteText', "sec:Not confirmed|:scope > p, :scope > div.callout--warn > p"],
      ['noteButton', "sec:Not confirmed|:scope > button.btn-quiet, :scope > div.callout--warn > button.btn-quiet"],
      ['checkHeading', "section[aria-labelledby$='-check'] > .section-title"],
      ['defectsSection', "section[aria-labelledby$='-defects']"],
      ['defectsHeading', "section[aria-labelledby$='-defects'] > .section-title"],
      ['disclosureButton', 'section.card > h2.section-title + button.btn-quiet'],
    ],
  },
  // A dated row and an undated row of the Due list. Round 2 moved the type line and the date link into one
  // .due-row__meta wrapper, so 1.16.0's single .muted meta element has no counterpart to measure; only the row,
  // its title and the date link stand in both versions.
  due: {
    scope: 'doc',
    els: [
      ['datedRow', 'li.due-row', 0],
      ['datedTitle', 'li.due-row .title-link', 0],
      ['datedLink', 'li.due-row .due-row__date-link', 0],
      ['undatedRow', 'li.due-row', 1],
      ['undatedTitle', 'li.due-row .title-link', 1],
      ['undatedLink', 'li.due-row .due-row__date-link', 1],
    ],
  },
  sheet: {
    scope: 'doc',
    els: [
      ['sheet', '.side-sheet'],
      ['sheetBar', '.side-sheet__bar'],
      ['sheetTitle', '.side-sheet__title'],
      ['sheetClose', '.side-sheet__close'],
      ['sheetBody', '.side-sheet__body'],
    ],
  },
  syncSettings: {
    scope: 'doc',
    els: [
      ['syncCard', '.usage-meter + .sync-status'],
      ['syncAlert', '.sync-status [role="alert"]'],
    ],
  },
  syncDue: {
    scope: 'doc',
    els: [
      ['statusRow', '.status-row--foot'],
      ['syncCard', '.status-row--foot .sync-status'],
    ],
  },
};

const EXPECTED: Record<string, Record<string, readonly string[] | null>> = {
  'overview-1440': {
    overview: ["flex", "17px", "0px", "0px", "0px", "0px", "16px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "188.5px", "auto", "visible", "static", "none"],
    overviewStart: ["flex", "17px", "0px", "8px", "0px", "0px", "0px", "0px", "20px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "84.5px", "auto", "visible", "static", "none"],
    overviewStartLi: ["list-item", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "25.5px", "auto", "visible", "static", "none"],
    overviewBtn: ["block", "17px", "12px", "0px", "0px", "0px", "8px", "8px", "14.4px", "14.4px", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(31, 58, 95)", "44px", "44px", "auto", "visible", "static", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "125.188px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "31.1875px", "auto", "visible", "static", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "26.5px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'header-1440': {
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "125.188px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "31.1875px", "auto", "visible", "static", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "26.5px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'overview-800': {
    overview: ["flex", "17px", "0px", "0px", "0px", "0px", "16px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "188.5px", "auto", "visible", "static", "none"],
    overviewStart: ["flex", "17px", "0px", "8px", "0px", "0px", "0px", "0px", "20px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "84.5px", "auto", "visible", "static", "none"],
    overviewStartLi: ["list-item", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "25.5px", "auto", "visible", "static", "none"],
    overviewBtn: ["block", "17px", "12px", "0px", "0px", "0px", "8px", "8px", "14.4px", "14.4px", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(31, 58, 95)", "44px", "44px", "auto", "visible", "static", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "125.188px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "31.1875px", "auto", "visible", "static", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "26.5px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'header-800': {
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "125.188px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "31.1875px", "auto", "visible", "static", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "26.5px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'overview-600': {
    overview: ["flex", "17px", "0px", "0px", "0px", "0px", "16px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "188.5px", "auto", "visible", "static", "none"],
    overviewStart: ["flex", "17px", "0px", "8px", "0px", "0px", "0px", "0px", "20px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "84.5px", "auto", "visible", "static", "none"],
    overviewStartLi: ["list-item", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "25.5px", "auto", "visible", "static", "none"],
    overviewBtn: ["block", "17px", "12px", "0px", "0px", "0px", "8px", "8px", "14.4px", "14.4px", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(31, 58, 95)", "44px", "44px", "auto", "visible", "static", "none"],
    header: ["grid", "17px", "0px", "12px", "0px", "0px", "8px", "8px", "12px", "12px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "152px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "auto", "23.3906px", "auto", "visible", "static", "none"],
    headerBack: ["none", "20px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "48px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["grid", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "22px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'header-600': {
    header: ["grid", "17px", "0px", "12px", "0px", "0px", "8px", "8px", "12px", "12px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "152px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "auto", "23.3906px", "auto", "visible", "static", "none"],
    headerBack: ["none", "20px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "48px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["grid", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "22px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'brief-1440': {
    fold: ["block", "17px", "16px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "46px", "auto", "visible", "static", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgb(255, 255, 255)", "44px", "44px", "auto", "visible", "static", "none"],
    foldBody: ["none", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    pane: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "973.781px", "auto", "visible", "static", "none"],
    foot: ["flex", "17px", "16px", "0px", "0px", "0px", "12px", "12px", "0px", "0px", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "69px", "auto", "visible", "static", "none"],
    rail: ["none", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "auto", "auto", "hidden", "sticky", "none"],
    stepBody: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "973.781px", "auto", "visible", "static", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "125.188px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "31.1875px", "auto", "visible", "static", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "26.5px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'brief-800': {
    fold: ["block", "17px", "16px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "935.281px", "auto", "visible", "static", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgb(255, 255, 255)", "44px", "44px", "auto", "visible", "static", "none"],
    foldBody: ["block", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "889.281px", "auto", "visible", "static", "none"],
    foot: ["flex", "17px", "16px", "0px", "0px", "0px", "12px", "12px", "0px", "0px", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "69px", "auto", "visible", "static", "none"],
    rail: null,
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "125.188px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "31.1875px", "auto", "visible", "static", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "26.5px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'brief-600': {
    fold: ["block", "17px", "16px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "1017.28px", "auto", "visible", "static", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgb(255, 255, 255)", "44px", "63.4375px", "auto", "visible", "static", "none"],
    foldBody: ["block", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "951.844px", "auto", "visible", "static", "none"],
    foot: ["flex", "17px", "16px", "0px", "0px", "0px", "12px", "12px", "0px", "0px", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "69px", "auto", "visible", "static", "none"],
    rail: null,
    header: ["grid", "17px", "0px", "12px", "0px", "0px", "8px", "8px", "12px", "12px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "152px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "auto", "23.3906px", "auto", "visible", "static", "none"],
    headerBack: ["none", "20px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "48px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["grid", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "22px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'paper-1440': {
    paper: ["block", "17px", "0px", "0px", "122px", "122px", "48px", "48px", "72px", "72px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "474.688px", "auto", "visible", "static", "none"],
    paperTop: ["none", "17px", "0px", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    paperHeading: ["block", "20px", "0px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "25px", "auto", "visible", "static", "none"],
    paperPara: ["grid", "17px", "0px", "0px", "0px", "0px", "4px", "4px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "auto", "79.1875px", "auto", "visible", "static", "none"],
    dates: ["table", "16px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "70.5px", "auto", "visible", "static", "none"],
    datesTh: ["table-cell", "13px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "32.5px", "auto", "visible", "static", "none"],
    datesTd: ["table-cell", "16px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "37px", "auto", "visible", "static", "none"],
    cite: ["inline-block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "44px", "2px", "visible", "static", "none"],
    basis: ["none", "14px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "125.188px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "31.1875px", "auto", "visible", "static", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "26.5px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'paper-800': {
    paper: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "331.188px", "auto", "visible", "static", "none"],
    paperTop: ["none", "17px", "0px", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    paperHeading: ["block", "20px", "0px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "25px", "auto", "visible", "static", "none"],
    paperPara: ["grid", "17px", "0px", "0px", "0px", "0px", "4px", "4px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "auto", "79.1875px", "auto", "visible", "static", "none"],
    dates: ["table", "16px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "70.5px", "auto", "visible", "static", "none"],
    datesTh: ["table-cell", "13px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "32.5px", "auto", "visible", "static", "none"],
    datesTd: ["table-cell", "16px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "37px", "auto", "visible", "static", "none"],
    cite: ["inline-block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "44px", "2px", "visible", "static", "none"],
    basis: ["none", "14px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "125.188px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "31.1875px", "auto", "visible", "static", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "26.5px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'paper-600': {
    paper: ["block", "17px", "0px", "0px", "-16px", "-16px", "24px", "24px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "392.688px", "auto", "visible", "static", "none"],
    paperTop: ["none", "17px", "0px", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    paperHeading: ["block", "20px", "0px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "25px", "auto", "visible", "static", "none"],
    paperPara: ["grid", "17px", "0px", "0px", "0px", "0px", "4px", "4px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "auto", "79.1875px", "auto", "visible", "static", "none"],
    dates: ["table", "16px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "72px", "auto", "visible", "static", "none"],
    datesTh: ["table-cell", "14px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "34px", "auto", "visible", "static", "none"],
    datesTd: ["table-cell", "16px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "37px", "auto", "visible", "static", "none"],
    cite: ["inline-block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "44px", "2px", "visible", "static", "none"],
    basis: ["none", "14px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    header: ["grid", "17px", "0px", "12px", "0px", "0px", "8px", "8px", "12px", "12px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "64px", "152px", "auto", "visible", "static", "none"],
    headerTitle: ["block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "auto", "23.3906px", "auto", "visible", "static", "none"],
    headerBack: ["none", "20px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "48px", "auto", "auto", "visible", "static", "none"],
    headerSaved: ["grid", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "22px", "auto", "visible", "static", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "44px", "auto", "visible", "relative", "none"],
  },
  'export-1440': {
    formPane: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "2772px", "auto", "visible", "static", "none"],
    card0: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "367px", "auto", "visible", "static", "none"],
    card1: ["none", "17px", "20px", "16px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "auto", "auto", "visible", "static", "none"],
    card2: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "303px", "auto", "visible", "static", "none"],
    card3: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "886px", "auto", "visible", "static", "none"],
    heading: ["block", "18px", "0px", "6px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "22.5px", "auto", "visible", "static", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgb(255, 255, 255)", "44px", "44px", "auto", "visible", "static", "none"],
    foldBody: ["none", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    notesCard: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "367px", "auto", "visible", "static", "none"],
    noteText: ["block", "17px", "0px", "6px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "51px", "auto", "visible", "static", "none"],
    noteButton: ["inline-block", "16px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "46px", "auto", "visible", "static", "none"],
    checkHeading: ["block", "15px", "0px", "8px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "18.75px", "auto", "visible", "static", "none"],
    defectsSection: ["block", "17px", "20px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "152.25px", "auto", "visible", "static", "none"],
    defectsHeading: ["block", "15px", "0px", "8px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "18.75px", "auto", "visible", "static", "none"],
    disclosureButton: ["inline-block", "16px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "46px", "auto", "visible", "static", "none"],
  },
  'export-800': {
    formPane: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "2907px", "auto", "visible", "static", "none"],
    card0: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "367px", "auto", "visible", "static", "none"],
    card1: ["none", "17px", "20px", "16px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "auto", "auto", "visible", "static", "none"],
    card2: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "303px", "auto", "visible", "static", "none"],
    card3: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "937px", "auto", "visible", "static", "none"],
    heading: ["block", "18px", "0px", "6px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "22.5px", "auto", "visible", "static", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgb(255, 255, 255)", "44px", "44px", "auto", "visible", "static", "none"],
    foldBody: ["none", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    notesCard: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "367px", "auto", "visible", "static", "none"],
    noteText: ["block", "17px", "0px", "6px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "51px", "auto", "visible", "static", "none"],
    noteButton: ["inline-block", "16px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "46px", "auto", "visible", "static", "none"],
    checkHeading: ["block", "15px", "0px", "8px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "18.75px", "auto", "visible", "static", "none"],
    defectsSection: ["block", "17px", "20px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "152.25px", "auto", "visible", "static", "none"],
    defectsHeading: ["block", "15px", "0px", "8px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "18.75px", "auto", "visible", "static", "none"],
    disclosureButton: ["inline-block", "16px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "46px", "auto", "visible", "static", "none"],
  },
  'export-600': {
    formPane: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "2951.5px", "auto", "visible", "static", "none"],
    card0: ["block", "17px", "16px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "46px", "auto", "visible", "static", "none"],
    card1: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    card2: ["none", "17px", "20px", "16px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "auto", "auto", "visible", "static", "none"],
    card3: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "307.5px", "auto", "visible", "static", "none"],
    heading: ["block", "18px", "0px", "8px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "22.5px", "auto", "visible", "static", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgb(255, 255, 255)", "44px", "44px", "auto", "visible", "static", "none"],
    foldBody: ["none", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    notesCard: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "auto", "auto", "visible", "static", "none"],
    noteText: ["block", "17px", "0px", "6px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "76.5px", "auto", "visible", "static", "none"],
    noteButton: ["inline-block", "16px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "46px", "auto", "visible", "static", "none"],
    checkHeading: ["block", "15px", "0px", "8px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "18.75px", "auto", "visible", "static", "none"],
    defectsSection: ["block", "17px", "20px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "153.75px", "auto", "visible", "static", "none"],
    defectsHeading: ["block", "15px", "0px", "8px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "0px", "18.75px", "auto", "visible", "static", "none"],
    disclosureButton: ["inline-block", "16px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "1px", "solid", "rgba(0, 0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "44px", "46px", "auto", "visible", "static", "none"],
  },
  'due-1440': {
    datedRow: ["flex", "17px", "0px", "0px", "0px", "0px", "14px", "14px", "14px", "14px", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "64px", "142px", "auto", "visible", "static", "none"],
    datedTitle: ["inline-block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "44px", "3.6px", "visible", "static", "none"],
    datedLink: ["inline-flex", "15px", "2px", "0px", "0px", "0px", "6px", "6px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, sans-serif", "rgba(0, 0, 0, 0)", "44px", "44px", "auto", "visible", "static", "none"],
    undatedRow: ["flex", "17px", "0px", "0px", "0px", "0px", "14px", "14px", "14px", "14px", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "64px", "142px", "auto", "visible", "static", "none"],
    undatedTitle: ["inline-block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "44px", "3.6px", "visible", "static", "none"],
    undatedLink: ["inline-flex", "15px", "2px", "0px", "0px", "0px", "6px", "6px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, sans-serif", "rgba(0, 0, 0, 0)", "44px", "44px", "auto", "visible", "static", "none"],
  },
  'due-800': {
    datedRow: ["flex", "17px", "0px", "0px", "0px", "0px", "14px", "14px", "14px", "14px", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "64px", "142px", "auto", "visible", "static", "none"],
    datedTitle: ["inline-block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "44px", "3.6px", "visible", "static", "none"],
    datedLink: ["inline-flex", "15px", "2px", "0px", "0px", "0px", "6px", "6px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, sans-serif", "rgba(0, 0, 0, 0)", "44px", "44px", "auto", "visible", "static", "none"],
    undatedRow: ["flex", "17px", "0px", "0px", "0px", "0px", "14px", "14px", "14px", "14px", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "64px", "142px", "auto", "visible", "static", "none"],
    undatedTitle: ["inline-block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "44px", "3.6px", "visible", "static", "none"],
    undatedLink: ["inline-flex", "15px", "2px", "0px", "0px", "0px", "6px", "6px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, sans-serif", "rgba(0, 0, 0, 0)", "44px", "44px", "auto", "visible", "static", "none"],
  },
  'due-600': {
    datedRow: ["flex", "17px", "0px", "0px", "0px", "0px", "14px", "14px", "14px", "14px", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "64px", "152.5px", "auto", "visible", "static", "none"],
    datedTitle: ["inline-block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "54px", "3.6px", "visible", "static", "none"],
    datedLink: ["inline-flex", "15px", "2px", "0px", "0px", "0px", "6px", "6px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, sans-serif", "rgba(0, 0, 0, 0)", "44px", "44px", "auto", "visible", "static", "none"],
    undatedRow: ["flex", "17px", "0px", "0px", "0px", "0px", "14px", "14px", "14px", "14px", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "0px", "none", "rgb(0, 0, 0)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "64px", "142px", "auto", "visible", "static", "none"],
    undatedTitle: ["inline-block", "18px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "44px", "44px", "3.6px", "visible", "static", "none"],
    undatedLink: ["inline-flex", "15px", "2px", "0px", "0px", "0px", "6px", "6px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none", "arzi sans, system-ui, sans-serif", "rgba(0, 0, 0, 0)", "44px", "44px", "auto", "visible", "static", "none"],
  },
  'sheet-1440': {
    sheet: ["flex", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "229px", "auto", "visible", "static", "none"],
    sheetBar: ["flex", "17px", "0px", "0px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "69px", "auto", "visible", "static", "none"],
    sheetTitle: ["block", "20px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi serif, arzi sans, georgia, nirmala ui, serif", "rgba(0, 0, 0, 0)", "auto", "26px", "auto", "visible", "static", "none"],
    sheetClose: ["block", "17px", "0px", "0px", "0px", "0px", "8px", "8px", "12px", "12px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "44px", "44px", "auto", "visible", "static", "none"],
    sheetBody: ["block", "17px", "0px", "0px", "0px", "0px", "16px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "160px", "auto", "visible", "static", "none"],
  },
  'sync-due-1440': {
    statusRow: ["flex", "14px", "0px", "0px", "0px", "0px", "4px", "4px", "0px", "0px", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "136px", "auto", "visible", "static", "none"],
    syncCard: ["flex", "14px", "0px", "0px", "0px", "0px", "12px", "12px", "12px", "12px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "auto", "128px", "auto", "visible", "static", "none"],
  },
  'sync-due-800': {
    statusRow: ["flex", "14px", "0px", "0px", "0px", "0px", "4px", "4px", "0px", "0px", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "136px", "auto", "visible", "static", "none"],
    syncCard: ["flex", "14px", "0px", "0px", "0px", "0px", "12px", "12px", "12px", "12px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "auto", "128px", "auto", "visible", "static", "none"],
  },
  'sync-due-600': {
    statusRow: ["flex", "14px", "0px", "0px", "0px", "0px", "4px", "4px", "0px", "0px", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "0px", "none", "rgb(74, 81, 96)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "0px", "136px", "auto", "visible", "static", "none"],
    syncCard: ["flex", "14px", "0px", "0px", "0px", "0px", "12px", "12px", "12px", "12px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "auto", "128px", "auto", "visible", "static", "none"],
  },
  'sync-settings-1440': {
    syncCard: ["flex", "17px", "16px", "0px", "0px", "0px", "12px", "12px", "12px", "12px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "137px", "auto", "visible", "static", "none"],
    syncAlert: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "25.5px", "auto", "visible", "static", "none"],
  },
  'sync-settings-800': {
    syncCard: ["flex", "17px", "16px", "0px", "0px", "0px", "12px", "12px", "12px", "12px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "137px", "auto", "visible", "static", "none"],
    syncAlert: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "25.5px", "auto", "visible", "static", "none"],
  },
  'sync-settings-600': {
    syncCard: ["flex", "17px", "16px", "0px", "0px", "0px", "12px", "12px", "12px", "12px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgb(255, 255, 255)", "0px", "137px", "auto", "visible", "static", "none"],
    syncAlert: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none", "arzi sans, system-ui, -apple-system, segoe ui, nirmala ui, roboto, helvetica neue, arial, sans-serif", "rgba(0, 0, 0, 0)", "auto", "25.5px", "auto", "visible", "static", "none"],
  },
};

const measure = async (page: Page, group: string): Promise<Record<string, string[] | null>> => {
  const g = GROUPS[group];
  if (g === undefined) throw new Error(`no group ${group}`);
  return page.evaluate<Record<string, string[] | null>>(`((args) => {
    const { scope, els, props } = args;
    const root = scope === 'panel'
      ? Array.from(document.querySelectorAll('[role="tabpanel"]')).find((p) => p.getClientRects().length > 0 && p.closest('[hidden]') === null)
      : document;
    const normalize = (prop, value) => prop === 'fontFamily'
      ? String(value).toLowerCase().replace(/["']/g, '').replace(/\\s+/g, ' ').trim()
      : String(value);
    const all = (selector) => {
      if (!root) return [];
      if (selector.startsWith('sec:')) {
        const rest = selector.slice(4);
        const bar = rest.indexOf('|');
        const title = rest.slice(0, bar);
        const inner = rest.slice(bar + 1);
        const section = Array.from(root.querySelectorAll('section.card')).find((s) => {
          const h = s.querySelector(':scope > h2.section-title');
          return h !== null && h.textContent.trim() === title;
        });
        return section === undefined ? [] : Array.from(section.querySelectorAll(inner));
      }
      return Array.from(root.querySelectorAll(selector));
    };
    const out = {};
    for (const [name, selector, index] of els) {
      const found = all(selector);
      const el = found[index === undefined ? 0 : index] || null;
      const style = el === null ? null : getComputedStyle(el);
      out[name] = style === null ? null : props.map((p) => normalize(p, style[p]));
    }
    return out;
  })(${JSON.stringify({ scope: g.scope, els: g.els, props: PROPS })})`);
};

const checkPrint = async (page: Page, label: string, group: string): Promise<void> => {
  const actual = await measure(page, group);
  const expected = EXPECTED[label];
  if (expected === undefined) throw new Error(`no expected values for ${label}`);
  const mismatches: string[] = [];
  for (const [name, want] of Object.entries(expected)) {
    const got = actual[name];
    if (want === null) {
      if (got !== null && got !== undefined) mismatches.push(`${label} ${name}: expected no element in print`);
      continue;
    }
    if (got === null || got === undefined) {
      mismatches.push(`${label} ${name}: element missing in print`);
      continue;
    }
    const shown = want.map((value, i) => (got[i] === value ? null : `${label} ${name} ${PROPS[i]}: expected ${value}, got ${String(got[i])}`))
      .filter((line): line is string => line !== null);
    mismatches.push(...shown);
  }
  expect(mismatches, `print at ${label} matches 1.16.0`).toEqual([]);
};

const printAt = async (page: Page, width: number): Promise<void> => {
  // A pointer left over a control would tint it as :hover; paper carries no pointer, so park it at the corner.
  await page.mouse.move(0, 0);
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ media: 'print' });
  // Border colours transition for 140 ms when the media changes or a fold mounts; let them settle.
  await page.waitForTimeout(300);
};

const screenAt = async (page: Page, width: number): Promise<void> => {
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(100);
};

const WIDTHS = [1440, 800, 600] as const;

test('print stays as 1.16.0 for the Overview, Brief fold, paper, draft header and Check and download', async ({ page }) => {
  test.setTimeout(360_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await serveDefect(page);
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  // Round 2's 48 px phone token is screen only. A 1.16.0 consumer, the new-draft form's court option row, still
  // prints 48 px on a narrow (600 px) page, as it did in 1.16.0.
  await showDrafts(page);
  const optionRow = page.locator('.new-draft-page label[for$="-court-default"]');
  await expect(optionRow).toBeVisible();
  await printAt(page, 600);
  const optionMinHeight = await page.evaluate<string>(`(() => {
    const el = document.querySelector('.new-draft-page label[for$="-court-default"]');
    return el === null ? '' : getComputedStyle(el).minHeight;
  })()`);
  expect(optionMinHeight, 'a 1.16.0 NewDraftForm option row prints 48 px at 600 px').toBe('48px');
  await screenAt(page, 1440);
  await openNewDraft(page, 'Invented print check writ');

  // The Overview and the draft header.
  for (const width of WIDTHS) {
    await printAt(page, width);
    await checkPrint(page, `overview-${width}`, 'overview');
    await checkPrint(page, `header-${width}`, 'header');
  }
  await screenAt(page, 1440);

  await enterMatter(page, world);
  await addAuthority(page);
  await draftFacts(page, world);

  // A Brief step with a fold: at 1440 px the step pane holds the "How it works" fold; at 800 and 600 px the step
  // itself is a fold.
  await openTab(page, 'Entry');
  await openStep(page, 'The order and the facts');
  await printAt(page, 1440);
  await checkPrint(page, 'brief-1440', 'brief1440');
  for (const width of [800, 600] as const) {
    await printAt(page, width);
    await checkPrint(page, `brief-${width}`, 'brief800');
  }
  await screenAt(page, 1440);

  // The paper: the List of dates table and a linked citation (round 2 set the cite's underline offset for the
  // screen; in print its offset must remain 1.16.0's 2 px).
  await openTab(page, 'Sections');
  const reading = page.getByRole('button', { name: 'Reading view' });
  if (await reading.isVisible()) await reading.click();
  await expect(page.locator('article.paper-sheet')).toBeVisible();
  for (const width of WIDTHS) {
    await printAt(page, width);
    await checkPrint(page, `paper-${width}`, 'paper');
  }
  await screenAt(page, 1440);

  // Check and download: the cards, the layout note of the unconfirmed layout, the notes card, the annexure check and
  // registry defects headings, and the annexure warnings disclosure button.
  await openTab(page, 'Export');
  await expect(page.locator('.notes-before-download')).toBeVisible();
  await expect(page.locator("section[aria-labelledby$='-defects']")).toBeVisible();
  for (const width of WIDTHS) {
    await printAt(page, width);
    await checkPrint(page, `export-${width}`, 'export');
  }
});

test('print stays as 1.16.0 for the Due list and its open Dates side sheet', async ({ page }) => {
  test.setTimeout(240_000);
  const BARE = 'Invented undated writ for the print check';
  const DATED = 'Invented dated writ for the print check';
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await makeDraft(page, BARE);
  await makeDraft(page, DATED);
  await goDue(page);
  await expect(page.locator('li.due-row')).toHaveCount(2);

  // The dated row: a due date four days out, so it sits in This week ahead of the undated row (No date set).
  const row = page.locator('li.due-row').filter({ has: page.getByRole('button', { name: DATED, exact: true }) });
  await row.getByRole('button', { name: 'Add date' }).click();
  const dates = page.getByRole('dialog', { name: `Dates: ${DATED}` });
  await expect(dates).toBeVisible();
  await dates.getByLabel('Due date', { exact: true }).fill(indianDay(4));
  await dates.getByLabel('Urgent', { exact: true }).check();
  await expect(dates.getByRole('status')).toHaveText('Saved');
  await dates.getByRole('button', { name: 'Close' }).click();
  await expect(dates).toBeHidden();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();

  for (const width of WIDTHS) {
    await printAt(page, width);
    await checkPrint(page, `due-${width}`, 'due');
  }
  await screenAt(page, 1440);

  // The Dates sheet open at 1440 px: the side sheet itself, its bar, title, close button and body.
  const dated = page.locator('li.due-row').filter({ has: page.getByRole('button', { name: DATED, exact: true }) });
  await dated.getByRole('button', { name: 'Change dates' }).click();
  const openDates = page.getByRole('dialog', { name: `Dates: ${DATED}` });
  await expect(openDates).toBeVisible();
  await printAt(page, 1440);
  await checkPrint(page, 'sheet-1440', 'sheet');
  await screenAt(page, 1440);
  await openDates.getByRole('button', { name: 'Close' }).click();
  await expect(openDates).toBeHidden();
});

test('print keeps the Settings and Due sync card at 1.16.0 when a sync fails', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await fakeOneSignIn(page);
  // Drive's file list fails, so the first sync ends in the error state and the full card is drawn in both places.
  await page.route('https://www.googleapis.com/drive/v3/files**', async (route) => {
    const req = route.request();
    const origin = (await req.headerValue('origin')) ?? new URL(page.url()).origin;
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      Vary: 'Origin',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({
      status: 500,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: { message: 'invented Drive failure' } }),
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await signedInReady(page);
  await expect(page.getByRole('alert').filter({ hasText: 'not fetched yet' }).first()).toBeVisible({ timeout: 30_000 });

  // Due carries the full error card in its status row.
  for (const width of WIDTHS) {
    await printAt(page, width);
    await checkPrint(page, `sync-due-${width}`, 'syncDue');
  }
  await screenAt(page, 1440);

  await openSettings(page);
  await expect(page.locator('.sync-status')).toBeVisible();
  for (const width of WIDTHS) {
    await printAt(page, width);
    await checkPrint(page, `sync-settings-${width}`, 'syncSettings');
  }
});
