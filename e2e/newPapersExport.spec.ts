// The Word files of the four new papers, end to end: a draft of each type with two parties, its questions answered,
// every AI section drafted by the fake relay, then the download. The file is read back: the paper's title, the side
// words of the cause title, one typed answer of the bail table, and no unfilled "{{" or "[[" marker. The bail paper
// is also run with "before arrest" answered yes. Only the outside world is faked (fixtures/flow.ts). The switch is off
// in the normal build, so the spec skips itself unless VITE_NEW_PAPERS is 'on'. Invented names only.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { translate } from '../packages/core/src/i18n';
import { BARE_FACTS, NAME_A, NAME_B, fakeWorld, openStep, openTab, readDocxPart, signIn, showDrafts, wordText, type World } from './fixtures/flow';

const en = (key: string): string => translate('en', key);

test.skip((process.env.VITE_NEW_PAPERS ?? '').trim().toLowerCase() !== 'on', 'the new papers are switched off in this build');
test.use({ deviceScaleFactor: 1 });

interface Paper {
  name: string;
  docType: string;
  /** The title the file prints. */
  title: RegExp;
  /** The role each of the two parties is given, in the order they are added. */
  roles: readonly [string, string];
  /** The side words the cause title must print. */
  sideWords: readonly string[];
  /** Dates for the Court and counsel step, by their definition labels. */
  dates?: Readonly<Record<string, string>>;
  /** Text answers, by their definition labels. */
  answers: Readonly<Record<string, string>>;
  /** Yes or no answers, by their definition labels. */
  yesNo?: Readonly<Record<string, boolean>>;
  /** The AI sections, by the title on their card and their section key. */
  sections: readonly (readonly [string, string])[];
  /** Words that must not appear in the file. */
  absentWords?: readonly string[];
  /** One typed answer that the file must print. */
  typed?: string;
}

const FILED_UNDER = 'Filed under (section, order or rule, and the Act)';
const FILED_UNDER_ANSWER = 'Invented provision of the Invented Act';
/** Typed without a name or a number, so the masking check has nothing to hold the send for. */
const BAIL_FIR = 'the FIR given to the advocate, with its date';
// The first party swears the affidavit: its opening line prints these from the party register.
const DEPONENT_PARTICULARS = { age: 'Invented age 41', parentage: 'son of Invented Father', address: 'Invented Lane' };
const APPLICATION_SECTIONS = [['Application', 'application'], ['Prayer', 'application_prayer'],
  ['Affidavit in support', 'application_affidavit']] as const;
// The prayer is argument, not fact: its card asks for no basis of verification.
const BASIS_EXEMPT_SECTIONS: ReadonlySet<string> = new Set(['application_prayer']);

const PAPERS: readonly Paper[] = [
  {
    name: 'application for impleadment', docType: 'other_party_application', title: /application for impleadment/i,
    roles: ['Petitioner', 'Respondent'], sideWords: ['Petitioner', 'Respondent'], typed: FILED_UNDER_ANSWER,
    answers: {
      [FILED_UNDER]: FILED_UNDER_ANSWER,
      'In which pending case is this application filed?': 'Invented writ petition of 2026',
      'Is the person to be added as a petitioner or as a respondent?': 'respondent',
      'How is this person connected with the case?': 'Invented connection of the party',
      'Why can the case not be decided fully without this person?': 'Invented reason for the addition',
    },
    yesNo: { 'Is the person to be added making this application?': false },
    sections: APPLICATION_SECTIONS,
  },
  {
    name: 'application to vacate the interim order', docType: 'interim_order_application',
    title: /application to vacate the interim order/i, roles: ['Petitioner', 'Respondent'],
    sideWords: ['Petitioner', 'Respondent'], typed: FILED_UNDER_ANSWER,
    dates: { 'Date of the interim order': '2026-11-02' },
    answers: {
      [FILED_UNDER]: FILED_UNDER_ANSWER,
      'In which pending case is this application filed?': 'Invented writ petition of 2026',
      'What does the interim order say?': 'Invented order of the court',
      'Why should the order be vacated or changed?': 'Invented ground for the change',
    },
    yesNo: {
      'Were copies of the petition and its papers given to you before the order?': true,
      'Were you heard before the order was made?': false,
    },
    sections: APPLICATION_SECTIONS,
  },
  {
    name: 'writ rejoinder affidavit', docType: 'writ_rejoinder_affidavit', title: /rejoinder affidavit/i,
    roles: ['Petitioner', 'Respondent'], sideWords: ['Petitioner', 'Respondent'],
    dates: { 'Date the counter affidavit was received': '2026-11-20', 'Date of filing': '2026-12-01' },
    answers: {
      'Whose counter affidavit does this answer?': 'Invented counter affidavit of 2026',
      'Does the counter affidavit raise any new fact that must be answered?': 'Invented new fact',
    },
    sections: [['Reply to the preliminary submissions', 'rejoinder_preliminary'],
      ['Para-wise reply to the counter affidavit', 'rejoinder_para_wise'], ['Verification', 'verification']],
  },
  {
    name: 'bail application', docType: 'criminal_application', title: /Bail application/,
    roles: ['Applicant', 'Opposite party'], sideWords: ['Applicant', 'Opposite party'],
    absentWords: ['Petitioner'], typed: BAIL_FIR,
    answers: {
      [FILED_UNDER]: FILED_UNDER_ANSWER,
      'Is this the first, second or a later bail application for this FIR?': 'first bail application',
      'FIR number and date': BAIL_FIR,
      'Police station, district and State': 'the station, district and State named by the advocate',
      'Sections invoked': 'the sections named in the FIR',
      'Other criminal cases: FIR number and police station, sections, and status': 'none',
      'Earlier bail applications: court, case number and outcome': 'none',
      'Is any other bail application pending for this FIR, in any court?': 'none',
      'Why should bail be granted?': 'the grounds the advocate has given',
      'Who swears the affidavit, and how is this person related to the applicant?': 'the applicant himself',
    },
    yesNo: { 'Is this an application for bail before arrest (anticipatory bail)?': false },
    sections: APPLICATION_SECTIONS,
  },
];

const ANTICIPATORY: Paper = {
  ...PAPERS[3]!, name: 'bail application before arrest', title: /application for anticipatory bail/i,
  yesNo: { 'Is this an application for bail before arrest (anticipatory bail)?': true },
};

const open = async (page: Page, paper: Paper): Promise<World> => {
  await page.clock.setFixedTime(new Date('2026-12-23T06:00:00Z'));
  const world = await fakeWorld(page);
  await page.goto('/');
  await signIn(page);
  await showDrafts(page);
  await page.getByRole('textbox', { name: 'Case title' }).fill(`Invented ${paper.name}`);
  await page.getByRole('radio', { name: 'Other document types' }).check();
  await page.getByRole('combobox', { name: 'Document type', exact: true }).selectOption(paper.docType);
  await page.getByRole('button', { name: 'Create and open draft' }).click();
  await expect(page.getByRole('tab', { name: 'Brief', exact: true })).toHaveAttribute('aria-selected', 'true');
  return world;
};

const addSide = async (page: Page, name: string, role: string,
  particulars?: { age: string; parentage: string; address: string }): Promise<void> => {
  await openStep(page, 'Parties');
  await page.getByRole('button', { name: 'Add party' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.getByLabel('Choose the role').last().selectOption({ label: role });
  await page.getByLabel('Name', { exact: true }).last().fill(name);
  // Age, parentage and address live in the sheet's fold, which starts closed.
  if (particulars !== undefined) {
    const fold = sheet.getByRole('button', { name: 'Address and other details' });
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await page.getByLabel('Age', { exact: true }).last().fill(particulars.age);
    await page.getByLabel('Parentage (for example son of ...)', { exact: true }).last().fill(particulars.parentage);
    await page.getByLabel('Address', { exact: true }).last().fill(particulars.address);
  }
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
};

const modelCalls = (world: World, task: string): number =>
  world.sent.filter((s) => s.path === '/v1/model' && s.body.includes(`"task":"${task}"`)).length;

const runPaper = async (page: Page, paper: Paper): Promise<void> => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 1800 });
  const world = await open(page, paper);

  await addSide(page, NAME_A, paper.roles[0], DEPONENT_PARTICULARS);
  await addSide(page, NAME_B, paper.roles[1]);

  if (paper.dates !== undefined) {
    await openStep(page, 'Court and counsel');
    for (const [label, value] of Object.entries(paper.dates)) await page.getByLabel(label, { exact: true }).fill(value);
  }
  // The first party (the applicant, or the petitioner) swears the affidavit.
  await openStep(page, 'Court and counsel');
  await page.getByLabel('Deponent', { exact: true }).fill(NAME_A);

  await openStep(page, 'Questions about the case');
  for (const [label, value] of Object.entries(paper.answers)) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  for (const [label, yes] of Object.entries(paper.yesNo ?? {})) {
    await page.getByRole('group', { name: label, exact: true })
      .getByLabel(yes ? en('doctype.answer.yes') : en('doctype.answer.no'), { exact: true }).check();
  }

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

  await openTab(page, 'Sections');
  const editSections = page.getByRole('button', { name: 'Edit sections' });
  if (await editSections.isVisible()) await editSections.click();
  for (const [title, key] of paper.sections) {
    const before = modelCalls(world, 'draft_section');
    const card = page.getByRole('region', { name: title, exact: true });
    await card.getByRole('button', { name: 'Draft this section' }).click();
    await expect(page.getByRole('region', { name: 'What will be sent' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm and send' }).first().click();
    await expect.poll(() => modelCalls(world, 'draft_section')).toBe(before + 1);
    expect(world.sent.some((s) => s.body.includes(`"sectionId":"${key}"`))).toBe(true);
    // A later sworn section is blocked until the paragraphs before it have a basis, so each one that asks gets its
    // basis here, once the draft has printed. The prayer is exempt and shows no basis select.
    const bases = card.getByLabel(en('polish_paper.basis_of_verification'), { exact: true });
    if (BASIS_EXEMPT_SECTIONS.has(key)) {
      await expect(bases).toHaveCount(0);
    } else {
      await expect(bases.first()).toBeVisible();
      for (const select of await bases.all()) await select.selectOption({ label: en('sections.basis.records') });
    }
    // An unapproved section leaves the verdict Not ready, so the walk approves each section it drafted.
    await card.getByRole('button', { name: en('sections.approve'), exact: true }).click();
    await expect(card.getByRole('button', { name: en('sections.approved'), exact: true })).toBeVisible({ timeout: 15_000 });
  }

  await openTab(page, 'Export');
  const download = page.getByRole('button', { name: 'Download Word file' });
  await expect(download).toBeEnabled();
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toMatch(/\.docx$/);

  const bytes = new Uint8Array(await readFile(await file.path()));
  const xml = await readDocxPart(bytes, 'word/document.xml');
  expect(xml).not.toBeNull();
  const text = wordText(xml ?? '');
  expect(text).toMatch(paper.title);
  for (const word of paper.sideWords) expect(text).toContain(word);
  for (const word of paper.absentWords ?? []) expect(text).not.toContain(word);
  if (paper.typed !== undefined) expect(text).toContain(paper.typed);
  expect(xml).not.toContain('{{');
  expect(xml).not.toContain('[[');
  expect(text).not.toContain('{{');
  expect(text).not.toContain('[[');
  expect(world.escaped, 'no real network').toEqual([]);
}

test('the impleadment application prints its title, side words and no open marker', async ({ page }) => {
  await runPaper(page, PAPERS[0]!);
});

test('the application to vacate the interim order prints its title, side words and no open marker', async ({ page }) => {
  await runPaper(page, PAPERS[1]!);
});

test('the writ rejoinder affidavit prints its title, side words and no open marker', async ({ page }) => {
  await runPaper(page, PAPERS[2]!);
});

test('the bail application prints Applicant and Opposite party, its table and no open marker', async ({ page }) => {
  await runPaper(page, PAPERS[3]!);
});

test('the bail application before arrest prints the anticipatory title', async ({ page }) => {
  await runPaper(page, ANTICIPATORY);
});
