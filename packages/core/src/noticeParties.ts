// The fixed opening and closing blocks of a notice: the date line, the addressee block, Sir/Madam with the fixed
// opening sentence, and the advocate's or sender's closing block. They stand outside the model-written sections, so
// the body of the notice keeps only the advocate's own words. One rule for the builder, the parts builder, the
// printed-text checks and the checks of what reaches the page. Invented data only in the tests.
import type { DocBlock, DocParagraph, DocRun, DocSection, ExportWarning } from './document';
import type { DocTypeDefinition } from './doctype';
import type { BlockAlign } from './courtFormat';
import type { DocumentId, MatterBodyV1, Party } from './matter';
import type { PrintedText } from './printedTexts';
import { ALL_DEFINITIONS } from './doctypes';
import { docAnswerOf } from './docAnswers';
import { draftNumerals } from './draftLanguage';
import { applyNumeralScript } from './devanagari';
import { dateInWords } from './dateWords';
import { isIsoDate } from './drafts';
import { revisionInForce } from './sections';
import { realParties } from './hiddenWords';
import { printLanguageOf } from './hindiPrint';
import { hasDraftText, hasVisibleText } from './visibleText';
import { isNewPaperLayout } from './paperLayout';
import { readWrittenDate } from './notesBeforeDownload';
import { paragraphPrints } from './paragraphPrints';

export const NOTICE_FILL = '________';

const noticeText = (value: unknown): string =>
  (typeof value === 'string' && hasVisibleText(value) ? value.trim() : '');

export const noticePartiesFor = (matter: MatterBodyV1, role: 'petitioner' | 'respondent'): Party[] =>
  realParties(matter.parties)
    .filter((party) => party.role === role && party.roleChosen !== false && hasDraftText(matter, party.name))
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

const noticeBodyParagraphs = (matter: MatterBodyV1): string[] =>
  (revisionInForce(matter.sections.notice_body)?.paragraphs ?? [])
    .filter((paragraph) => paragraphPrints(paragraph))
    .map((paragraph) => paragraph.text.trim())
    .filter((text) => hasVisibleText(text));

const definitionOf = (document: DocumentId | string): DocTypeDefinition | null =>
  ALL_DEFINITIONS.find((one) => one.id === document) ?? null;

/** The printed date line of a new draft: the typed notice date in words, else the fill-in line. */
export const noticeDateLine = (matter: MatterBodyV1, definition: DocTypeDefinition, hindi: boolean): string => {
  const noticeDate = noticeText((matter.dateValues ?? {}).notice_date);
  const words = isIsoDate(noticeDate) ? dateInWords(noticeDate, hindi ? 'hi' : 'en') : null;
  const text = words !== null ? applyNumeralScript(words, draftNumerals(matter)) : NOTICE_FILL;
  void definition;
  return hindi ? `दिनांक: ${text}` : `Dated: ${text}`;
};

/** The advocate's capacity line: the saved counselFor exactly as saved, else the app's own wording. */
export const noticeCapacityLine = (matter: MatterBodyV1, hindi: boolean): string => {
  const saved = noticeText(matter.caseDetails?.counselFor);
  if (saved !== '') return saved;
  const senderLabel = docAnswerOf(matter.docAnswers, 'sender_label');
  const label = typeof senderLabel === 'string' && hasVisibleText(senderLabel) ? senderLabel.trim() : (hindi ? 'प्रेषक' : 'Sender');
  return hindi ? label : `Advocate for the ${label}`;
};

export interface NoticePrintedLine {
  readonly place: string;
  readonly section: string;
  readonly text: string;
  readonly sectionId: string;
  readonly itemId: string;
  readonly checked: boolean;
}

// ---- a typed opening line inside the body of a notice ----------------------------------------------------------
// One detector for the builder, the gate and the note before download. A pasted body can hold a line after
// U+2028 (the browser's line separator) inside one paragraph.
// translator: check
export const NOTICE_OPENING_LINE = /^\s*(?:dated|date|दिनांक(?::|\u0903)?|to|सेवा\s+में|प्रति|sirs?|madam|dear|respected|gentlemen|महोदय|महोदया|प्रिय|आदरणीय|आदरणीया|माननीय|सम्माननीय|मान्यवर)(?![\p{L}\p{M}])/iu;
export const NOTICE_BODY_LINE_BREAK = /\r?\n|\u2028/;
// A line near the top of the body counts: the first few written lines, blank lines skipped.
const NOTICE_TOP_LINES = 5;
const NOTICE_DATE_LABEL = /^\s*(?:dated|date|दिनांक(?::|\u0903)?)(?![\p{L}\p{M}])/iu;
// A salutation line is one rule for every caller, read by its form and never by a guess at a name:
// 1. a closed greeting ("Sir/Madam", "Dear Sir:", "Dear Branch Manager", "माननीय महोदय,") with any end mark or none;
// 2. "Dear"/"Respected"/"प्रिय"/"आदरणीय" and a name, of any words, that ends in a comma ("Dear M/s. IT Solutions,");
// 3. the same with a title and a short name and no comma ("Dear Mr. Verma:", "Dear M/s. Rao Traders").
// A word said to the reader, a sum in rupees or a word no name holds ("reminder", "outstanding") makes 2 and 3 body
// text. A line that only looks like a greeting stays in the body, and the note before download says so.
// translator: check
const SALUTATION_MAX_WORDS = 10;
const SALUTATION_SHORT_NAME = 2;
const SALUTATION_SHORT_FIRM = 3;
const SALUTATION_PREFIX = '(?:dear|respected|प्रिय|आदरणीय|आदरणीया|माननीय|माननीया|सम्माननीय)';
const SALUTATION_BARE = '(?:sirs?|madam|gentlemen|महोदय|महोदया|श्रीमान|मान्यवर)';
const SALUTATION_ROLE = '(?:customer|client|tenant|(?:branch\\s+)?manager|(?:शाखा\\s+)?प्रबंधक)';
const SALUTATION_CLOSED = new RegExp(`^(?:(?:${SALUTATION_PREFIX}\\s+)?${SALUTATION_BARE}(?:(?:\\s*/\\s*|\\s+(?:and|or|&|एवं|और)\\s+)${SALUTATION_BARE})?`
  + `|${SALUTATION_PREFIX}\\s+${SALUTATION_ROLE}|श्रीमान\\s+(?:\\S+\\s+){1,4}महोदय)\\s*(?:[,:;!.]|\\u0964|\\u0903)?$`, 'iu');
const SALUTATION_NAMED = new RegExp(`^${SALUTATION_PREFIX}\\s+(?!${SALUTATION_BARE}(?![\\p{L}\\p{M}]))(\\S.*)$`, 'iu');
const SALUTATION_TITLE = /^(?:mr|mrs|ms|m\/s|messrs|dr|adv|shri|smt|sri|prof|professor|मेसर्स|श्री|श्रीमती|सुश्री|डॉ|प्रो)(?:\.\s*|\s+)(?=\S)/iu;
const NOT_A_NAME = new Set(['please', 'kindly', 'you', 'must', 'shall', 'reminder', 'intimation', 'notice', 'demand', 'required', 'reply', 'acknowledge', 'possession', 'handover', 'closure', 'immediate', 'neft', 'outstanding', 'overdue', 'dues', 'arrears',
  'cheque', 'कृपया', 'आप', 'आपको', 'आपके', 'आपकी', 'आपका', 'बकाया', 'तत्काल', 'अनुपालन', 'अनुस्मारक', 'स्मरण', 'चेक', 'करें', 'कीजिए', 'है', 'हैं']);
const SALUTATION_SUM = /₹|रु\.|रुपये|(?<![\p{L}\p{M}])inr(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])rs\.?\s*\p{N}[\p{N},]{2,}/iu;

// An order to do something ("deposit the balance", "collect documents") is no part of a name either.
const SALUTATION_ORDER = /(?<![\p{L}\p{M}])(?:deposit|transfer|collect|submit|return|deliver|send|clear|vacate|pay)\s+(?:the|all|documents|balance|back)(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])non-compliance(?![\p{L}\p{M}])/iu;

/** True when the whole line is a salutation line. */
export const isNoticeSalutationLine = (line: string): boolean => {
  const trimmed = line.trim();
  if (SALUTATION_CLOSED.test(trimmed)) return true;
  const name = SALUTATION_NAMED.exec(trimmed)?.[1];
  if (name === undefined || SALUTATION_SUM.test(name) || SALUTATION_ORDER.test(name)) return false;
  const words = name.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((word) => word !== '');
  if (words.length === 0 || words.some((word) => NOT_A_NAME.has(word))) return false;
  if (name.endsWith(',')) return trimmed.split(/\s+/u).length <= SALUTATION_MAX_WORDS;
  const short = name.replace(SALUTATION_TITLE, '');
  if (short === name || /[,;]|[\u2013\u2014]|\s-|-\s/u.test(short.slice(0, -1))) return false;
  const most = /^(?:m\/s|messrs|मेसर्स)/iu.test(name) ? SALUTATION_SHORT_FIRM : SALUTATION_SHORT_NAME;
  return short.split(/\s+/u).filter((word) => !/^(?:\p{L}\.)+$/u.test(word)).length <= most;
};

// Only a line that states the notice's own date counts: a bare full date, or Dated / Date / दिनांक followed
// directly by a full date and nothing else. "Date of the tenancy agreement: 1 May 2030." is a fact dated.
const isNoticeDateOnlyLine = (line: string): boolean => {
  const trimmed = line.trim();
  if (trimmed === '') return false;
  if (!NOTICE_DATE_LABEL.test(trimmed)) return readWrittenDate(trimmed) !== null;
  const rest = trimmed.replace(NOTICE_DATE_LABEL, '')
    .replace(/^(?:[:\s]|\u0903)+/u, '').trim()
    .replace(/^this\s+/iu, '').trim();
  return rest !== '' && readWrittenDate(rest) !== null;
};

export interface NoticeBodyOpening {
  readonly dateLine: string | null;
  readonly salutationLine: string | null;
  readonly openingLike: boolean;
}

/** A typed date line or salutation line of its own near the top of a new draft's notice body. */
export const noticeBodyTypedOpening = (matter: MatterBodyV1): NoticeBodyOpening => {
  const paragraphs = revisionInForce(matter.sections?.notice_body)?.paragraphs ?? [];
  const lines = paragraphs.flatMap((paragraph) => paragraph.text.split(NOTICE_BODY_LINE_BREAK))
    .map((line) => line.trim()).filter((line) => hasVisibleText(line));
  let dateLine: string | null = null;
  let salutationLine: string | null = null;
  for (const line of lines.slice(0, NOTICE_TOP_LINES)) {
    if (dateLine === null && isNoticeDateOnlyLine(line)) dateLine = line;
    else if (salutationLine === null && isNoticeSalutationLine(line)) salutationLine = line;
  }
  const openingLike = salutationLine !== null
    || lines.some((line) => NOTICE_OPENING_LINE.test(line) || isNoticeDateOnlyLine(line));
  return { dateLine, salutationLine, openingLike };
};

export interface NoticeOpening {
  readonly before: readonly string[];
  readonly after: readonly string[];
  readonly warnings: readonly string[];
  readonly printed: readonly NoticePrintedLine[];
}

// ---- the four places a typed opening can stand, offered as a suggestion --------------------------------------------------
// The four patterns are the ones the opening block itself reads, word for word: a typed date line, a "To," line, a
// salutation line and the serving sentence. What they find never decides in silence: the advocate is asked once per
// part found whether Arzi's own line is printed beside the typed text.
export type NoticeOpeningPart = 'date' | 'to' | 'greeting' | 'opening';
export const NOTICE_OPENING_PARTS: readonly NoticeOpeningPart[] = ['date', 'to', 'greeting', 'opening'];
const NOTICE_TO_OPENER = /^\s*(?:to|प्रति)\s*,/iu;
const NOTICE_SERVING_OPENER = /^\s*under\s+instructions\b|hereby\s+serve\b|निर्देशों\s+से|निर्देशानुसार|सेवा\s+देता\s+हूँ|सेवा\s+देती\s+हूँ|नोटिस\s+दिया\s+जाता\s+है/iu;

export interface NoticeOpeningFound {
  readonly date: boolean;
  readonly to: boolean;
  /** True when a paragraph of the leading three itself starts with the "To," line. */
  readonly toAtParagraphStart: boolean;
  readonly greeting: boolean;
  readonly opening: boolean;
}

/** The parts of the fixed opening that the notice body's own typed text already holds. */
export const noticeOpeningFound = (matter: MatterBodyV1): NoticeOpeningFound => {
  const leading = noticeBodyParagraphs(matter).slice(0, 3);
  const typed = noticeBodyTypedOpening(matter);
  const toAtParagraphStart = leading.some((text) => NOTICE_TO_OPENER.test(text));
  const toLaterLine = leading.some((text) => text.split(NOTICE_BODY_LINE_BREAK).slice(1)
    .some((line) => NOTICE_TO_OPENER.test(line)));
  return {
    date: typed.dateLine !== null,
    to: toAtParagraphStart || toLaterLine,
    toAtParagraphStart,
    greeting: typed.salutationLine !== null || leading.some(isNoticeSalutationLine),
    opening: leading.some((text) => NOTICE_SERVING_OPENER.test(text)),
  };
};

// One stored answer holds every part chosen to print Arzi's line beside the typed text, comma-separated. A part
// chosen 'keep' where Arzi's line prints by default (a "To," at the start of a later line inside a paragraph) is
// stored as "part:keep". It is no question of any document type, so the drafting request never carries it.
export const NOTICE_OPENING_PRINT_KEY = 'notice_opening_print';
const NOTICE_OPENING_KEEP = ':keep';
const storedOpeningChoices = (matter: MatterBodyV1): Map<NoticeOpeningPart, 'keep' | 'print'> => {
  const out = new Map<NoticeOpeningPart, 'keep' | 'print'>();
  const stored = docAnswerOf(matter.docAnswers, NOTICE_OPENING_PRINT_KEY);
  if (typeof stored !== 'string') return out;
  for (const token of stored.split(',')) {
    const keep = token.endsWith(NOTICE_OPENING_KEEP);
    const part = keep ? token.slice(0, -NOTICE_OPENING_KEEP.length) : token;
    const known = NOTICE_OPENING_PARTS.find((one) => one === part);
    if (known !== undefined) out.set(known, keep ? 'keep' : 'print');
  }
  return out;
};

// A "To," at the start of a later line inside a paragraph is what prints Arzi's addressee block today, so there
// 'print' is the answer preselected; every other part starts at 'keep' (today's result with nothing chosen).
const defaultOpeningChoice = (found: NoticeOpeningFound, part: NoticeOpeningPart): 'keep' | 'print' =>
  part === 'to' && !found.toAtParagraphStart ? 'print' : 'keep';

/** The parts the advocate chose to print Arzi's own line for; a stored choice of a part no longer found never counts. */
export const noticeOpeningWantedParts = (matter: MatterBodyV1): NoticeOpeningPart[] => {
  const found = noticeOpeningFound(matter);
  const stored = storedOpeningChoices(matter);
  return NOTICE_OPENING_PARTS.filter((part) => found[part]
    && (stored.get(part) ?? defaultOpeningChoice(found, part)) === 'print');
};

export const noticeOpeningWanted = (matter: MatterBodyV1, part: NoticeOpeningPart): boolean =>
  noticeOpeningWantedParts(matter).includes(part);

export interface NoticeOpeningChoice {
  readonly part: NoticeOpeningPart;
  readonly choice: 'keep' | 'print';
}

/** The question under the notice text: one choice per part found, today's result preselected where nothing is stored. */
export const noticeOpeningChoices = (matter: MatterBodyV1): NoticeOpeningChoice[] => {
  if (!isNewPaperLayout(matter)) return [];
  const found = noticeOpeningFound(matter);
  const stored = storedOpeningChoices(matter);
  return NOTICE_OPENING_PARTS.filter((part) => found[part])
    .map((part) => ({ part, choice: stored.get(part) ?? defaultOpeningChoice(found, part) }));
};

const withOpeningChoices = (matter: MatterBodyV1, choices: ReadonlyMap<NoticeOpeningPart, 'keep' | 'print'>): MatterBodyV1 => {
  const tokens = NOTICE_OPENING_PARTS.filter((part) => choices.has(part))
    .map((part) => choices.get(part) === 'keep' ? `${part}${NOTICE_OPENING_KEEP}` : part);
  const next: MatterBodyV1 = { ...matter };
  const answers = { ...(matter.docAnswers ?? {}) };
  if (tokens.length > 0) {
    answers[NOTICE_OPENING_PRINT_KEY] = tokens.join(',');
    next.docAnswers = answers;
  } else {
    delete answers[NOTICE_OPENING_PRINT_KEY];
    if (Object.keys(answers).length > 0) next.docAnswers = answers;
    else delete next.docAnswers;
  }
  return next;
};

/** Stores one part's choice; a part not found in the body keeps no choice, and other stale choices are dropped. */
export const withNoticeOpeningChoice = (matter: MatterBodyV1, part: NoticeOpeningPart,
  choice: 'keep' | 'print'): MatterBodyV1 => {
  const found = noticeOpeningFound(matter);
  const stored = storedOpeningChoices(matter);
  const next = new Map<NoticeOpeningPart, 'keep' | 'print'>([...stored].filter(([one]) => found[one]));
  if (found[part]) {
    if (choice === defaultOpeningChoice(found, part)) next.delete(part);
    else next.set(part, choice);
  }
  return withOpeningChoices(matter, next);
};

/** Drops every stored choice whose part is no longer found in the notice body; the matter is returned as it was otherwise. */
export const settleNoticeOpeningChoice = (matter: MatterBodyV1): MatterBodyV1 => {
  const raw = docAnswerOf(matter.docAnswers, NOTICE_OPENING_PRINT_KEY);
  if (typeof raw !== 'string') return matter;
  const found = noticeOpeningFound(matter);
  const kept = new Map<NoticeOpeningPart, 'keep' | 'print'>([...storedOpeningChoices(matter)]
    .filter(([part]) => found[part]));
  const next = withOpeningChoices(matter, kept);
  const same = JSON.stringify(next.docAnswers ?? {}) === JSON.stringify(matter.docAnswers ?? {});
  return same ? matter : next;
};

/** True when Arzi's own addressee block prints in this new draft's notice opening. */
export const noticeOpeningPrintsTo = (matter: MatterBodyV1): boolean => {
  if (!isNewPaperLayout(matter) || noticePartiesFor(matter, 'respondent').length === 0) return false;
  const found = noticeOpeningFound(matter);
  if (!found.to) return true;
  return (storedOpeningChoices(matter).get('to') ?? defaultOpeningChoice(found, 'to')) === 'print';
};

/** The fixed opening block of a new draft: mode, date and the addressees, then the salutation and the opening sentence. */
export const noticeOpening = (matter: MatterBodyV1, definition: DocTypeDefinition, hindi: boolean): NoticeOpening => {
  if (!isNewPaperLayout(matter)) return { before: [], after: [], warnings: [], printed: [] };
  const mode = noticeText(docAnswerOf(matter.docAnswers, 'notice_mode'));
  const senders = noticePartiesFor(matter, 'petitioner');
  const addressees = noticePartiesFor(matter, 'respondent');
  const paragraphs = noticeBodyParagraphs(matter);
  const leading = paragraphs.slice(0, 3);
  const hasSalutation = leading.some(isNoticeSalutationLine);
  const hasOpening = leading.some((text) => NOTICE_SERVING_OPENER.test(text));
  const dateLine = noticeDateLine(matter, definition, hindi);
  // A typed date line or salutation line of its own near the top of the body is used as it stands: the app prints
  // neither its date line nor a blank, and no salutation of its own. The body itself is never changed. The advocate
  // may instead ask for Arzi's own line beside the typed text; it then prints in its usual place.
  const typed = noticeBodyTypedOpening(matter);
  const wanted = noticeOpeningWantedParts(matter);
  const printDate = typed.dateLine === null || wanted.includes('date');
  const printTo = noticeOpeningPrintsTo(matter);
  const printGreeting = (typed.salutationLine === null && !hasSalutation) || wanted.includes('greeting');
  const printOpening = !hasOpening || wanted.includes('opening');

  const before: string[] = [];
  const printed: NoticePrintedLine[] = [];
  const warnings: string[] = [];
  const addPrinted = (place: string, section: string, sectionId: string, itemId: string, text: string): void => {
    printed.push({ place, section, text, sectionId, itemId, checked: false });
  };
  if (mode !== '') {
    const text = hindi ? `भेजने का तरीका: ${mode}` : `Sent by: ${mode}`;
    before.push(text);
    addPrinted('Notice opening, mode', 'Notice opening', 'notice_opening', 'notice_mode', text);
  }
  if (printDate) {
    before.push(dateLine);
    addPrinted('Notice opening, date', 'Notice opening', 'notice_opening', 'notice_date', dateLine);
  }
  if (printTo) {
    before.push(hindi ? 'प्रति,' : 'To,');
    addressees.forEach((party, at) => {
      const prefix = addressees.length > 1 ? `${String(at + 1)}. ` : '';
      const nameLine = `${prefix}${party.name.trim()}`;
      before.push(nameLine);
      addPrinted(`Notice opening, addressee ${String(at + 1)} name`, 'Notice opening', 'notice_opening',
        `${party.id}_name`, nameLine);
      const relation = noticeText(party.parentage);
      if (relation !== '') {
        before.push(relation);
        addPrinted(`Notice opening, addressee ${String(at + 1)} relation`, 'Notice opening', 'notice_opening',
          `${party.id}_parentage`, relation);
      }
      let address = noticeText(party.address);
      if (address === '' && definition.id === 'notice_tpa_106') {
        address = noticeText(docAnswerOf(matter.docAnswers, 'notice_address'));
      }
      if (address === '') {
        warnings.push('notice_address');
        before.push(hindi ? `पता: ${NOTICE_FILL}` : `Address: ${NOTICE_FILL}`);
      } else {
        before.push(address);
        addPrinted(`Notice opening, addressee ${String(at + 1)} address`, 'Notice opening', 'notice_opening',
          `${party.id}_address`, address);
      }
    });
  }

  // A sender's address is printed in the opening sentence when this builds it, and in the sender's closing block
  // when no advocate is named: with an advocate named and the opening sentence already in the body the paper prints
  // no sender address, so a missing one is warned on only when the paper prints it.
  const hasAdvocate = noticeText(matter.caseDetails?.advocateName) !== '';
  if (!hasAdvocate || !hasOpening) {
    for (const sender of senders) {
      if (noticeText(sender.address) === '') warnings.push('sender_address');
    }
  }

  const after: string[] = printGreeting ? [hindi ? 'महोदय/महोदया,' : 'Sir/Madam,'] : [];
  if (printOpening) {
    const who = senders.map((sender) => {
      const address = noticeText(sender.address);
      return [sender.name.trim(), noticeText(sender.parentage), address === '' ? NOTICE_FILL : address]
        .filter((part) => part !== '').join(', ');
    }).join('; ');
    const whoText = who === '' ? NOTICE_FILL : who;
    const many = senders.length > 1;
    const opening = hasAdvocate
      ? (hindi
        ? `मेरे ${many ? 'मुवक्किलों' : 'मुवक्किल'} ${whoText} के निर्देशानुसार और उनकी ओर से आपको निम्नलिखित नोटिस दिया जाता है:`
        : `Under instructions from and on behalf of my ${many ? 'clients' : 'client'}, ${whoText}, I hereby serve upon you the following notice:`)
      : (hindi
        ? `${many ? 'हमारी' : 'मेरी'} (${whoText}) ओर से आपको निम्नलिखित नोटिस दिया जाता है:`
        : `${many ? 'We' : 'I'}, ${whoText}, hereby serve upon you the following notice:`);
    after.push(opening);
    addPrinted('Notice opening, opening sentence', 'Notice opening', 'notice_opening', 'opening_sentence', opening);
  }
  return { before, after, warnings, printed };
};

const paragraphOf = (text: string, align: BlockAlign, id: string): DocParagraph => {
  const run: DocRun = { text, use: null, bold: false, italic: false };
  return { kind: 'paragraph', id, label: null, runs: [run], align, keepWithNext: false, bookmark: null };
};

/** The fixed opening blocks placed around the model-written sections, never inside them. */
export const applyNoticeOpening = (
  sections: DocSection[],
  args: { matter: MatterBodyV1; definition: DocTypeDefinition; hindi: boolean; align: BlockAlign;
    newId: () => string; warnings: ExportWarning[] },
): void => {
  const { matter, definition, hindi, align, newId, warnings } = args;
  const opening = noticeOpening(matter, definition, hindi);
  for (const detail of opening.warnings) warnings.push({ code: 'placeholder_missing', detail });
  if (opening.before.length === 0 && opening.after.length === 0) return;
  const subjectAt = (): number => sections.findIndex((section) => section.sectionId === 'notice_subject');
  const bodyAt = (): number => sections.findIndex((section) => section.sectionId === 'notice_body');
  const closingAt = (): number => {
    const at = sections.findIndex((section) => section.part === 'advocate_block');
    return at >= 0 ? at : sections.length;
  };
  if (opening.before.length > 0) {
    const at = subjectAt() >= 0 ? subjectAt() : bodyAt() >= 0 ? bodyAt() : closingAt();
    sections.splice(at, 0, {
      id: newId(), sectionId: null, part: null, startOnNewPage: false,
      blocks: opening.before.map((text) => paragraphOf(text, align, newId())),
    });
  }
  if (opening.after.length > 0) {
    // When the body supplies its salutation or its own date line, the opening sentence follows those typed lines
    // inside the body section, so the date and salutation used never stand below the serving sentence. The app's
    // own salutation, where needed, stays in the fixed block above the body. The body's words are not changed;
    // where an opening line shares a paragraph with words after it, it is left where it was.
    let after = opening.after;
    const typed = noticeBodyTypedOpening(matter);
    const appSalutation = hindi ? 'महोदय/महोदया,' : 'Sir/Madam,';
    // Without a stored 'print' choice the notice prints exactly as it did before the choice existed: a typed date
    // and no typed greeting sets the opening sentence after the typed date line. Only where a choice says print is
    // just a lone opening sentence other than the app's own salutation set after the typed lines inside the body.
    const movableAt = noticeOpeningWantedParts(matter).length > 0
      ? (typed.salutationLine !== null && after.length === 1 && after[0] !== appSalutation ? 0
        : typed.salutationLine === null && typed.dateLine !== null && after.length > 0
          && after[after.length - 1] !== appSalutation ? after.length - 1 : -1)
      : typed.salutationLine !== null ? (after.length === 1 ? 0 : -1)
        : typed.dateLine !== null && after.length > 0 && after[after.length - 1] !== appSalutation
          ? after.length - 1 : -1;
    if (movableAt >= 0) {
      const at = bodyAt();
      const section = at >= 0 ? sections[at] : undefined;
      if (section !== undefined) {
        const placed = placedAfterTypedOpening(section, typed, after[movableAt] ?? '', align, newId);
        if (placed !== null) {
          sections[at] = placed;
          after = after.filter((_, index) => index !== movableAt);
        }
      }
    }
    if (after.length > 0) {
      const subject = subjectAt();
      const at = subject >= 0 ? subject + 1 : bodyAt() >= 0 ? bodyAt() : closingAt();
      sections.splice(at, 0, {
        id: newId(), sectionId: null, part: null, startOnNewPage: false,
        blocks: after.map((text) => paragraphOf(text, align, newId())),
      });
    }
  }
};

// The body section with the opening sentence set after its typed date and salutation lines. Null when an opening
// line shares its paragraph with body words after it, where moving the sentence would reorder the body's words.
const placedAfterTypedOpening = (
  section: DocSection,
  typed: NoticeBodyOpening,
  text: string,
  align: BlockAlign,
  newId: () => string,
): DocSection | null => {
  const wanted = new Set([typed.dateLine, typed.salutationLine]
    .filter((line): line is string => line !== null).map((line) => line.trim()));
  const salutation = typed.salutationLine?.trim() ?? '';
  let sawSalutation = typed.salutationLine === null;
  let sawDate = typed.dateLine === null;
  let afterAt = -1;
  let lineNo = 0;
  for (let i = 0; i < section.blocks.length && lineNo < NOTICE_TOP_LINES; i++) {
    const block = section.blocks[i];
    if (block === undefined || block.kind !== 'paragraph') continue;
    const visible = block.runs.map((run) => run.text).join('').split(NOTICE_BODY_LINE_BREAK)
      .map((line) => line.trim()).filter((line) => hasVisibleText(line));
    for (let j = 0; j < visible.length; j++) {
      const line = visible[j] ?? '';
      lineNo += 1;
      if (lineNo > NOTICE_TOP_LINES) break;
      if (!wanted.has(line)) continue;
      if (line === salutation) sawSalutation = true;
      if (typed.dateLine !== null && line === typed.dateLine.trim()) sawDate = true;
      // Any body words after this line in the same paragraph would be reordered by the move.
      if (visible.slice(j + 1).some((later) => !wanted.has(later))) return null;
      afterAt = i;
    }
  }
  if (!sawSalutation || !sawDate || afterAt < 0) return null;
  const blocks = [...section.blocks];
  blocks.splice(afterAt + 1, 0, paragraphOf(text, align, newId()));
  return { ...section, blocks };
};

/** The sender's own closing block when no advocate is named. */
export const noticeSenderClosingLines = (matter: MatterBodyV1): string[] =>
  noticePartiesFor(matter, 'petitioner').flatMap((sender) => {
    const lines: string[] = [sender.name.trim()];
    const relation = noticeText(sender.parentage);
    if (relation !== '') lines.push(relation);
    const address = noticeText(sender.address);
    lines.push(address === '' ? NOTICE_FILL : address);
    return lines;
  });

/** The closing block of a notice: the advocate's block with the sender's side, or the sender's own lines. */
export const noticeClosingBlocks = (
  matter: MatterBodyV1,
  document: DocumentId | string,
  templateBlocks: readonly DocBlock[],
  align: BlockAlign,
  newId: () => string,
  hindi: boolean,
): DocBlock[] | null => {
  const definition = definitionOf(document);
  if (definition?.family !== 'notice' || !isNewPaperLayout(matter)) return null;
  const hasAdvocate = noticeText(matter.caseDetails?.advocateName) !== '';
  if (!hasAdvocate) {
    return noticeSenderClosingLines(matter).map((text) => paragraphOf(text, align, newId()));
  }
  const label = noticeCapacityLine(matter, hindi);
  // A notice prints exactly one date line, the Dated line of its opening block at the head, so the signature date
  // line of the advocate's block at the foot is not printed.
  const SIGNATURE_DATE_LINE = /^\s*(?:Date|दिनांक)\s*:/u;
  const blocks = templateBlocks.filter((block) => !(block.kind === 'paragraph'
    && SIGNATURE_DATE_LINE.test(block.runs.map((run) => run.text).join(''))));
  const paragraphs = blocks.filter((block): block is DocParagraph => block.kind === 'paragraph');
  const counsel = paragraphs[2];
  if (counsel !== undefined) {
    const at = blocks.indexOf(counsel);
    blocks[at] = { ...counsel, runs: [{ text: label, use: null, bold: false, italic: false }] };
  }
  void newId;
  return blocks;
};

/** Every line of a notice's fixed opening and closing that carries matter text, for the checks of printed texts. */
export const noticePrintedTexts = (matter: MatterBodyV1, definition: DocTypeDefinition | null): PrintedText[] => {
  if (definition?.family !== 'notice' || !isNewPaperLayout(matter)) return [];
  const hindi = printLanguageOf(matter) === 'hi';
  const out: PrintedText[] = noticeOpening(matter, definition, hindi).printed.map((line) => ({ ...line }));
  const hasAdvocate = noticeText(matter.caseDetails?.advocateName) !== '';
  if (hasAdvocate) {
    const text = noticeCapacityLine(matter, hindi);
    out.push({ place: 'Notice closing, signature', section: 'Notice closing', text, sectionId: 'notice_closing',
      itemId: 'sender_label', checked: false });
  } else {
    const sender = noticePartiesFor(matter, 'petitioner')[0];
    noticeSenderClosingLines(matter).forEach((text, at) => {
      out.push({ place: `Notice closing, line ${String(at + 1)}`, section: 'Notice closing', text,
        sectionId: 'notice_closing', itemId: sender === undefined ? `closing_${String(at + 1)}` : `${sender.id}_closing_${String(at + 1)}`,
        checked: false });
    });
  }
  return out;
};
