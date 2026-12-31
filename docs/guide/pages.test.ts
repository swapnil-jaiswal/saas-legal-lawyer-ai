// The guide promises to quote the app exactly. This file holds it to that promise.
//
// For every page it checks three things:
//   1. the page exists and says what it is for;
//   2. the interface strings it must quote are quoted, and each one is really in
//      the app's own source (apps/web/src, and the message table in
//      packages/core/src that the app prints);
//   3. no other string in double quotes is invented. A quote the app does not
//      contain fails the page. The few quotes that are filled-in examples of a
//      message built from parts (a name, a count) are declared, with the reason,
//      in the page's `examples` list, and a page may declare only a few.
//
// The search reads the labels the app puts on screen: the text of every string
// literal and every run of text between two JSX tags. A quote is compared with a
// whole label, or a whole clause of one cut at punctuation or a placeholder. It
// is never matched as a bit of a longer word or phrase, so "Due" no longer passes
// because the screen says "Due date". Comments and code are not labels.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as ts from 'typescript';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

/** The source trees a quoted label may come from. */
const SOURCE_TREES = ['apps/web/src', 'packages/core/src'];

/** Files whose text is searched: the app's own code, never a test. */
const isSource = (path: string): boolean => /\.(ts|tsx)$/.test(path) && !/\.test\.(ts|tsx)$/.test(path);

const walk = (dir: string): string[] => {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...walk(path));
    else if (isSource(path)) found.push(path);
  }
  return found;
};

/**
 * Text with every run of white space turned into one space.
 *
 * JSX wraps a single sentence across two lines, and the browser prints one
 * space where the source has a newline. So a label is compared with the source
 * the way the screen would read it, not the way the file folds it.
 */
const flatten = (text: string): string => text.replace(/\s+/g, ' ');

/** Where a `${...}` inside a template literal stands, so a label with a placeholder stays one piece. */
const HOLE = '\u0001';

/** The labels one source file puts on screen: every string literal and every run of JSX text. */
const labelsOf = (path: string, text: string): string[] => {
  const kind = path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
  const labels: string[] = [];
  const add = (value: string): void => {
    const flat = flatten(value).trim();
    if (flat !== '') labels.push(flat);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) add(node.text);
    else if (ts.isTemplateExpression(node)) {
      let value = node.head.text;
      for (const span of node.templateSpans) value += `${HOLE}${span.literal.text}`;
      add(value);
    } else if (ts.isJsxText(node)) add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return labels;
};

/** Every source file, read once, with the labels it shows so a failure names the file. */
const SOURCES: readonly { path: string; labels: readonly string[] }[] = SOURCE_TREES.flatMap((tree) =>
  walk(join(ROOT, tree)).map((path) => ({
    path: path.slice(ROOT.length + 1),
    labels: labelsOf(path, readFileSync(path, 'utf8')),
  })),
);

/**
 * A message the app builds from a template: a digit run in the filled example may stand where the source has a
 * `{placeholder}`. Only digits are accepted, so a filled-in number example matches its template and nothing looser.
 */
const filledTemplate = (label: string): RegExp | null => {
  if (!/\d/.test(label)) return null;
  const body = label.split(/(\d+)/).map((part) =>
    /^\d+$/.test(part) ? '\\{[A-Za-z][A-Za-z0-9_]*\\}' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('');
  return new RegExp(body);
};

/** A character that may cut a label: punctuation or a symbol, never a letter, a digit or a space. */
const CUT = /[^\p{L}\p{N}\s]/u;

/** True when the quoted words begin at the start of the label or just after a cut. */
const startsAtCut = (label: string, at: number): boolean => {
  if (at === 0) return true;
  let i = at - 1;
  while (i >= 0 && /\s/.test(label[i] ?? '')) i -= 1;
  if (i < 0) return true;
  return label[i] === HOLE || CUT.test(label[i] ?? '');
};

/** True when the quoted words end the label, or end at a cut or a placeholder. */
const endsAtCut = (label: string, end: number, quoted: string): boolean => {
  if (end === label.length) return true;
  if (CUT.test(quoted[quoted.length - 1] ?? '')) return true;
  let i = end;
  while (i < label.length && /\s/.test(label[i] ?? '')) i += 1;
  if (i >= label.length) return true;
  return label[i] === HOLE || CUT.test(label[i] ?? '');
};

/** True when the quoted words are a whole label, or a whole clause of one cut at punctuation or a placeholder. */
const wholePart = (label: string, quoted: string): boolean => {
  for (let at = label.indexOf(quoted); at !== -1; at = label.indexOf(quoted, at + 1)) {
    if (startsAtCut(label, at) && endsAtCut(label, at + quoted.length, quoted)) return true;
  }
  return false;
};

/** The first source file that shows this label, or null when the app never shows it. */
export const shownIn = (label: string): string | null => {
  const wanted = flatten(label).trim();
  if (wanted === '') return null;
  const pattern = filledTemplate(wanted);
  for (const source of SOURCES) {
    for (const text of source.labels) {
      if (text === wanted || wholePart(text, wanted)) return source.path;
      if (pattern !== null && pattern.test(text.replaceAll(HOLE, '{x}'))) return source.path;
    }
  }
  return null;
};

/** The strings a page puts in double quotes, in the order they appear. */
export const quotedSpans = (text: string): string[] => {
  const spans: string[] = [];
  for (const match of text.matchAll(/"([^"\n]{2,160})"/g)) {
    const span = match[1] ?? '';
    if (!spans.includes(span)) spans.push(span);
  }
  return spans;
};

interface Example {
  quote: string;
  why: string;
}

interface PageSpec {
  file: string;
  subject: string;
  /** Plain phrases the page must carry: what it is about, in the page's own words. */
  mustSay: readonly string[];
  /** Interface strings the page cannot do without. Each must also be in the app. */
  mustQuote: readonly string[];
  /** Quotes that are filled-in examples of a message the app builds from parts. */
  examples?: readonly Example[];
}

/** A filled-in example of a button that carries a name or a count. */
const SAMPLE_NAME = 'Add Rovan Selk to register';
const SAMPLE_WORD = 'Add to Mirel Tandakar';

export const PAGES: readonly PageSpec[] = [
  {
    file: '01-first-petition.md',
    subject: 'the first petition in 20 minutes',
    mustSay: ['20 minutes', 'Brief', 'Draft', 'Authorities', 'Check and download'],
    mustQuote: ['Sign in to Arzi', 'Drafts', 'Create and open draft', 'The order and the facts', 'Check what will be sent', 'Confirm and send', 'Download Word file', 'Draft this section'],
  },
  {
    file: '02-sign-in.md',
    subject: 'signing in and the approved list',
    mustSay: ['approved list', 'office', 'Sign out'],
    mustQuote: [
      'Sign in to Arzi',
      'Checking your session...',
      'Use the Google account the office has approved for you.',
      'This account is not on the approved list. Ask the office to add it, then sign in again.',
      'Sign in with another Google account.',
      'Checking your account…',
    ],
  },
  {
    file: '03-order-and-facts.md',
    subject: 'pasting the order and the facts',
    mustSay: ['impugned order', 'bare facts'],
    mustQuote: [
      'Impugned order',
      'Bare facts',
      'Import pasted text',
      'Choose a file',
      'Keep imported text',
      'Discard imported text',
      'Add at least one party to the register.',
    ],
  },
  {
    file: '04-parties-and-hidden-names.md',
    subject: 'the parties and the hidden names',
    mustSay: ['Other spellings of this name', 'tokens', 'phone'],
    mustQuote: [
      'Party names and aliases in the register are masked before your text is sent to the AI model.',
      'Masked text',
      'Names not masked',
      'Possible names, please check',
      'Hide this word',
      'Try again',
      'Phone number',
      'Aadhaar-like number',
    ],
    examples: [
      { quote: SAMPLE_NAME, why: 'a filled-in example of the button that reads Add, the name, then to register' },
      { quote: SAMPLE_WORD, why: 'a filled-in example of the button that names the party chosen for the word' },
    ],
  },
  {
    file: '05-questions.md',
    subject: 'the questions the app asks',
    mustSay: ['Open questions', 'Answered questions', 'Contradictions'],
    mustQuote: ['Questions', 'Answer', 'Save answer', 'Dismiss', 'No open questions', 'Check for contradictions', 'Answer later', 'Next topic', 'Previous topic'],
  },
  {
    file: '06-sections-and-revising.md',
    subject: 'the sections and revising them',
    mustSay: ['Petition', 'Stay application', 'revision'],
    mustQuote: [
      'Reading view',
      'Edit sections',
      'Draft this section',
      'Tell Arzi what to change',
      'Redraft',
      'Approve',
      'Approved',
      'Stale',
      'What will be sent',
      'Make the preview again',
      'The app fills this in from the Brief when the file is made.',
    ],
  },
  {
    file: '07-basis-of-a-sworn-paragraph.md',
    subject: 'the basis of a sworn paragraph',
    mustSay: ['affidavit', 'verification'],
    mustQuote: [
      'Basis',
      'Choose…',
      'Personal knowledge',
      'Records',
      'Legal advice',
      'Basis of verification',
      'swear to these paragraphs.',
      'swears to these paragraphs.',
      'Choose a basis for each before drafting them.',
      'Choose a basis for each before drafting it.',
      'Check and download',
      'Before the file is written',
      'Basis of sworn paragraphs',
      'Blocked',
      'Edit sections',
      'Court and counsel',
      'Set every paragraph that has no basis to',
      'A paragraph that is sworn to has no basis. Open the Draft stage and choose one for every paragraph that still shows "Choose…" in the sections named here.',
    ],
  },
  {
    file: '08-authorities-and-the-four-checks.md',
    subject: 'the authorities and the four checks',
    mustSay: ['later treatment', 'four checks'],
    mustQuote: [
      'Search Indian Kanoon',
      'Add from a link',
      'Mark passage',
      'Identity',
      'Exact quotation',
      'Support for the point',
      'Later judicial treatment',
      'Not checked by the app',
      'Check citations',
      'Citation checks',
      'Citation checks passed',
      'Download blocked',
      'Citations need work: add the missing authorities to the list and correct or remove any quotation that does not match, then export again.',
      'Authorities',
      'Check and download',
    ],
  },
  {
    file: '09-annexures.md',
    subject: 'the annexures',
    mustSay: ['Annexure check', 'scanned'],
    mustQuote: [
      'Add annexure',
      'Description',
      'Attached',
      'Scanned',
      'Annexure check',
      'Open annexures',
      'This annexure is a scanned image, so its text was not read. Check it yourself.',
      'Number again in this order',
      'The numbers stay as they are, because the text refers to them.',
      'The text refers to these places. Correct those sentences yourself first.',
      'These places must be checked: their number now belongs to another annexure.',
      'The draft still prints the old wording. Read each sentence and correct it before the draft is downloaded.',
      'Annexures',
      'Brief',
      'Check and download',
    ],
  },
  {
    file: '10-the-word-file.md',
    subject: 'the Word file and what to check in Word',
    mustSay: ['Microsoft Word', 'update the fields', 'Press F9', 'index'],
    mustQuote: [
      'Before the file is written',
      'File name:',
      'The page column is empty when the file opens. Press Ctrl+A and then F9 in Word to fill it in. Annexure rows have no page number here, so write them in by hand.',
      'Blocked',
      'The file was written. It still needs this before you file it:',
      'Back up from the Backup view before you clear this browser. Nothing leaves this device.',
      'Print a page number on every page',
      'Place of the page number',
      'Number printed on the first page',
      'Bottom centre',
      'On pages {pages} the label or the page number was left off. Either it did not fit in the visible part of the page, or the label has letters or signs that the font cannot show.',
    ],
  },
  {
    file: '11-drafts-list-and-dates.md',
    subject: 'the drafts list and the dates',
    mustSay: ['Dates due', 'Due date', 'Next date', 'Hearing diary', 'damaged'],
    mustQuote: [
      'Dates due', 'Drafts', 'Status', 'Due date', 'Urgent', 'Next date', 'Note', 'Change dates', 'Overdue', 'Nothing due',
      'Create and open draft', 'Draft language', 'Dates', 'Hearing diary', 'Case diary', 'Date of hearing',
      'Order in short', 'Court or judge', 'What is to be done', 'Add an entry', 'Delete', 'Undo delete',
      'No diary entries yet.', 'Next date and note saved with the draft',
      'These entries stay in your own Drive with the draft and are not printed in the Word file',
      'The saved text is not sent to the service',
      'These drafts on this device are damaged and can\'t be opened.',
      'Their words are still stored here.',
      'Do not clear this browser\'s data.',
      'Draft without a title',
      'Save its words as a file',
      'I have the file: stop showing this',
    ],
  },
  {
    file: '12-phone-and-laptop.md',
    subject: 'the phone and the laptop',
    mustSay: ['Google Drive', 'bar at the foot'],
    mustQuote: [
      'Dates due',
      'Settings',
      'Connect Google Drive',
      'Sync now',
      'Syncing…',
      'Not synced yet',
      'Offline. Drafts will sync when the connection returns.',
      'Google Drive is not connected. Drafts stay on this device until you connect.',
      'Download Word file',
    ],
  },
  {
    file: '13-backup-and-restore.md',
    subject: 'the backup and the restore',
    mustSay: ['password', 'restore'],
    mustQuote: [
      'Export a backup',
      'Confirm password',
      'Export backup',
      'Download backup',
      'Keep the password somewhere safe. Without it the file cannot be opened.',
      'Import a backup',
      'Backup file',
      'Import backup',
      'Yes, add these drafts',
      'Cancel',
      'Wrong password. Check the password and try again. If the password is right, the file may be damaged, so try another copy of the backup.',
      'Request persistent storage',
    ],
  },
  {
    file: '14-monthly-limits.md',
    subject: 'the monthly limits',
    mustSay: ['drafts used', 'summaries and reviews used'],
    mustQuote: [
      'Loading usage…',
      'Usage is not available yet.',
      'Draft limit reached for this month. New drafts wait until next month.',
      'Summary and review limit reached for this month.',
      'You have used all the research searches your account allows this month.',
    ],
    examples: [{ quote: '3 of 20 drafts used, 17 left', why: 'a filled-in example of the line the meter builds from three counts' }],
  },
  {
    file: '15-what-the-app-never-does.md',
    subject: 'what the app never does',
    mustSay: ['file it', 'decide', 'invent'],
    mustQuote: [
      'A real name is still in the text. Mask every name before you send this.',
      'Every output is a first draft. Read it through and check it before you rely on it.',
      'Not checked by the app',
      'Text may not be sent to the model',
      'Some case details are empty. Fill them in under Brief, or the file will show a line to write on.',
    ],
  },
  {
    file: '16-when-something-goes-wrong.md',
    subject: 'what to do when something goes wrong',
    mustSay: ['Try again', 'offline'],
    mustQuote: [
      'Try again',
      'The relay cannot check your usage right now. Your drafts are safe on this device.',
      'Sync failed. Your drafts are safe on this device, try again.',
      'Offline. Drafts will sync when the connection returns.',
      'Your change was not saved. Your draft is as it was before. Try again.',
      'Something went wrong on our side. Try again, and tell the person who runs the app if it repeats.',
      'Close without saving the last change',
      'Check and download',
      'Authorities',
      "Arzi couldn't check for damaged drafts on this device.",
      'The file could not be saved. Try again.',
      'This could not be changed. Try again.',
      'Save its words as a file',
      'I have the file: stop showing this',
    ],
  },
  {
    file: '17-before-you-sign.md',
    subject: 'the list to read before you sign',
    mustSay: ['before you sign', 'Basis', 'annexure'],
    mustQuote: ['Basis', 'Annexure check', 'Download blocked', 'Try again', 'Check and download'],
  },
  {
    file: '18-document-types.md',
    subject: 'the document types and their layout',
    mustSay: ['nineteen', 'placeholder', 'lawyer', 'limitation'],
    mustQuote: [
      'Case title',
      'Document type',
      'Paper size',
      'Create and open draft',
      'Not yet confirmed',
      'Writ petition',
      'Stay application',
      'Miscellaneous application',
      'Condonation of delay',
      'Early hearing application',
      'Amendment application',
      'Substitution application',
      'Notice under section 106 of the Transfer of Property Act',
      'Notice under section 138 of the Negotiable Instruments Act',
      'Replication to a written statement',
      'Rejoinder to a replication',
      'EVIDENCE AFFIDAVIT',
      'First appeal',
      'Second appeal',
      'First appeal from order',
      'Special appeal',
      'Check and download',
      'Download Word file',
      'Brief',
      'Court and counsel',
      'Dates this document type asks for',
      'The app does not work out limitation. Check the limitation period and any delay yourself before you file.',
    ],
  },
  {
    file: '19-tracker-and-week.md',
    subject: 'the tracker and the week',
    mustSay: ['Monday', 'Overdue drafts', 'filters'],
    mustQuote: [
      'Drafts',
      'List',
      'Tracker',
      'Week',
      'View',
      'Draft',
      'Document type',
      'Court',
      'Status',
      'Due',
      'Next date',
      'Order note',
      'Due from',
      'Due to',
      'Urgent only',
      'Any',
      'Clear',
      'Overdue',
      'Due date',
      'This week',
      'Week of {monday} to {sunday}',
      'Nothing is due on this day.',
      'Overdue drafts',
      'No drafts yet.',
      'Filed',
      'Archived',
      'Overview',
      'Brief',
      'Authorities',
      'Check and download',
    ],
  },
  {
    file: '20-hindi.md',
    subject: 'Hindi screens and the language of a draft',
    mustSay: ['two settings', 'native speaker', 'Unicode'],
    mustQuote: [
      'Settings',
      'Interface language',
      'Draft language',
      'English',
      'हिन्दी',
      'Write numbers in Devanagari',
      'The draft language and the numerals apply to new drafts. A draft keeps the language and the numerals it was made with, so changing these never alters a draft you already have.',
      'What will be sent',
      'This request asks for the text in Hindi.',
      'इस डिवाइस पर ये मसौदे खराब हो गए हैं और खुल नहीं सकते।',
      'इसके शब्द फ़ाइल में सहेजें',
      'केस डायरी',
      'प्रविष्टि जोड़ें',
      'हटाना वापस लें',
      'हर पृष्ठ पर पृष्ठ संख्या छापें',
    ],
  },
  {
    file: '21-reading-a-document.md',
    subject: 'reading a document',
    mustSay: ['150 pages', '15 a month', 'addresses', 'spellings', 'follow-ups', 'judgment', 'over the foot of a PDF page'],
    mustQuote: [
      'The order and the facts',
      'Summarise a document',
      'Summary',
      "Review of the other side's draft",
      'Nothing was found under this heading.',
      'Missing documents',
      'Second paper to compare (optional)',
      'In the second paper:',
      'See what will be sent',
      'This is exactly the text that leaves the browser. Nothing else from the file is sent.',
      'Confirm and send',
      'Not found in the document',
      'Hide this word',
      'Names that are not in the register, addresses and numbers are not hidden by themselves. Hide them with the word box.',
      'Hide all of these',
      'All summaries and reviews for this month are used. The count starts again on the first day of next month, at half past five in the morning.',
      'Text as it was sent',
      'This is the earlier result. The last run failed, so nothing here has changed.',
      'An AI made working note. Check every point against the document before you rely on it.',
    ],
  },
  {
    file: '22-dictate.md',
    subject: 'the "Dictate" button',
    mustSay: ['office has switched', 'numbers, dates, sections and names', 'Dictated text to check', 'हिंदी में', 'Devanagari',
      'before you start', 'still uses its seconds'],
    mustQuote: [
      'Dictate',
      'Before you start',
      'Arzi does not store the sound.',
      'Names you speak are not masked in the sound.',
      'Continue',
      'Not now',
      'English',
      'Hindi (beta)',
      'Mixed',
      'Stop',
      'Listening',
      'Writing what you said…',
      'Ready to review',
      'Dictated text to check',
      'Insert',
      'Discard',
      'Undo insert',
      'Retry (counts again)',
      'Type instead',
      'Your time for dictation today is used up. Come back tomorrow.',
    ],
  },
  {
    file: '23-filed-under.md',
    subject: 'the provision a document is filed under',
    mustSay: ['applications', 'appeals', 'notices', 'stay application', 'advocate'],
    mustQuote: [
      'Brief',
      'Questions about the case',
      'Questions this document type asks',
      'Filed under (section, order or rule, and the Act)',
      'UNDER',
      'Check and download',
      'Filed under',
      'Blocked',
      'The provision this document is filed under is not filled in. Enter it in Filed under, then export again.',
    ],
    examples: [
      { quote: 'Fix this in Brief', why: 'a filled-in example of the repair button that names the stage the check is fixed on' },
    ],
  },
  {
    file: '24-counter-affidavit.md',
    subject: 'the counter affidavit',
    mustSay: ['Counter affidavit', 'Preliminary submissions', 'Para-wise reply to the writ petition', 'Verification', 'deponent'],
    mustQuote: [
      'Create and open draft',
      'Other document types',
      'Document type',
      'Case title',
      'Counter affidavit',
      'Not yet confirmed',
      'Petitioner',
      'Respondent',
      'Preliminary submissions',
      'Para-wise reply to the writ petition',
      'Verification',
      'Brief',
      'Questions about the case',
      'Questions this document type asks',
      'Which writ petition this answers',
      'Whether the deponent is the respondent or an officer authorised by the respondent',
      'Court and counsel',
      'Dates this document type asks for',
      'Date of filing',
      'Draft',
      'Draft this section',
      'Basis',
      'Personal knowledge',
      'Records',
      'Legal advice',
      'Check and download',
    ],
  },
  {
    file: '25-interim-relief-application.md',
    subject: 'the interim relief application',
    mustSay: ['Interim relief application', 'Application', 'Prayer', 'Affidavit in support', 'Applicant', 'Opposite party', 'Urgency'],
    mustQuote: [
      'Create and open draft',
      'Other document types',
      'Document type',
      'Case title',
      'Interim relief application',
      'Not yet confirmed',
      'Applicant',
      'Opposite party',
      'Application',
      'Prayer',
      'Affidavit in support',
      'Brief',
      'Questions about the case',
      'Questions this document type asks',
      'In which pending case is this application filed?',
      'What interim relief is sought?',
      'Filed under (section, order or rule, and the Act)',
      'Urgency',
      'Draft',
      'Basis',
      'Personal knowledge',
      'Records',
      'Legal advice',
    ],
  },
  {
    file: '26-page-margins.md',
    subject: 'page margins',
    mustSay: ['inches', '0.25', '3 inches', 'comma', 'court default'],
    mustQuote: [
      'Check and download',
      'Export',
      'Paper size',
      'Margins (inches)',
      'Top',
      'Bottom',
      'Left',
      'Right',
      'Enter 0.25 to 3 inches.',
      'Reset to court default',
      'Your margin change was not saved. The draft still prints with the last margins saved.',
      'The margins you entered leave too little room for the text, so the file prints with the margins from the page settings.',
    ],
  },
  {
    file: '27-legal-paper.md',
    subject: 'Legal (F.S.) paper',
    mustSay: ['Legal (F.S.)', 'A4', 'Lucknow Bench', 'Delhi High Court', 'paper'],
    mustQuote: [
      'Create and open draft',
      'More choices',
      'Paper size',
      'Legal (F.S.)',
      'A4',
      'Lucknow Bench',
      'Delhi High Court',
      'Check and download',
      'Export',
    ],
  },
  {
    file: '28-one-pdf-per-application.md',
    subject: 'one PDF per application',
    mustSay: ['One PDF per application', 'Filed with', 'Main petition', 'annexure', 'PDF', 'JPEG', 'PNG'],
    mustQuote: [
      'One PDF for e-filing',
      'One PDF per application',
      'One file for the whole filing',
      'Settings for this filing',
      'Main petition',
      'The finished Word file, saved as PDF',
      'Make the PDF',
      'That file is not a PDF, a JPEG or a PNG. Save it in one of those kinds and add it again.',
      'This joins the files here in this browser. Nothing is uploaded and nothing is sent to the service.',
      'These annexures have no application of their own, so they go with the main petition PDF. Assign each one to an application:',
      'Add its principal paper to make its own PDF.',
      'Filed with',
      'Checks before the file is made',
      'Pass',
      'Check this',
      'Cannot file',
      'Fix what is listed before making the file.',
      'Look through the finished PDF page by page before you file it. Check every page, every label and every signature yourself. The app cannot check them for you.',
      'Sign each PDF with your own digital signature before e-filing. Arzi does not sign files.',
      'Stay application',
      'Miscellaneous application',
      'Interim relief application',
      'Check and download',
    ],
  },
  {
    file: '29-injunction-application.md',
    subject: 'the injunction application for a suit',
    mustSay: ['temporary injunction', 'Section 151', 'Plaintiff', 'Defendant', 'verification'],
    mustQuote: [
      'Application for temporary injunction',
      'Filed under (section, order or rule, and the Act)',
      'Order XXXIX Rules 1 and 2 read with Section 151 of the Code of Civil Procedure, 1908',
      'Section 151 is optional; it asks the court to use its inherent power.',
      'Court',
      'Suit number and date of filing',
      'Is an ex parte ad interim order sought?',
      'Plaintiff',
      'Defendant',
      'Prima facie case',
      'Balance of convenience',
      'Irreparable injury',
      'Affidavit in support',
      'Check and download',
      'Before the file is written',
      'Blocked',
      'A required answer for this document type is empty. Fill in the answers named here, then export again.',
      'The provision this document is filed under is not filled in. Enter it in Filed under, then export again.',
      'Some required sections have no text yet. Write them, or file without them if the court allows it.',
      'An affidavit has text but its verification is empty, so the file would be sworn without one. Write the verification in its section, then export again.',
    ],
  },
  {
    file: '30-shusha-keys.md',
    subject: 'typing Hindi with Shusha keys',
    mustSay: ['Shusha', 'Alt and J', 'nukta', 'danda', 'pasted', 'Unicode'],
    mustQuote: [
      'Type Hindi with Shusha keys',
      'Shusha: Off',
      'Shusha: On',
      'Press Alt and J to turn it on or off.',
      'Type Hindi with English letters',
      'The Shusha typewriter key layout: the short i matra is typed before its consonant and the reph after its syllable. The draft is saved in Unicode Devanagari (Mangal).',
      'Convert the pasted text with Shusha keys',
      'A comma after a letter that takes a nukta (k, K, ga, ja, D, Z, f) adds the nukta; anywhere else it types a plain comma.',
      'A second comma straight after that nukta removes the nukta and leaves the plain letter followed by a plain comma (ek,, ends with the letter and a comma).',
      'A full stop after a letter becomes a danda; after a digit or anywhere else it stays a plain full stop (1.5 and 1.).',
      'A second full stop straight after a freshly typed danda replaces it with a plain full stop.',
      'Shusha key chart',
      'You type',
      'It gives',
      'Close the Shusha key chart',
    ],
  },
  {
    file: '31-admin-page.md',
    subject: 'the admin page',
    mustSay: ['shared limits', 'alert', 'Pause all AI', 'Resume as before', 'advocate note', 'action log'],
    mustQuote: [
      'Arzi Admin',
      'Change limit',
      'Drafting limit for everyone together, per month',
      'Indian Kanoon limit for everyone together, per month',
      'Dictation limit for everyone together, per day',
      'New limit in dollars',
      'New limit in minutes',
      'Enter whole minutes.',
      'Back to the default',
      'Limit changed.',
      'This is the default.',
      'Set here on the admin page.',
      'Lowest allowed:',
      'Highest allowed:',
      'The highest is a server setting.',
      'It starts again every day at 05:30 IST (midnight UTC).',
      'per day, starts again at 5:30 AM IST',
      'of this month\'s limit',
      'has reached this month\'s limit',
      'of today\'s limit',
      'has reached today\'s limit',
      'Pause all AI',
      'Resume as before',
      'Pause drafting, Indian Kanoon and dictation for everyone now?',
      'Yes, pause all AI',
      'Put the three switches back as they were before the pause?',
      'Yes, resume as before',
      'paused all AI',
      'put the switches back as before the pause',
      'Advocate note',
      'Save note',
      'Remove note',
      'Note saved.',
      'Note removed.',
      'Plain text on one line, no links, at most 120 characters.',
      'Do not enter client names or case details.',
      'Last actions',
      'Show all',
      'Older',
      'No actions yet.',
      'changed the note of',
      'Drafting allowance',
      'The allowance starts with the first draft.',
      'Ended on',
      'Renew with changes',
      'Keep these values for this advocate',
      'Renew with these values',
      'Enter dollars with at most two decimals, for example 12.50.',
      'Enter a whole number of drafts.',
      'Enter a whole number of days.',
      '0 means no limit of this kind.',
      'Set at least one of dollars, drafts or days.',
      'No limit',
      'Dollars in one hour will have no limit.',
      'Safety limits',
      'Dollars for one document',
      'Dollars in one hour',
      'Dollars in one day (India time)',
      'Drafts in one day (India time)',
      'Renew the allowance by itself when it ends',
      'Set for this advocate.',
      'Dollars for one document is above dollars in one hour. You can still save.',
      'Dollars in one hour is above dollars in one day (India time). You can still save.',
      'Save these changes for all advocates?',
      'Yes, save these changes',
      'Limits reached',
      'Only a trial count: nobody was stopped.',
      'Last time',
      'Dollars of the allowance',
      'Drafts of the allowance',
      'Days of the allowance',
      'Dollars on one document',
      'Dollars in one day',
      'Drafts in one day',
      'Would have stopped',
      'No limit has been reached.',
      'Past allowances',
      'Rule changed',
      'Requests for more',
      'Yes, renew',
      'Yes, not now',
      'Ended because',
      'Days used',
      'Dollars used up',
      'Drafts used up',
      'Time was over',
      'Renewed early',
      'Access removed',
      'No past allowance yet.',
      'Reset a counter',
      'Choose the counter to reset',
      'No counters to reset.',
      'Reset counter',
      'Money already spent stays counted.',
      'Yes, reset',
    ],
    examples: [
      {
        quote: 'Drafting has used 76% of this month\'s limit',
        why: 'a filled-in example of the start of the alert line the banner builds for one service',
      },
    ],
  },
  {
    file: '32-your-allowance.md',
    subject: 'the drafting allowance',
    mustSay: ['drafting allowance', 'first draft', 'safety limits', 'India time', 'Request more', 'five requests'],
    mustQuote: [
      'You have reached one of your drafting limits. Your finished work is saved. Ask your administrator if you need more.',
      'Your drafting allowance is used up. You can still open, edit and download your drafts.',
      'This document has reached its safety limit. Ask for more if you need to go on.',
      'You have reached the limit for one hour.',
      "You have reached today's limit.",
      'This document has reached its limit.',
      'You have reached the limit for one day.',
      'Your allowance is used up.',
      'This stays so until your administrator renews it.',
      'midnight',
      'Please check that this is the right document.',
      'Read the document',
      'Choose another',
      'Request more',
      'Send request',
      'Cancel',
      'Do not enter client names or case details.',
      'Your request was sent. You will be able to go on once it is approved.',
      'The request could not be sent. Please try again.',
    ],
  },
  {
    file: '33-admin-allowances.md',
    subject: 'drafting allowances and safety limits on the admin page',
    mustSay: [
      'drafting allowance',
      'first draft',
      'whichever comes first',
      'Renew with changes',
      'Renew with these values',
      'Safety limits',
      'India time',
      '0 means no limit',
      'Reset a counter',
      'Requests for more',
      'Not now',
      'Past allowances',
      'nobody was stopped',
    ],
    mustQuote: [
      'Drafting allowance',
      'The allowance starts with the first draft.',
      'Began',
      'Ended on',
      'Renew',
      'Cancel',
      'Renew with changes',
      'Dollars',
      'Drafts',
      'Days',
      'Renew with these values',
      'Keep these values for this advocate',
      'Enter dollars with at most two decimals, for example 12.50.',
      'Enter a whole number of drafts.',
      'Enter a whole number of days.',
      '0 means no limit of this kind.',
      'No limit',
      'Set at least one of dollars, drafts or days.',
      'Renew the allowance by itself when it ends',
      'Safety limits',
      'Dollars for one document',
      'Dollars in one hour',
      'Dollars in one day (India time)',
      'Drafts in one day (India time)',
      'Save',
      'Save these changes for all advocates?',
      'Yes, save these changes',
      'This is the default.',
      'Set for this advocate.',
      'Not saved yet.',
      'Back to the default',
      'Dollars for one document is above dollars in one hour. You can still save.',
      'Dollars in one hour is above dollars in one day (India time). You can still save.',
      'At this limit even one long call can be refused. You can still save.',
      'Dollars in one hour will have no limit.',
      'Reset a counter',
      'Choose the counter to reset',
      'Dollars in one day',
      'Drafts in one day',
      'Dollars on one document',
      'No counters to reset.',
      'Reset counter',
      'Money already spent stays counted.',
      'Yes, reset',
      'Requests for more',
      'Asked on',
      'No figures yet',
      'Not now',
      'Yes, renew',
      'Yes, not now',
      'Past allowances',
      'Period',
      'From',
      'To',
      'Ended because',
      'Spent',
      'Average per draft',
      'Days used',
      'Dollars used up',
      'Drafts used up',
      'Time was over',
      'Renewed early',
      'Access removed',
      'Rule changed',
      'Show all',
      'No past allowance yet.',
      'Limits reached',
      'Would have stopped',
      'Only a trial count: nobody was stopped.',
      'The rule is off now: counts from now on are only a trial.',
    ],
  },
  {
    file: '34-case-register.md',
    subject: 'the case register',
    mustSay: [
      'behind a switch',
      'Nothing enters the register by itself',
      'does not write a summary',
      'people list',
      'bare-facts ticks',
      'Two identical edits',
      'हिंदी में',
      'translator: check',
    ],
    mustQuote: [
      'Add to a case',
      'Start a new case',
      'Name of the case',
      "Join '{paper}' to the case '{case}' with {count} papers",
      'Add to case register',
      'Our fact',
      'Admitted by the other side',
      'The other side says',
      'Disputed',
      'By whom',
      'Say by whom and where.',
      'True as on',
      'In force',
      'Stayed',
      'Modified',
      'Set aside',
      'Not known',
      'Final',
      'Interim',
      'Court',
      'Reference',
      'New entry',
      'Change this entry',
      'Take off the list',
      'Earlier versions',
      'The earlier words were wrong',
      'Things have changed since',
      'An order changed the position',
      'Taken off the list',
      'Changed in the case register',
      'Words in this paper',
      'Words in the register',
      'Use the new words',
      "Keep this paper's words",
      'Add the new fact beside the old one',
      'Take this fact out of the paper',
      'This paper is filed. Consider whether a correction needs to be moved.',
      'Open the register to settle it',
      'Check and download',
      'Also put this in the case register?',
      'Hide these names in every paper of the case',
      'Take out of this case',
      'Put back into this case',
      'No longer in this case',
      'Delete this case',
      'From the case register',
      "Delete the register of '{case}' with {entries} entries and unlink {papers} papers on all devices? The papers stay.",
      'A case holds at most {max} entries. This one has {count}.',
      'This device',
      'Another device',
      'Use these words',
      'Type other words',
      'Two devices changed this entry. Settle it first.',
      'Settle it first',
      'Cannot be read in full',
      'The register of this case is not on this device. Sync first.',
      'New paper from this case',
      'Register last synced {when}',
      'From the case register',
      'What you tick here will be used as a confirmed fact of this paper. A ticked date goes into the list of dates as it stands.',
      'Use as the impugned order of this paper',
      'Use as a row in the list of dates',
      'This paper already has an order: {order}',
      'This entry has changed. Read the new words and tick it again.',
      'In this paper, not yet in the register',
      'Case register flags',
      'Sections resting on replaced words',
    ],
  },
  {
    file: '35-new-papers.md',
    subject: 'the new papers',
    mustSay: ['Coming soon. This is switched off for now.', 'has not yet confirmed', 'impleadment', 'vakalatnama'],
    mustQuote: [
      'Create and open draft',
      'Other document types',
      'Document type',
      'Questions about the case',
      'Questions this document type asks',
      'Affidavit in support',
      'Verification',
      'Date of filing',
      'Applicant',
      'Opposite party',
    ],
  },
  {
    file: '36-cheque-dates.md',
    subject: 'the cheque dates',
    mustSay: ['Coming soon. This is switched off for now.', 'has not yet confirmed', 'Do not rely on this day', 'calendar file'],
    mustQuote: ['Brief', 'Court and counsel', 'Dates this document type asks for', 'Download Word file', 'Check and download'],
  },
  {
    file: '37-sample-case.md',
    subject: 'the sample case',
    mustSay: ['made up', 'fair price shop licence', 'verification', 'SAMPLE, NOT FOR FILING'],
    mustQuote: ['Open a sample case', 'Start your first draft', 'Sample', 'Start my own draft', 'SAMPLE, NOT FOR FILING'],
  },
];

/** How many quotes a page may excuse as a filled-in example. */
const MAX_EXAMPLES = 3;

const read = (file: string): string => readFileSync(join(HERE, file), 'utf8');

describe('the guide pages', () => {
  it('has one page for each subject of the brief', () => {
    expect(PAGES).toHaveLength(37);
    expect(new Set(PAGES.map((page) => page.file)).size).toBe(PAGES.length);
  });

  for (const page of PAGES) {
    describe(page.file, () => {
      it(`is a page about ${page.subject}`, () => {
        const text = read(page.file);
        expect(text.startsWith('# ')).toBe(true);
        expect(text.split('\n')[0]?.toLowerCase()).toContain(page.subject.toLowerCase().split(' ').slice(-2).join(' '));
        for (const phrase of page.mustSay) expect(text, `${phrase} is missing`).toContain(phrase);
      });

      it('quotes the interface strings it cannot do without, as the app shows them', () => {
        const text = read(page.file);
        for (const label of page.mustQuote) {
          expect(text, `${label} is not quoted`).toContain(`"${label}"`);
          expect(shownIn(label), `${label} is quoted but the app does not show it`).not.toBeNull();
        }
      });

      it('puts no other string in quotes unless the app shows it', () => {
        const text = read(page.file);
        const declared = new Set([...page.mustQuote, ...(page.examples ?? []).map((example) => example.quote)]);
        const stray = quotedSpans(text).filter((span) => !declared.has(span) && shownIn(span) === null);
        expect(stray).toEqual([]);
      });

      it('declares only a few filled-in examples, each with a reason', () => {
        const examples = page.examples ?? [];
        expect(examples.length).toBeLessThanOrEqual(MAX_EXAMPLES);
        for (const example of examples) expect(example.why.length).toBeGreaterThan(10);
      });

      it('quotes the screen it describes, not a summary of it', () => {
        // A page that quoted nothing could pass every test above; this one says it may not.
        expect(quotedSpans(read(page.file)).length).toBeGreaterThanOrEqual(5);
        expect(page.mustQuote.length).toBeGreaterThanOrEqual(4);
      });
    });
  }

  it('lists every page in the README, in the order it is meant to be read', () => {
    const readme = read('README.md');
    for (const page of PAGES) expect(readme, `${page.file} is not linked`).toContain(`(${page.file})`);
    const listed = [...readme.matchAll(/\((\d\d-[a-z-]+\.md)\)/g)].map((match) => match[1]);
    expect(listed).toEqual(PAGES.map((page) => page.file));
  });
});

describe('the first petition page and the basis', () => {
  const text = read('01-first-petition.md');

  it('asks for the basis after drafting, not before the verification is drafted', () => {
    expect(text).not.toContain('before you draft the "Verification"');
    expect(text).toContain('After drafting a section, choose a basis for each paragraph on its card.');
  });
});

describe('the dictate page', () => {
  const text = read('22-dictate.md');
  const hindiAt = text.indexOf('## हिंदी में');
  const hindi = text.slice(hindiAt, text.indexOf('Next:', hindiAt));

  it('says the language list is in the dictation bar, not the header, and is locked while it records', () => {
    const bar = text.indexOf('The bar that opens while you dictate holds the language list');
    const press = text.indexOf('Press "Dictate"');
    expect(bar).toBeGreaterThanOrEqual(0);
    expect(press).toBeGreaterThan(bar);
    expect(text).not.toContain('choose the language in the workspace header');
    expect(text).toContain('cannot be changed while Arzi records');
  });

  it('names the one Dictate button, where it sits, and lists the boxes that take dictation, and only those', () => {
    const flat = text.replace(/\s+/g, ' ');
    expect(flat).toContain('one "Dictate" button for the whole draft');
    expect(flat).toContain('in the workspace header on a laptop and at the bottom of the screen on a phone or a touch tablet');
    expect(flat).toContain(
      'the section instruction, the paragraph editor, each fact, each chronology event and each question answer',
    );
    expect(flat).toContain(
      "the box for the impugned order, the box for the bare facts, each interview answer, the interim relief, the diary's order note and to-do and the description of an annexure or a party",
    );
    expect(flat).not.toContain('court or judge');
  });

  it('says Mixed is sent as Hindi, so English words may come back in Devanagari letters', () => {
    expect(text).toContain('"Mixed" is sent as Hindi');
    expect(text).toContain('English words may come back in Devanagari letters');
  });

  it('says a failed part still uses seconds', () => {
    expect(text).toContain('A part that failed still uses its seconds');
  });

  it('uses the screen word बोलकर लिखना in Hindi and ends every Hindi sentence with the danda', () => {
    expect(hindi).toContain('बोलकर लिखना');
    expect(hindi).not.toContain('डिक्टेशन');
    expect(hindi).not.toContain('.');
    expect(hindi.trim().endsWith('।')).toBe(true);
  });
});

describe('the quote check itself', () => {
  it('finds a label the app really shows', () => {
    // The words live in the interface catalogue now, so the check points at their new home and stays as strict: the
    // sentence is still found in a source file, and the file it is found in is still named.
    expect(shownIn('This account is not on the approved list. Ask the office to add it, then sign in again.')).toBe(
      'packages/core/src/i18n-areas/backup.ts',
    );
  });

  it('refuses a label that reads like the app but is not in it', () => {
    expect(shownIn('Send the draft now')).toBeNull();
  });

  it('reads quoted spans out of a page, once each', () => {
    expect(quotedSpans('Press "Try again" and then "Try again", not "something else".')).toEqual([
      'Try again',
      'something else',
    ]);
  });
});

// A check that always answers yes is worse than no check, so these tests attack it
// from the other side: a label one word away, a label with another apostrophe, a
// quote that is not there at all. Each must be refused.
describe('the quote check, attacked', () => {
  it('has the app in front of it at all', () => {
    expect(SOURCES.length).toBeGreaterThan(80);
    expect(SOURCES.some((source) => source.path === 'apps/web/src/app/App.tsx')).toBe(true);
  });

  it('does not take this guide for the app', () => {
    expect(shownIn('Your first petition in 20 minutes')).toBeNull();
    expect(shownIn('the parties and the hidden names')).toBeNull();
  });

  it('refuses a label one word away from the app', () => {
    expect(shownIn('This account is not on the approved list. Ask the office to add it, then sign in later.')).toBeNull();
  });

  it('refuses a label that is only a part of a longer one', () => {
    expect(shownIn('Draft this section')).not.toBeNull();
    expect(shownIn('Draft this sec')).toBeNull();
    expect(shownIn('Dates due')).not.toBeNull();
    expect(shownIn('ate')).toBeNull();
  });

  it('refuses a label with another apostrophe than the app prints', () => {
    expect(shownIn("Part of a party's name is still visible:")).not.toBeNull();
    expect(shownIn('Part of a party’s name is still visible:')).toBeNull();
  });

  it('refuses a label with a letter changed or a word dropped', () => {
    expect(shownIn('Google Drive is not connected. Drafts stay on this device until you connect.')).not.toBeNull();
    expect(shownIn('Google Drive is not connected. Drafts stay on this device until you connect')).not.toBeNull();
    expect(shownIn('Google Drive is not connected. Drafts stay on this device till you connect.')).toBeNull();
  });

  it('reads a quote only when it is whole', () => {
    expect(quotedSpans('a "" b')).toEqual([]);
    expect(quotedSpans('a "b')).toEqual([]);
    expect(quotedSpans('"across\ntwo lines"')).toEqual([]);
  });

  it('counts a label that JSX folds over two lines, the way the screen prints it', () => {
    // The source wraps this sentence; the screen prints one space, so the guide may quote it whole.
    // The sentence lives in the citations area of the catalogue now, wrapped the same way, so the check keeps its
    // strictness and names the new home.
    expect(shownIn('Download stays blocked until each citation is confirmed against a passage from the identified judgment.'))
      .toBe('packages/core/src/i18n-areas/citations.ts');
  });

  it('holds the example budget, so no page can excuse its way out', () => {
    const excused = PAGES.reduce((total, page) => total + (page.examples?.length ?? 0), 0);
    expect(excused).toBeLessThanOrEqual(5);
  });
});

describe('the diary sentences the screen never shows', () => {
  // The app holds two diary sentences that no screen prints. The quote check finds them in the catalogue, so only this
  // test keeps the guide from quoting them as the screen's words.
  it('does not quote the next-date sentence or the limitation sentence as screen words', () => {
    const text = read('11-drafts-list-and-dates.md');
    expect(text).not.toContain('"The latest next date fills the tracker next date unless you set another."');
    expect(text).not.toContain('"The app does not work out a limitation date from a hearing. Check it yourself."');
  });
});

describe('the old tab names', () => {
  it('sends the advocate to no tab of stages 3 to 5, in English or Hindi', () => {
    const OLD = /\b(Entry|Questions|Sections|Preview|Export|Authorities) tab\b|(प्रविष्टि|प्रश्न|खंड|निर्यात|पूर्वावलोकन|प्राधिकार) टैब/;
    for (const file of ['05-questions.md', '06-sections-and-revising.md', '07-basis-of-a-sworn-paragraph.md',
      '10-the-word-file.md', '15-what-the-app-never-does.md', 'README.md']) {
      expect(read(file), file).not.toMatch(OLD);
    }
  });
});
