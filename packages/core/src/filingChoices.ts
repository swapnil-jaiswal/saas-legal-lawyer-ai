// Two readings of the matter that more than one reader needs, kept in one place so the writer, the parts and the
// download gate cannot read them differently. Pure: no I/O, no clock, no DOM.
import type { CaseDetails, DocumentId, EarlierPetitionChoice, InterviewAnswer, MatterBodyV1, Party } from './matter';
import type { DocTypeDefinition } from './doctype';
import { docAnswerOf } from './docAnswers';
import { realParties } from './hiddenWords';
import { hasVisibleText } from './visibleText';

// The answer to a yes/no question that says yes in the words the answer box accepts.
const PLAIN_YES = /^\s*(yes|y|हाँ|हां)(?![\p{L}\p{M}])(?!\s*(?:[-/]|or\b|no\b))/iu;

// Register order, as every reader uses it (printedTexts.byRegisterOrder). Written out here so printedTexts can import
// this file without a cycle.
const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The whole answer to the earlier-proceedings question is a plain no: a no word on its own, or one fixed
// negative sentence with no further words added, in English or Hindi. Any answer with more words (a pending
// earlier petition, a case number, another assertion) is not read as a declaration and stays for the advocate.
const NEG_STEP = '(?:filed|instituted|challenged|moved|preferred|presented|appealed)';
const NEG_STEPS = '(?:' + NEG_STEP + '(?:\\s+(?:or|and)\\s+' + NEG_STEP + ')*)';
const NEG_SUBJECT = '(?:(?:(?:the|this|that)\\s+)?(?:earlier\\s+)?(?:proceeding|petition|case|application|order|matter)s?|it|they)';
// A plain no joined to a second negation on the same step ("No earlier petition was not filed.") is not a
// declaration that none was filed; it stays for the advocate.
const DOUBLE_NEGATIVE = new RegExp(
  '\\bno\\s+(?:such\\s+)?(?:earlier\\s+)?(?:proceeding|petition|case|application|order|matter)s?\\s+' +
  '(?:(?:was|were|is|are|has|have|had)\\s+)?(?:ever\\s+)?(?:been\\s+)?(?:not|never)\\b', 'iu');
const PLAIN_NO_ANSWER = new RegExp(
  '^\\s*(?:' +
    '(?:no|none|नहीं|नही)(?:[\\s,.;:।!]*(?:no|none|नहीं|नही))*' +
  '|' +
    '(?:no[\\s,.;:।!—-]*)?(?:' +
      '(?:' + NEG_SUBJECT + '\\s+)?' +
      '(?:(?:has|have|had|is|are|was|were)\\s+)?' +
      '(?:not|never)(?:\\s+ever)?(?:\\s+been)?\\s+' + NEG_STEPS +
      '(?:\\s+by\\s+(?:the\\s+)?(?:petitioner|applicant|appellant|respondent)s?)?' +
      '(?:\\s+in\\s+any\\s+earlier\\s+(?:proceeding|petition|case|application)s?)?' +
    '|' +
      '(?:none|nothing)(?:\\s+of\\s+(?:it|them|these|those))?\\s+' +
      '(?:(?:was|were|is|are|has\\s+been|have\\s+been|had\\s+been)\\s+)?' +
      '(?:ever\\s+)?' + NEG_STEPS +
      '(?:\\s+by\\s+(?:the\\s+)?(?:petitioner|applicant|appellant|respondent)s?)?' +
      '(?:\\s+in\\s+any\\s+earlier\\s+(?:proceeding|petition|case|application)s?)?' +
    '|' +
      'no\\s+(?:such\\s+)?earlier\\s+(?:proceeding|petition|case|application)s?' +
      '(?:\\s+(?:was|were|is|are|has|have|had)\\s+(?:ever\\s+)?(?:been\\s+)?)?' +
      '(?:' + NEG_STEPS +
        '(?:\\s+by\\s+(?:the\\s+)?(?:petitioner|applicant|appellant|respondent)s?)?' +
        '(?:\\s+in\\s+any\\s+earlier\\s+(?:proceeding|petition|case|application)s?)?' +
      ')?' +
    ')' +
  '|' +
    '(?:इस\\s+)?आदेश\\s+को\\s+किसी\\s+पूर्व\\s+(?:कार्यवाही|याचिका)\\s+में\\s+चुनौती\\s+नहीं\\s+दी\\s+गई(?:\\s+है)?' +
  '|' +
    '(?:कोई\\s+)?नहीं(?:\\s+दी(?:\\s+गई)?)?' +
  '|' +
    'कोई\\s+पूर्व\\s+(?:कार्यवाही|याचिका)\\s+(?:दाखिल\\s+)?नहीं(?:\\s+हुई)?' +
  ')\\s*[.।!?]*\\s*$', 'iu');

// A clause that states a step taken on an earlier petition (filed, pending, challenged, dismissed, moved, preferred,
// appealed) in English or Hindi. Each step word is affirmative unless a negative word stands right before it
// (English) or right after it (Hindi); a negative elsewhere in the clause does not cover it, and clauses split
// on a dash, a colon, a sentence end and the common joiners so "No —" cannot hide the step that follows.
const CLAUSE_SPLIT = /[;,\n।:—–.!?]+|\b(?:and|but|however|while|whereas)\b|और|किंतु|लेकिन|परंतु|परन्तु/iu;
const AFFIRMATIVE_CLAUSE = /\b(?:filed|filing|pending|challenged|challenge|dismissed|moved|preferred|instituted|presented|appealed|appeal|assailed)\b|चुनौती|दाखिल|दायर|अपील|लंबित/iu;
const NEGATED_BEFORE = /(?:\b(?:not|never|no|none|nothing|neither|nor|without|cannot|can't|didn't|doesn't|wasn't|isn't|hasn't|haven't|hadn't|won't)\b|नहीं|नही|बिना)(?:\s+[\p{L}\p{M}\d.]+){0,5}\s*$/iu;
const NEGATED_AFTER = /^\s*(?:नहीं|नही)/u;
const assertsAffirmative = (text: string): boolean => {
  for (const clause of text.split(CLAUSE_SPLIT)) {
    const steps = new RegExp(AFFIRMATIVE_CLAUSE.source, 'giu');
    let step: RegExpExecArray | null;
    while ((step = steps.exec(clause)) !== null) {
      const before = clause.slice(0, step.index);
      const after = clause.slice(step.index + step[0].length);
      if (!NEGATED_BEFORE.test(before) && !NEGATED_AFTER.test(after)) return true;
    }
  }
  return false;
};

// The advocate's choice on an earlier petition. Only the two exact values count; anything else stored, blank or
// absent, is no choice at all, so nothing is declared for them. When the choice was not made and the written
// interview answer is wholly negative about earlier proceedings, that answer fills the none_filed choice; an
// answer that asserts a challenge or a filing anywhere in it is never read as filed or as none_filed, because the
// cases it names must be recorded first.
export const earlierPetitionChoiceFromInterview = (
  interview: readonly InterviewAnswer[] | undefined,
): EarlierPetitionChoice | null => {
  const given = [...(interview ?? [])].reverse().find((one) =>
    one.key === 'earlier_proceedings' && !one.notApplicable && hasVisibleText(one.answer));
  if (given === undefined) return null;
  const text = given.answer.trim();
  if (PLAIN_YES.test(text) || assertsAffirmative(text) || DOUBLE_NEGATIVE.test(text)) return null;
  return PLAIN_NO_ANSWER.test(text) ? 'none_filed' : null;
};

export const earlierPetitionChoice = (m: MatterBodyV1): EarlierPetitionChoice | null => {
  const stored: CaseDetails['earlierPetition'] = m.caseDetails?.earlierPetition;
  if (stored === 'none_filed' || stored === 'filed') return stored;
  const inferred = earlierPetitionChoiceFromInterview(m.interview);
  // A draft that recorded an earlier case keeps printing it when no choice was stored: a written no answer
  // fills the radio but never turns the recorded case into a conflict that hides both lines.
  if (inferred === 'none_filed' && (m.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref))) return null;
  return inferred;
};

// The party the register names as the deponent: the first with that role in register order, whatever order the stored
// list is in. A hidden word is no party and is never the deponent (hiddenWords.ts). The export prints this name when
// none was typed, and the download gate reads the same one.
export const deponentOnRegister = (m: Pick<MatterBodyV1, 'parties'>): Party | null =>
  realParties(m.parties).filter((p) => p.role === 'deponent' && p.roleChosen !== false).sort(byRegisterOrder)[0] ?? null;

// True when the impleadment application's answer says the person to be added is making the application and no named
// other_person row is recorded, so a party recorded with the deponent role is that person to be added. A separate
// deponent-role party (an authorised signatory when the answer is No, or a second party beside an other_person row)
// is not the added side.
export const otherPartyDeponentIsAdded = (m: Pick<MatterBodyV1, 'parties'> & { docAnswers?: MatterBodyV1['docAnswers'] }): boolean => {
  const answer = docAnswerOf(m.docAnswers, 'made_by_new_party');
  const yes = answer === true || (typeof answer === 'string' && PLAIN_YES.test(answer));
  if (!yes) return false;
  return !realParties(m.parties).some((party) => party.role === 'other_person' && party.roleChosen !== false
    && hasVisibleText(party.name));
};

// The deponent the paper takes from the register: a party whose role is deponent, else on a counter affidavit the
// one named respondent, who swears the reply. Two or more respondents with no deponent recorded settle nobody.
export const deponentForDocument = (m: Pick<MatterBodyV1, 'parties'>, document: DocumentId): Party | null => {
  const byRole = deponentOnRegister(m);
  if (byRole !== null) return byRole;
  if (document !== 'counter_affidavit') return null;
  const respondents = realParties(m.parties)
    .filter((p) => p.role === 'respondent' && p.roleChosen !== false && typeof p.name === 'string' && p.name.trim() !== '')
    .sort(byRegisterOrder);
  return respondents.length === 1 ? respondents[0] ?? null : null;
};

// The deponent a paper that swears an affidavit prints when the advocate has not named one: a counter affidavit's
// one named respondent, else the sole applicant side party, where the paper names no deponent role of its own to
// record. A stay vacation application is sworn through its one affidavit and offers no deponent role, so its sole
// petitioner signs it. The impleadment application names the added person as the deponent when its answer says the
// added person makes the application. A paper that offers a deponent role keeps asking for it, and a paper with no
// sworn section has no deponent.
export const deponentOnRegisterFor = (m: Pick<MatterBodyV1, 'parties'> & { docAnswers?: MatterBodyV1['docAnswers'] },
  definition: DocTypeDefinition | null): Party | null => {
  const recorded = deponentOnRegister(m);
  if (recorded !== null || definition === null) return recorded;
  if (definition.id === 'counter_affidavit') return deponentForDocument(m, definition.id);
  // On the impleadment application the answer that the person to be added is making the application names that
  // person as the deponent, so the register entry of the added party is the one the affidavit prints.
  if (definition.id === 'other_party_application') {
    const answer = docAnswerOf(m.docAnswers, 'made_by_new_party');
    const yes = answer === true || (typeof answer === 'string' && PLAIN_YES.test(answer));
    if (yes) {
      const added = realParties(m.parties)
        .filter((party) => party.role === 'other_person' && party.roleChosen !== false && hasVisibleText(party.name))
        .sort(byRegisterOrder);
      return added.length === 1 ? added[0]! : null;
    }
    // Answered No (or an older draft with no answer): the paper's own sole petitioner swears, as on any other
    // application with one applicant.
    const applicants = realParties(m.parties)
      .filter((party) => party.role === 'petitioner' && party.roleChosen !== false && hasVisibleText(party.name))
      .sort(byRegisterOrder);
    if (applicants.length === 1) return applicants[0]!;
    return null;
  }
  const soleApplicantPaper = definition.family === 'application'
    || definition.id === 'writ_rejoinder_affidavit'
    || definition.id === 'interim_order_application';
  if (!soleApplicantPaper || !definition.sections.some((section) => section.sworn)
    || definition.parties.some((side) => side.role === 'deponent')) return null;
  const applicants = realParties(m.parties)
    .filter((party) => party.role === 'petitioner' && party.roleChosen !== false && hasVisibleText(party.name))
    .sort(byRegisterOrder);
  return applicants.length === 1 ? applicants[0]! : null;
};

// The register entry of the deponent the file names: the party whose name, trimmed, is the printed name. A party with
// the role 'deponent' is preferred, then register order. No match, or no name, means no entry: the particulars then
// print as the blank, never another party's. A hidden word is no party: its phrase names no deponent entry.
export const deponentEntry = (m: MatterBodyV1, printedName: string | null | undefined): Party | null => {
  if (typeof printedName !== 'string' || printedName.trim() === '') return null;
  const wanted = printedName.trim();
  const matches = realParties(m.parties).filter((p) => p.name.trim() === wanted).slice().sort(byRegisterOrder);
  return matches.find((p) => p.role === 'deponent') ?? matches[0] ?? null;
};

// What the file states about an earlier petition. The choice has to agree with the record: the record either names an
// earlier case or holds a written answer about one. The writer prints exactly this and the download gate reads exactly
// this, so no word of the declaration reaches the page without a check.
export type EarlierPetitionStatement = 'unset' | 'conflict' | EarlierPetitionChoice;
export const earlierPetitionStatement = (m: MatterBodyV1): EarlierPetitionStatement => {
  const choice = earlierPetitionChoice(m);
  if (choice === null) return 'unset';
  const answered = m.interview.some((given) => given.key === 'earlier_proceedings' && !given.notApplicable && hasVisibleText(given.answer));
  const recorded = (m.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref))
    || (choice === 'filed' && answered);
  return (choice === 'filed') === recorded ? choice : 'conflict';
};

// The earlier cases the file prints, one to a line, blank lines dropped. A declaration the advocate made prints them,
// and so does no choice at all: a draft written before the choice existed recorded these cases and its file printed
// them, and it keeps every line it printed. A choice the record contradicts prints none of them, because the file then
// states nothing about an earlier petition. The warning that the choice is still open is the writer's to raise.
export const earlierPetitionRefsPrinted = (m: MatterBodyV1): readonly string[] => {
  const statement = earlierPetitionStatement(m);
  if (statement !== 'filed' && statement !== 'unset') return [];
  return (m.earlierProceedingRefs ?? []).filter((ref) => hasVisibleText(ref));
};

// The written answer about an earlier petition prints in the earlier_proceedings slot with a filed choice, with the
// none_filed statement, and with no choice made; a conflicting choice prints nothing.
export const earlierPetitionAnswerPrinted = (m: MatterBodyV1): boolean => {
  const statement = earlierPetitionStatement(m);
  return statement !== 'conflict';
};
