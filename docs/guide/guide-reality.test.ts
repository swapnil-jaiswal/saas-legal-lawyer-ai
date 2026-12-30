// The quote check in pages.test.ts only proves that a word appears somewhere in the source.
// These checks prove the guide names the screens the app actually draws, and lists every
// document type the question really belongs to.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { COURT_TEMPLATES, DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DELHI_HC_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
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

describe('the court choice on the new-draft form', () => {
  // NewDraftForm.tsx: a paper shows the court choice when its layout prints a cause title or a stay title and it
  // carries no cause-title questions of its own.
  const showsCourt = (definition: (typeof ALL_DEFINITIONS)[number]): boolean =>
    definition.causeTitleQuestions === undefined &&
    definition.layout.some((slot) => slot.kind === 'part' && (slot.part === 'cause_title' || slot.part === 'stay_title'));
  const hiddenCourt = ALL_DEFINITIONS.filter((definition) => !showsCourt(definition)).map((definition) => definition.id);

  it('hides the court choice on the two suit papers with their own court answers and the two notices', () => {
    expect([...hiddenCourt].sort()).toEqual(['evidence_affidavit', 'injunction_application', 'notice_ni_138', 'notice_tpa_106']);
    const form = readFileSync(join(ROOT, 'apps/web/src/features/drafts/NewDraftForm.tsx'), 'utf8');
    expect(form).toContain('if (definition.causeTitleQuestions !== undefined) return false;');
  });

  it('says the injunction application and the evidence affidavit hide the choice for their own court answers and the notices for having no court line', () => {
    for (const id of ['injunction_application', 'evidence_affidavit']) {
      const suitPaper = ALL_DEFINITIONS.find((definition) => definition.id === id)!;
      expect(suitPaper.causeTitleQuestions).toEqual({ court: 'court', suitNumber: 'suit_number' });
    }
    for (const id of ['notice_ni_138', 'notice_tpa_106']) {
      const notice = ALL_DEFINITIONS.find((definition) => definition.id === id)!;
      expect(notice.layout.some((slot) => slot.kind === 'part' && (slot.part === 'cause_title' || slot.part === 'stay_title'))).toBe(false);
    }
    const text = flatten(read('18-document-types.md'));
    expect(text).not.toContain('The court choice is hidden only on "Application for temporary injunction" and the two notices, which print no court line.');
    expect(text).toContain('The court choice is hidden on "Application for temporary injunction" and "EVIDENCE AFFIDAVIT", which ask for their own court and suit number, and on the two notices, which print no court line.');
  });

  it('says beside the type picker that a stay application shows the court choice', () => {
    expect(showsCourt(ALL_DEFINITIONS.find((definition) => definition.id === 'stay')!)).toBe(true);
    const text = flatten(read('18-document-types.md'));
    expect(text).not.toContain('A stay application and every other type keep no court choice.');
    expect(text).toContain('The form also asks for the "Court" on a writ petition, a stay application and the other types whose layout prints a court line.');
  });

  it('says in the Delhi High Court section that the court choice is not limited to a writ petition', () => {
    const text = flatten(read('18-document-types.md'));
    expect(text).not.toContain('The form shows the court choice only for a writ petition.');
    expect(text).toContain('The form shows the court choice for a writ petition, a stay application and the other types that print a court line.');
  });

  it('says on page 27 that the paper follows the court chosen and the hidden types start on Legal (F.S.)', () => {
    const delhi = COURT_TEMPLATES.find((template) => template.id === DELHI_HC_COURT_TEMPLATE_ID);
    expect(delhi?.defaultPaperSize).toBe('A4');
    expect(DEFAULT_TEMPLATE.defaultPaperSize).toBe('legal');
    const text = flatten(read('27-legal-paper.md'));
    expect(text).not.toContain('A stay application and the other document types keep no court choice and start on "Legal (F.S.)".');
    expect(text).toContain('The paper follows the court chosen on the form: a paper made for "Delhi High Court" starts on "A4".');
    expect(text).toContain('The court choice is hidden on "Application for temporary injunction", "EVIDENCE AFFIDAVIT" and the two notices; those types start on "Legal (F.S.)".');
  });
});
