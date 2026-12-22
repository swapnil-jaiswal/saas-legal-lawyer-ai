// Design round 2 print check: the styles round 2 added for the screen must print exactly as 1.16.0 (e9f3b883)
// printed. Each expected value below was recorded by running this probe against a git worktree of e9f3b883 at
// port 5486 (since removed), with print emulated at 1440 px and 800 px wide. The four screens are the Overview, a
// Brief step with a fold, the paper with a List of dates and a citation, the draft header, and Check and download.
// Only the world outside the browser is faked (e2e/fixtures/flow.ts); every name, date and citation is invented.
import { expect, test, type Page } from '@playwright/test';
import {
  BARE_FACTS, NAME_A, NAME_B, PASSAGE, docMeta,
  fakeWorld, openNewDraft, openStep, openTab, selectInJudgment, signIn,
} from './fixtures/flow';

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

/** The computed properties named by the brief, in the order the expected arrays below use. */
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
    ],
  },
};

const EXPECTED: Record<string, Record<string, readonly string[] | null>> = {
  'overview-1440': {
    overview: ["flex", "17px", "0px", "0px", "0px", "0px", "16px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    overviewStart: ["flex", "17px", "0px", "8px", "0px", "0px", "0px", "0px", "20px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    overviewStartLi: ["list-item", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    overviewBtn: ["block", "17px", "12px", "0px", "0px", "0px", "8px", "8px", "14.4px", "14.4px", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'overview-800': {
    overview: ["flex", "17px", "0px", "0px", "0px", "0px", "16px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    overviewStart: ["flex", "17px", "0px", "8px", "0px", "0px", "0px", "0px", "20px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    overviewStartLi: ["list-item", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    overviewBtn: ["block", "17px", "12px", "0px", "0px", "0px", "8px", "8px", "14.4px", "14.4px", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "1px", "solid", "rgb(31, 58, 95)", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'header-1440': {
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'header-800': {
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'brief-1440': {
    fold: ["block", "17px", "16px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none"],
    foldBody: ["none", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    pane: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    foot: ["flex", "17px", "16px", "0px", "0px", "0px", "12px", "12px", "0px", "0px", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    rail: ["none", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none"],
    stepBody: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "16px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'brief-800': {
    fold: ["block", "17px", "16px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none"],
    foldBody: ["block", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    foot: ["flex", "17px", "16px", "0px", "0px", "0px", "12px", "12px", "0px", "0px", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    rail: null,
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'paper-1440': {
    paper: ["block", "17px", "0px", "0px", "122px", "122px", "48px", "48px", "72px", "72px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    paperTop: ["flex", "17px", "0px", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    paperHeading: ["block", "20px", "0px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    paperPara: ["grid", "17px", "0px", "0px", "0px", "0px", "4px", "4px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    dates: ["table", "16px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    datesTh: ["table-cell", "13px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none"],
    datesTd: ["table-cell", "16px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none"],
    cite: ["inline-block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    basis: ["flex", "14px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'paper-800': {
    paper: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    paperTop: ["flex", "17px", "0px", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    paperHeading: ["block", "20px", "0px", "12px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    paperPara: ["grid", "17px", "0px", "0px", "0px", "0px", "4px", "4px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    dates: ["table", "16px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    datesTh: ["table-cell", "13px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none"],
    datesTd: ["table-cell", "16px", "0px", "0px", "0px", "0px", "6px", "6px", "8px", "8px", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "1px", "solid", "rgb(226, 220, 208)", "none"],
    cite: ["inline-block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    basis: ["flex", "14px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    header: ["block", "17px", "0px", "12px", "0px", "0px", "12px", "12px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "1px", "solid", "rgb(226, 220, 208)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerTitle: ["block", "24px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerBack: ["none", "13px", "-10px", "-6px", "-8px", "0px", "0px", "0px", "8px", "8px", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "0px", "none", "rgb(31, 58, 95)", "none"],
    headerSaved: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    headerMore: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'export-1440': {
    formPane: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    card0: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    card1: ["none", "17px", "20px", "16px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    card2: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    card3: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    heading: ["block", "18px", "0px", "6px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none"],
    foldBody: ["none", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
  },
  'export-800': {
    formPane: ["block", "17px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    card0: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    card1: ["none", "17px", "20px", "16px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    card2: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    card3: ["block", "17px", "16px", "20px", "0px", "0px", "16px", "16px", "16px", "16px", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "1px", "solid", "rgb(153, 153, 153)", "none"],
    heading: ["block", "18px", "0px", "6px", "0px", "0px", "0px", "0px", "0px", "0px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
    foldButton: ["flex", "17px", "0px", "0px", "0px", "0px", "10px", "10px", "16px", "16px", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "1px", "solid", "rgb(138, 130, 116)", "none"],
    foldBody: ["none", "17px", "0px", "0px", "0px", "0px", "12px", "16px", "16px", "16px", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "0px", "none", "rgb(27, 31, 42)", "none"],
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
    const out = {};
    for (const [name, selector, index] of els) {
      const all = root ? Array.from(root.querySelectorAll(selector)) : [];
      const el = all[index === undefined ? 0 : index] || null;
      out[name] = el === null ? null : props.map((p) => String(getComputedStyle(el)[p]));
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
    want.forEach((value, i) => {
      if (got[i] !== value) mismatches.push(`${label} ${name} ${PROPS[i]}: expected ${value}, got ${String(got[i])}`);
    });
  }
  expect(mismatches, `print at ${label} matches 1.16.0`).toEqual([]);
};

const printAt = async (page: Page, width: number): Promise<void> => {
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

test('print stays as 1.16.0 for the Overview, Brief fold, paper, draft header and Check and download', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await openNewDraft(page, 'Invented print check writ');

  // The Overview and the draft header.
  await printAt(page, 1440);
  await checkPrint(page, 'overview-1440', 'overview');
  await checkPrint(page, 'header-1440', 'header');
  await printAt(page, 800);
  await checkPrint(page, 'overview-800', 'overview');
  await checkPrint(page, 'header-800', 'header');
  await screenAt(page, 1440);

  await enterMatter(page, world);
  await addAuthority(page);
  await draftFacts(page, world);

  // A Brief step with a fold: at 1440 px the step pane holds the "How it works" fold; at 800 px the step itself is a fold.
  await openTab(page, 'Entry');
  await openStep(page, 'The order and the facts');
  await printAt(page, 1440);
  await checkPrint(page, 'brief-1440', 'brief1440');
  await printAt(page, 800);
  await checkPrint(page, 'brief-800', 'brief800');
  await screenAt(page, 1440);

  // The paper: the List of dates table and a linked citation.
  await openTab(page, 'Sections');
  const reading = page.getByRole('button', { name: 'Reading view' });
  if (await reading.isVisible()) await reading.click();
  await expect(page.locator('article.paper-sheet')).toBeVisible();
  await printAt(page, 1440);
  await checkPrint(page, 'paper-1440', 'paper');
  await printAt(page, 800);
  await checkPrint(page, 'paper-800', 'paper');
  await screenAt(page, 1440);

  // Check and download.
  await openTab(page, 'Export');
  await printAt(page, 1440);
  await checkPrint(page, 'export-1440', 'export');
  await printAt(page, 800);
  await checkPrint(page, 'export-800', 'export');
});
