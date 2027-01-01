// Two readings of the matter that more than one reader needs, kept in one place so the writer, the parts and the
// download gate cannot read them differently. Pure: no I/O, no clock, no DOM.
import type { CaseDetails, DocumentId, EarlierPetitionChoice, InterviewAnswer, MatterBodyV1, Party } from './matter';
import type { DocTypeDefinition } from './doctype';
import { docAnswerOf } from './docAnswers';
import { realParties } from './hiddenWords';
import { hasVisibleText } from './visibleText';
import { isNewPaperLayout } from './paperLayout';

// The answer to a yes/no question that says yes in the words the answer box accepts.
const PLAIN_YES = /^\s*(yes|y|हाँ|हां)(?![\p{L}\p{M}])(?!\s*(?:[-/]|or\b|no\b))/iu;

// The whole answer to the earlier-proceedings question is a plain no only when it is one of the fixed short
// list, English or Hindi. Any other answer, a sentence or extra words included, is not read as a declaration
// and stays for the advocate.
const PLAIN_NO_ANSWER = /^\s*(?:no|no\.|none|none\s+filed|nil|नहीं|नहीं।|कोई\s+नहीं)\s*$/iu;

// The written interview answer on an earlier petition, read as the none_filed choice only when the whole answer
// is one of the fixed list. Any answer with more words is not read as filed or as none_filed, because prose
// does not settle a declaration.
export const earlierPetitionChoiceFromInterview = (
  interview: readonly InterviewAnswer[] | undefined,
): EarlierPetitionChoice | null => {
  const given = [...(interview ?? [])].reverse().find((one) =>
    one.key === 'earlier_proceedings' && !one.notApplicable && hasVisibleText(one.answer));
  if (given === undefined) return null;
  const text = given.answer.trim();
  return PLAIN_NO_ANSWER.test(text) ? 'none_filed' : null;
};

// Register order, as every reader uses it (printedTexts.byRegisterOrder). Written out here so printedTexts can import
// this file without a cycle.
const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);


// The advocate's choice on an earlier petition. Only the two exact values count; anything else stored, blank or
// absent, is no choice at all, so nothing is declared for them. A new draft whose written answer on earlier
// proceedings is a plain no takes the none_filed choice; an old draft reads the stored choice only, as it always did.
export const earlierPetitionChoice = (m: MatterBodyV1): EarlierPetitionChoice | null => {
  const stored: CaseDetails['earlierPetition'] = m.caseDetails?.earlierPetition;
  if (stored === 'none_filed' || stored === 'filed') return stored;
  if (!isNewPaperLayout(m)) return null;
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
  // A new draft with none_filed chosen counts a written answer as a record unless that answer is itself the plain
  // no from the fixed list that produced the choice; any other answer contradicts the declaration.
  const plainNoAnswer = earlierPetitionChoiceFromInterview(m.interview) === 'none_filed';
  const recorded = (m.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref))
    || (isNewPaperLayout(m) ? answered && (choice === 'filed' || !plainNoAnswer) : answered);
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

// The written answer about an earlier petition prints with a filed choice, with the none_filed statement and with no
// choice made on a new draft, except that an answer which produced the none_filed choice is not printed again as its
// own paragraph; an old draft prints it only where the advocate declared one. A conflicting choice prints nothing in
// either.
export const earlierPetitionAnswerPrinted = (m: MatterBodyV1): boolean => {
  const statement = earlierPetitionStatement(m);
  if (!isNewPaperLayout(m)) return statement === 'filed';
  if (statement === 'none_filed' && earlierPetitionChoiceFromInterview(m.interview) === 'none_filed') return false;
  return statement !== 'conflict';
};
