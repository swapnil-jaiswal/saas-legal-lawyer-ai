// The fixed question and answer row a drafting request carries when the paper's cause title names its sides
// differently from the court template's Petitioner and Respondent. The words come from causeSideLabelsFor, the same
// source the cause title prints from, in the paper's own language, and follow the title's own label rule for the
// number of named parties (the bracket plural, or the labels-by-count word). Where the title prints the template's own
// pair the helper returns null and the request stays as it was.
import type { DocTypeDefinition } from './doctype';
import type { MatterBodyV1, PaperSides } from './matter';
import { markRowWordsOwned } from './appRowTitles';
import { causeSideLabelsWithOrigin } from './causeLabels';
import { realParties } from './hiddenWords';
import { hindiPartyLabel, hindiRoleLabel, printLanguageOf } from './hindiPrint';
import { isNewPaperLayout } from './paperLayout';
import { labelsByCount, paperChoicesOf } from './paperChoices';
import { partyLabel } from './parts';
import { hasDraftText } from './visibleText';

export const PAPER_SIDE_WORDS_QUESTION = 'How this paper names the two sides';

// The leader dots of a printed side label are the line's punctuation, not a word.
const bareWord = (label: string): string => label.replace(/^[\s.\u2026]+/, '').replace(/\s+$/, '');

// The number of named parties the cause title prints under a side: its own register rule.
const namedCount = (matter: MatterBodyV1, role: string): number =>
  realParties(matter.parties).filter((party) => party.roleChosen !== false && party.role === role
    && hasDraftText(matter, party.name)).length;

// The word the title prints for a side label: the label as printed, or with the labels-by-count choice of the draft
// the word for the named parties on that side. A side with no named party prints nothing in the title, so its word
// stays the printed label itself.
const printedWord = (rawLabel: string, count: number, byCount: boolean): string =>
  bareWord(count > 0 && byCount ? partyLabel(rawLabel, count) : rawLabel);

/** The row for a paper whose cause title prints its own side words, or null when the title prints Petitioner and Respondent. */
export const paperSideWordAnswer = (
  definition: DocTypeDefinition,
  matter: MatterBodyV1,
): { question: string; answer: string } | null => {
  if (definition.family === 'notice') return null;
  // An old draft (no paperLayout 2) keeps the request it sent before this row existed.
  if (!isNewPaperLayout(matter)) return null;
  // The impleadment application's title prints the template pair and its request stays as it was, with no row.
  const labelsAndOrigin = causeSideLabelsWithOrigin(definition, matter);
  if (labelsAndOrigin === undefined) return null;
  const labels = labelsAndOrigin.labels;
  const hindi = printLanguageOf(matter) === 'hi';
  const byCount = labelsByCount(paperChoicesOf(matter));
  const firstEn = printedWord(labels.petitioner, namedCount(matter, 'petitioner'), byCount);
  const secondEn = printedWord(labels.respondent, namedCount(matter, 'respondent'), byCount);
  if (firstEn === '' || secondEn === '') return null;
  // The title prints the whole side pair in Hindi only when every side of the type has its exact Hindi word;
  // otherwise every side prints its English label. The row names the pair the title prints.
  const englishSides = [labels.petitioner, labels.respondent,
    ...(labels.proforma === undefined ? [] : [labels.proforma])];
  const sidesHindi = englishSides.every((label) => hindiPartyLabel(label) !== null);
  const firstHi = sidesHindi
    ? printedWord(hindiPartyLabel(labels.petitioner) ?? labels.petitioner, namedCount(matter, 'petitioner'), byCount)
    : firstEn;
  const secondHi = sidesHindi
    ? printedWord(hindiPartyLabel(labels.respondent) ?? labels.respondent, namedCount(matter, 'respondent'), byCount)
    : secondEn;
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

// One side's plain word for one named party or for several: the title's own label with the leader dots dropped and
// its plural bracket resolved by the title's own rule (partyLabel), so no bracket is left in the word.
const plainSideWord = (label: string, count: 1 | 2): string => bareWord(partyLabel(label, count));

/**
 * The plain words both sides print by, for one named party and for several, in the paper's language, from the same
 * source as the title (causeSideLabelsFor). Null wherever the title prints the template's pair, for a notice and for
 * an old draft, so the request stays as it was. Never reads an answer, a fact or any typed text.
 */
export const paperSidesFor = (
  definition: DocTypeDefinition,
  matter: MatterBodyV1,
): PaperSides | null => {
  if (definition.family === 'notice') return null;
  // An old draft (no paperLayout 2) keeps the request it sent before this field existed.
  if (!isNewPaperLayout(matter)) return null;
  const labelsAndOrigin = causeSideLabelsWithOrigin(definition, matter);
  if (labelsAndOrigin === undefined) return null;
  const labels = labelsAndOrigin.labels;
  // The title prints the whole side pair in Hindi only when every side of the type has its exact Hindi word;
  // otherwise every side prints its English label. The words are the ones the title prints.
  const hindi = printLanguageOf(matter) === 'hi';
  const englishSides = [labels.petitioner, labels.respondent,
    ...(labels.proforma === undefined ? [] : [labels.proforma])];
  const sidesHindi = hindi && englishSides.every((label) => hindiPartyLabel(label) !== null);
  const wordOf = (label: string): string => (sidesHindi ? hindiPartyLabel(label) ?? label : label);
  const first = wordOf(labels.petitioner);
  const second = wordOf(labels.respondent);
  const sides: PaperSides = {
    petitioner: { one: plainSideWord(first, 1), many: plainSideWord(first, 2) },
    respondent: { one: plainSideWord(second, 1), many: plainSideWord(second, 2) },
  };
  const words = [sides.petitioner.one, sides.petitioner.many, sides.respondent.one, sides.respondent.many];
  return words.some((word) => word === '') ? null : sides;
};
