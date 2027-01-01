// The fixed question and answer row a drafting request carries when the paper's cause title names its sides
// differently from the court template's Petitioner and Respondent, and the plain side words the request carries.
// Both read the same side-label function the cause title prints from (sideWordLabelOf in parts.ts).
import type { DocTypeDefinition } from './doctype';
import type { MatterBodyV1, PaperSides } from './matter';
import type { CourtTemplateV1 } from './courtFormat';
import { markRowWordsOwned } from './appRowTitles';
import { causeSideLabelsWithOrigin } from './causeLabels';
import { causeTitleContextFor } from './causeTitleContext';
import { realParties } from './hiddenWords';
import { hindiRoleLabel, printLanguageOf } from './hindiPrint';
import { isNewPaperLayout } from './paperLayout';
import { labelsByCount, paperChoicesOf } from './paperChoices';
import { partyLabel, sideWordLabelOf } from './parts';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from './templateData';
import { hasDraftText } from './visibleText';

export const PAPER_SIDE_WORDS_QUESTION = 'How this paper names the two sides';

// The leader dots of a printed side label are the line's punctuation, not a word.
const bareWord = (label: string): string => label.replace(/^[\s.\u2026]+/, '').replace(/\s+$/, '');

// The number of named parties the cause title prints under a side: its own register rule.
const namedCount = (matter: MatterBodyV1, role: string): number =>
  realParties(matter.parties).filter((party) => party.roleChosen !== false && party.role === role
    && hasDraftText(matter, party.name)).length;

const templateFor = (matter: MatterBodyV1): CourtTemplateV1 => {
  const all = COURT_TEMPLATE_DATA as readonly CourtTemplateV1[];
  return all.find((t) => t.id === matter.templateId) ?? all.find((t) => t.id === DEFAULT_COURT_TEMPLATE_ID)
    ?? all[0]!;
};

const labelSource = (definition: DocTypeDefinition, matter: MatterBodyV1, hindiLines: boolean) =>
  sideWordLabelOf({ definition, matter, template: templateFor(matter),
    partyLabels: causeTitleContextFor(definition, matter).partyLabels, hindiLines });

// One side's label as the title prints it, before the count bracket is resolved.
const rawPrinted = (definition: DocTypeDefinition, matter: MatterBodyV1, role: 'petitioner' | 'respondent',
  hindiLines: boolean): string => {
  const labelOf = labelSource(definition, matter, hindiLines);
  const raw = labelOf(role);
  const count = namedCount(matter, role);
  const byCount = labelsByCount(paperChoicesOf(matter));
  return bareWord(byCount ? partyLabel(raw, count) : raw);
};

// The plain word for the side as matter.paperSides holds it: the title's label with leader dots dropped and the
// bracket plural resolved for the named parties on that side (a side with none resolves as for one).
const plainWord = (definition: DocTypeDefinition, matter: MatterBodyV1, role: 'petitioner' | 'respondent',
  hindiLines: boolean): string => {
  const labelOf = labelSource(definition, matter, hindiLines);
  const count = namedCount(matter, role);
  return bareWord(partyLabel(labelOf(role), count > 0 ? count : 1));
};

/** The row for a paper whose cause title prints its own side words, or null when the title prints Petitioner and Respondent. */
export const paperSideWordAnswer = (
  definition: DocTypeDefinition,
  matter: MatterBodyV1,
  options: { hindiLines?: boolean } = {},
): { question: string; answer: string } | null => {
  if (definition.family === 'notice') return null;
  // An old draft (no paperLayout 2) keeps the request it sent before this row existed.
  if (!isNewPaperLayout(matter)) return null;
  // The impleadment application's title prints the template pair and its request stays as it was, with no row.
  const labelsAndOrigin = causeSideLabelsWithOrigin(definition, matter);
  if (labelsAndOrigin === undefined) return null;
  const hindi = printLanguageOf(matter) === 'hi';
  const hindiLines = options.hindiLines === true;
  const first = rawPrinted(definition, matter, 'petitioner', hindiLines);
  const second = rawPrinted(definition, matter, 'respondent', hindiLines);
  if (first === '' || second === '') return null;
  const firstEn = first;
  const secondEn = second;
  const firstHi = first;
  const secondHi = second;
  const appeal = definition.family === 'appeal';
  const owned = labelsAndOrigin.appWords;
  if (!hindi) {
    const wrongFirst = firstEn.toLowerCase() !== 'petitioner';
    const wrongSecond = secondEn.toLowerCase() !== 'respondent';
    const ban = wrongFirst && wrongSecond
      ? 'Never call either side "Petitioner" or "Respondent" in this paper.'
      : wrongFirst ? `Never call the ${firstEn} "Petitioner" in this paper.`
        : wrongSecond ? `Never call the ${secondEn} "Respondent" in this paper.` : '';
    return markRowWordsOwned({ question: PAPER_SIDE_WORDS_QUESTION,
      answer: `In this paper the register role "petitioner" is printed as "${firstEn}" and the register role "respondent" `
        + `is printed as "${secondEn}". The first side is the ${firstEn} and the second side is the ${secondEn}. `
        + (appeal ? 'Where the material speaks of the court below, the names that court used for its parties '
          + '(such as plaintiff, defendant, petitioner or respondent) stay as part of the account of that court. ' : '')
        + ban }, owned);
  }
  const regFirst = hindiRoleLabel('petitioner') ?? 'याचिकाकर्ता';
  const regSecond = hindiRoleLabel('respondent') ?? 'प्रतिवादी';
  const wrongFirst = firstHi !== regFirst;
  const wrongSecond = secondHi !== regSecond;
  const ban = wrongFirst && wrongSecond
    ? 'इस पत्र में किसी भी पक्ष को "याचिकाकर्ता" या "प्रतिवादी" न कहें।'
    : wrongFirst ? `इस पत्र में ${firstHi} को "${regFirst}" न कहें।`
      : wrongSecond ? `इस पत्र में ${secondHi} को "${regSecond}" न कहें।` : '';
  return markRowWordsOwned({ question: PAPER_SIDE_WORDS_QUESTION,
    answer: `इस पत्र में रजिस्टर की भूमिका "petitioner" को "${firstHi}" और भूमिका "respondent" को "${secondHi}" के रूप में छापा जाता है। `
      + `इस पत्र के अपने दो पक्षों में पहला पक्ष "${firstHi}" और दूसरा पक्ष "${secondHi}" है। `
      + (appeal ? 'जहाँ सामग्री निचली अदालत की बात करती है, वहाँ उस अदालत के पक्षों के लिए उसी अदालत द्वारा प्रयोग किए गए नाम '
        + '(जैसे plaintiff, defendant, petitioner या respondent) उस अदालत के विवरण के भाग के रूप में वैसे ही रहेंगे। ' : '')
      + ban }, owned);
};

/**
 * The plain words both sides print by for the parties named now, in the paper's language, from the same source as
 * the title (sideWordLabelOf). Null for a notice and for an old draft, so the request stays as it was. Never reads
 * an answer, a fact or any typed text.
 */
export const paperSidesFor = (
  definition: DocTypeDefinition,
  matter: MatterBodyV1,
  options: { hindiLines?: boolean } = {},
): PaperSides | null => {
  if (definition.family === 'notice') return null;
  // An old draft (no paperLayout 2) keeps the request it sent before this field existed.
  if (!isNewPaperLayout(matter)) return null;
  const hindiLines = options.hindiLines === true;
  const petitioner = plainWord(definition, matter, 'petitioner', hindiLines);
  const respondent = plainWord(definition, matter, 'respondent', hindiLines);
  if (petitioner === '' || respondent === '') return null;
  return { petitioner, respondent };
};
