// The quote check in pages.test.ts only proves that a word appears somewhere in the source.
// These checks prove the guide names the screens the app actually draws, and lists every
// document type the question really belongs to.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { draftCourtOf, withDraftCourt } from '@arzi/core/draftCourt';
import { exportGate } from '@arzi/core/exportGate';
import { emptyMatter } from '@arzi/core/matterOps';
import { templatePrintsBlankBenchLine, templatePrintsCaseDetail } from '@arzi/core/printedTexts';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import { switchOn } from '../../apps/web/src/app/trySwitch';
import { readReferencePapersSetting } from '../../apps/web/src/app/referencePapersSetting';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const read = (file: string): string => readFileSync(join(HERE, file), 'utf8');
const flatten = (text: string): string => text.replace(/\s+/g, ' ');

describe('the step names the guide quotes', () => {
  it('calls the facts step by the label the rail and the fold draw', () => {
    // EntrySteps maps the facts step to the polish label; the rail, the fold head, the Next
    // button and Overview all print that label.
    const entrySteps = readFileSync(join(ROOT, 'apps/web/src/features/entry/EntrySteps.tsx'), 'utf8');
    const polish = readFileSync(join(ROOT, 'packages/core/src/i18n-areas/polish_entry.ts'), 'utf8');
    expect(entrySteps).toContain("id === 'facts' ? 'polish_entry.step.facts'");
    expect(polish).toContain("'polish_entry.step.facts': { en: 'Check facts and dates'");
    for (const file of ['01-first-petition.md', '03-order-and-facts.md']) {
      const text = flatten(read(file));
      expect(text, file).toContain('"Check facts and dates"');
      expect(text, file).not.toContain('"Facts and dates"');
    }
  });
});

describe('the types that ask Filed under', () => {
  const asking = ALL_DEFINITIONS.filter((definition) =>
    definition.questions.some((question) => question.key === 'filed_under'),
  ).map((definition) => definition.title);

  // The new papers sit behind the setting that is off, so this page does not list them yet.
  const OFF = new Set(['other_party_application', 'interim_order_application', 'criminal_application', 'writ_rejoinder_affidavit']);
  const liveAsking = ALL_DEFINITIONS.filter((definition) => !OFF.has(definition.id) &&
    definition.questions.some((question) => question.key === 'filed_under')).map((definition) => definition.title);
  const liveApplications = ALL_DEFINITIONS.filter((definition) => !OFF.has(definition.id) &&
    definition.family === 'application' && definition.title !== 'Stay application').map((definition) => definition.title);

  it('lists the Application for temporary injunction among the types that ask', () => {
    expect(asking).toContain('Application for temporary injunction');
    const text = read('23-filed-under.md');
    const applications = liveAsking.filter((title) => liveApplications.includes(title));
    expect(applications.length).toBe(7);
    for (const title of applications) expect(text, title).toContain(`"${title}"`);
  });

  it('names both notices among the papers that start with a provision', () => {
    const lines = read('23-filed-under.md').split('\n')
      .filter((line) => line.includes('start with one in the box') || line.includes('starting provision'));
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      expect(line.toLowerCase()).toContain('notice under section 106 of the transfer of property act');
      expect(line.toLowerCase()).toContain('notice under section 138 of the negotiable instruments act');
    }
  });
});

describe('the tracker due column', () => {
  it('says the Due column shows the draft’s own due date, not the nearer of the two', () => {
    const table = readFileSync(join(ROOT, 'apps/web/src/features/drafts/TrackerTable.tsx'), 'utf8');
    expect(table).toContain("The draft's own due date, never the nearer of the two dates the row is sorted by.");
    expect(table).toContain("{screenDateBy(row.meta.dueDate, t)}");
    const text = flatten(read('19-tracker-and-week.md'));
    expect(text).toContain("The \"Due\" column itself shows the draft's own due date.");
    expect(text).toContain('A "Due date" that is today is picked out in bold.');
  });
});

describe('the interim relief application', () => {
  it('does not say it asks no question of its own', () => {
    const interim = ALL_DEFINITIONS.find((definition) => definition.id === 'interim_relief_application');
    expect(interim).toBeDefined();
    const docQuestions = interim!.questions.filter((question) => question.interviewKey === null);
    expect(docQuestions.length).toBe(3);
    const text = flatten(read('18-document-types.md'));
    expect(text).not.toContain('asks no question of its own');
    expect(text).toContain('"Questions this document type asks"');
    expect(text).toContain('asks three questions of its own');
    expect(text).toContain('(25-interim-relief-application.md)');
  });
});

describe('a feature the build switches off', () => {
  it('says reference papers sit behind a build switch that is off by default', () => {
    const setting = readFileSync(join(ROOT, 'apps/web/src/app/referencePapersSetting.ts'), 'utf8');
    expect(setting).toContain('switchOn(env.VITE_REFERENCE_PAPERS)');
    // Without a value, or with any value but on or try, the shared reader answers off.
    for (const value of [undefined, '', 'off', 'yes']) expect(switchOn(value)).toBe(false);
    expect(switchOn('on')).toBe(true);
    expect(readReferencePapersSetting({ VITE_REFERENCE_PAPERS: 'on' }).enabled).toBe(true);
    expect(readReferencePapersSetting({ VITE_REFERENCE_PAPERS: 'off' }).enabled).toBe(false);
    expect(readReferencePapersSetting({}).enabled).toBe(false);
    const workspace = readFileSync(join(ROOT, 'apps/web/src/app/MatterWorkspace.tsx'), 'utf8');
    expect(workspace).toContain('readReferencePapersSetting().enabled && p.referencePapers === true');
    const text = flatten(read('31-admin-page.md'));
    expect(text).toContain('The reference papers feature is behind a build switch that is off by default.');
    expect(text).toContain('Without it the advocate sees nothing of reference papers.');
  });

  it('quotes the whole message the backup panel prints for a wrong password', () => {
    const words = readFileSync(join(ROOT, 'packages/core/src/i18n-areas/backup.ts'), 'utf8');
    const message = 'Wrong password. Check the password and try again. If the password is right, the file may be damaged, so try another copy of the backup.';
    expect(words).toContain(message);
    expect(read('13-backup-and-restore.md')).toContain(`"${message}"`);
  });
});

describe('a blank court or bench on the first petition', () => {
  const template = (index: number): CourtTemplateV1 =>
    structuredClone(COURT_TEMPLATE_DATA[index]) as CourtTemplateV1;
  const DETAILS = { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented No. 7 of 2031',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Invented Side',
    deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: 'Invented date line' };
  const party = (id: string, role: Party['role'], order: number, name: string): Party =>
    ({ id, role, order, name, address: 'Invented Address', age: '40', parentage: 'son of Invented Father',
      aliases: [], description: '' });
  // Every required section of the petition holds invented text, so the only blank this fixture tests is the
  // court or the bench and the new-draft stop on an empty required section never stands in its way.
  const filled = (sectionId: SectionId, text: string, basis: Paragraph['basis'] = null): SectionDraft =>
    ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: '2031-01-01T00:00:00.000Z',
        paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis }], instruction: null, model: null, promptVersion: null }] });
  const petition = (caseDetails: Record<string, string>): MatterBodyV1 => ({
    ...emptyMatter(), paperLayout: 2, docTypeId: 'petition',
    parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r-1', 'respondent', 2, 'Mirel Tandakar')],
    sections: {
      synopsis: filled('synopsis', 'Invented synopsis.'),
      facts: filled('facts', 'Invented facts.', 'records'),
      grounds: filled('grounds', 'Invented grounds.'),
      prayer: filled('prayer', 'Invented prayer.'),
      affidavit: filled('affidavit', 'Invented affidavit.', 'personal_knowledge'),
      verification: filled('verification', 'Invented verification.', 'personal_knowledge'),
    },
    // A new petition that says nothing about an earlier petition stops (1.60.0): the answer is chosen here.
    caseDetails: { earlierPetition: 'none_filed', ...caseDetails },
  } as MatterBodyV1);
  const gate = (m: MatterBodyV1, tpl: CourtTemplateV1) => exportGate({
    matter: m, template: tpl, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: 'petition',
  });
  const detailsOf = (g: ReturnType<typeof exportGate>) => g.items.find((one) => one.id === 'details_missing');

  it('says in the guide only what the first petition needs: filled court and bench, a blank court stops, a blank bench does not', () => {
    // The default draft is shown the court and bench of its court format from the moment it opens.
    const picked = draftCourtOf(undefined);
    expect(picked?.court ?? '').not.toBe('');
    expect(picked?.bench ?? '').not.toBe('');
    const shown = withDraftCourt(emptyMatter());
    expect(shown.caseDetails?.court).toBe(picked?.court);
    expect(shown.caseDetails?.bench).toBe(picked?.bench);
    // On the default format a blank court stops the download; a blank bench prints no line and stops nothing.
    const defaultTpl = template(0);
    expect(templatePrintsCaseDetail(petition({ ...DETAILS, court: '' }), 'petition', defaultTpl, 'court')).toBe(true);
    expect(templatePrintsBlankBenchLine(petition({ ...DETAILS, bench: '' }), 'petition', defaultTpl)).toBe(false);
    const noCourt = gate(petition({ ...DETAILS, court: '' }), defaultTpl);
    expect(detailsOf(noCourt)?.status).toBe('block');
    expect(noCourt.canExport).toBe(false);
    const noBench = gate(petition({ ...DETAILS, bench: '' }), defaultTpl);
    expect(detailsOf(noBench)?.status).toBe('warn');
    expect(detailsOf(noBench)?.detail ?? []).toContain('bench');
    expect(noBench.canExport).toBe(true);
    // On the Delhi High Court format the court heading is fixed: neither a blank court nor a blank bench is named.
    const delhi = gate(petition({ ...DETAILS, court: '', bench: '' }), template(1));
    expect(detailsOf(delhi)?.detail ?? []).not.toContain('court');
    expect(detailsOf(delhi)?.detail ?? []).not.toContain('bench');
    expect(delhi.canExport).toBe(true);
    // The guide's sentence says all of that, and never says a blank bench stops the download.
    const text = flatten(read('01-first-petition.md'));
    expect(text).toContain("Court and Bench start filled from the draft's court format.");
    expect(text).toContain('A detail left empty prints as a blank line, except a blank bench, which prints no line.');
    expect(text).toContain("The download stops while the court is blank, or while the deponent or the deponent's age, parentage and address are blank once the affidavit has text.");
    expect(text).toContain('On the Delhi High Court format the court heading is fixed and neither a blank Court nor a blank Bench stops the download.');
    expect(text).not.toContain('the download stops while the court, the bench');
  });
});
