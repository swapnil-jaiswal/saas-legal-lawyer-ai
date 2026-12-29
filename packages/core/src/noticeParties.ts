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
import { realParties } from './hiddenWords';
import { printLanguageOf } from './hindiPrint';
import { paragraphPrints } from './paragraphPrints';
import { revisionInForce } from './sections';
import { hasVisibleText } from './visibleText';

export const NOTICE_FILL = '________';

const noticeText = (value: unknown): string =>
  (typeof value === 'string' && hasVisibleText(value) ? value.trim() : '');

export const noticePartiesFor = (matter: MatterBodyV1, role: 'petitioner' | 'respondent'): Party[] =>
  realParties(matter.parties)
    .filter((party) => party.role === role && party.roleChosen !== false && party.name.trim() !== '')
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

const noticeBodyParagraphs = (matter: MatterBodyV1): string[] =>
  (revisionInForce(matter.sections.notice_body)?.paragraphs ?? [])
    .filter((paragraph) => paragraphPrints(paragraph))
    .map((paragraph) => paragraph.text.trim())
    .filter((text) => hasVisibleText(text));

const definitionOf = (document: DocumentId | string): DocTypeDefinition | null =>
  ALL_DEFINITIONS.find((one) => one.id === document) ?? null;

/** The printed date line: the typed notice date in words, or the fill-in line. Never a second Dated line. */
export const noticeDateLine = (matter: MatterBodyV1, definition: DocTypeDefinition, hindi: boolean): string => {
  const raw = noticeText((matter.dateValues ?? {}).notice_date);
  const words = isIsoDate(raw) ? dateInWords(raw, hindi ? 'hi' : 'en') : null;
  const text = words !== null ? applyNumeralScript(words, draftNumerals(matter)) : NOTICE_FILL;
  void definition;
  return hindi ? `दिनांक: ${text}` : `Dated: ${text}`;
};

export interface NoticePrintedLine {
  readonly place: string;
  readonly section: string;
  readonly text: string;
  readonly sectionId: string;
  readonly itemId: string;
  readonly checked: boolean;
}

export interface NoticeOpening {
  readonly before: readonly string[];
  readonly after: readonly string[];
  readonly warnings: readonly string[];
  readonly printed: readonly NoticePrintedLine[];
}

/** The fixed opening block: mode, date and the addressees, then the salutation and the opening sentence. */
export const noticeOpening = (matter: MatterBodyV1, definition: DocTypeDefinition, hindi: boolean): NoticeOpening => {
  const mode = noticeText(docAnswerOf(matter.docAnswers, 'notice_mode'));
  const senders = noticePartiesFor(matter, 'petitioner');
  const addressees = noticePartiesFor(matter, 'respondent');
  const paragraphs = noticeBodyParagraphs(matter);
  const leading = paragraphs.slice(0, 3);
  const TO_OPENER = /^\s*(?:to|प्रति)\s*,/iu;
  const SALUTATION = /^\s*(?:sir\s*\/\s*madam|madam\s*\/\s*sir|dear\s+(?:sir|madam)|महोदय\s*\/\s*महोदया|महोदय|महोदया|प्रिय\s+महोदय)\s*[,:!]?\s*$/iu;
  const OPENING = /^\s*under\s+instructions\b|hereby\s+serve\b|निर्देशों\s+से|निर्देशानुसार|सेवा\s+देता\s+हूँ|सेवा\s+देती\s+हूँ|नोटिस\s+दिया\s+जाता\s+है/iu;
  const startsWithTo = leading.some((text) => TO_OPENER.test(text));
  const hasSalutation = leading.some((text) => SALUTATION.test(text));
  const hasOpening = leading.some((text) => OPENING.test(text));
  const dateLine = noticeDateLine(matter, definition, hindi);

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
  before.push(dateLine);
  addPrinted('Notice opening, date', 'Notice opening', 'notice_opening', 'notice_date', dateLine);
  if (!startsWithTo && addressees.length > 0) {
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

  const after: string[] = [];
  if (!hasSalutation) after.push(hindi ? 'महोदय/महोदया,' : 'Sir/Madam,');
  if (!hasOpening) {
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
    const subject = subjectAt();
    const at = subject >= 0 ? subject + 1 : bodyAt() >= 0 ? bodyAt() : closingAt();
    sections.splice(at, 0, {
      id: newId(), sectionId: null, part: null, startOnNewPage: false,
      blocks: opening.after.map((text) => paragraphOf(text, align, newId())),
    });
  }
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
  if (definition?.family !== 'notice') return null;
  const hasAdvocate = noticeText(matter.caseDetails?.advocateName) !== '';
  if (!hasAdvocate) {
    return noticeSenderClosingLines(matter).map((text) => paragraphOf(text, align, newId()));
  }
  const senderLabel = docAnswerOf(matter.docAnswers, 'sender_label');
  const label = typeof senderLabel === 'string' && hasVisibleText(senderLabel) ? senderLabel.trim() : 'Sender';
  const DATE_LINE = /^\s*(?:Date|दिनांक)\s*:/iu;
  const lineText = (block: DocBlock): string => block.kind === 'paragraph' ? block.runs.map((run) => run.text).join('') : '';
  const blocks = templateBlocks.filter((block) => !DATE_LINE.test(lineText(block)));
  const paragraphs = blocks.filter((block): block is DocParagraph => block.kind === 'paragraph');
  const counsel = paragraphs[2];
  if (counsel !== undefined) {
    const at = blocks.indexOf(counsel);
    const text = hindi ? label : `Advocate for the ${label}`;
    blocks[at] = { ...counsel, runs: [{ text, use: null, bold: false, italic: false }] };
  }
  void newId;
  return blocks;
};

/** Every line of a notice's fixed opening and closing that carries matter text, for the checks of printed texts. */
export const noticePrintedTexts = (matter: MatterBodyV1, definition: DocTypeDefinition | null): PrintedText[] => {
  if (definition?.family !== 'notice') return [];
  const hindi = printLanguageOf(matter) === 'hi';
  const out: PrintedText[] = noticeOpening(matter, definition, hindi).printed.map((line) => ({ ...line }));
  const hasAdvocate = noticeText(matter.caseDetails?.advocateName) !== '';
  if (hasAdvocate) {
    const senderLabel = docAnswerOf(matter.docAnswers, 'sender_label');
    const label = typeof senderLabel === 'string' && hasVisibleText(senderLabel) ? senderLabel.trim() : 'Sender';
    const text = hindi ? label : `Advocate for the ${label}`;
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
