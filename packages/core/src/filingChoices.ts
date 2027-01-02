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
const PLAIN_NO_WORDS: readonly string[] = ['no', 'none', 'none filed', 'nil', 'नहीं', 'कोई नहीं', 'शून्य'];
// The one way a short answer is read: without a final full stop or danda, extra spaces and letter case.
const bareAnswer = (answer: string): string => answer.trim().replace(/[.।]$/, '').trim().replace(/\s+/g, ' ').toLowerCase();

// The written interview answer on an earlier petition: true when the whole answer is one of the fixed plain no list,
// English or Hindi. It never decides the declaration; it only says whether the typed answer is a plain no (for the
// question offered on the Brief step and to keep that plain no from printing again under a stored none_filed choice).
export const earlierPetitionPlainNoAnswer = (
  interview: readonly InterviewAnswer[] | undefined,
): string | null => {
  const given = [...(interview ?? [])].reverse().find((one) =>
    one.key === 'earlier_proceedings' && !one.notApplicable && hasVisibleText(one.answer));
  if (given === undefined) return null;
  const text = given.answer.trim();
  return PLAIN_NO_WORDS.includes(bareAnswer(text)) ? text : null;
};

export const earlierPetitionChoiceFromInterview = (
  interview: readonly InterviewAnswer[] | undefined,
): EarlierPetitionChoice | null => (earlierPetitionPlainNoAnswer(interview) === null ? null : 'none_filed');

// A written answer that states nothing on an earlier petition by itself: the whole answer is one of these words, or
// signs without any letter or digit. "Not applicable" is no declaration, because it could be untrue, and a bare Yes
// names no case. In a new draft such an answer never prints and never counts as a record.
const SAYS_NOT_APPLICABLE: readonly string[] = ['n/a', 'na', 'n.a', 'not applicable', 'लागू नहीं'];
const SAYS_ONLY_YES: readonly string[] = ['yes', 'हाँ', 'हां'];
const onlySigns = (answer: string): boolean => !/[\p{L}\p{N}]/u.test(answer);
const statesNothing = (answer: string): boolean => onlySigns(answer)
  || SAYS_NOT_APPLICABLE.includes(bareAnswer(answer)) || SAYS_ONLY_YES.includes(bareAnswer(answer));

// The longer plain-no list decides only that a written answer agrees with a stored none_filed choice: the plain no
// words and the answers that state nothing, except a bare Yes, which speaks against the choice.
const NONE_FILED_AGREE_WORDS: ReadonlySet<string> = new Set([
  ...PLAIN_NO_WORDS, ...SAYS_NOT_APPLICABLE,
]);
const earlierProceedingAnswersShown = (interview: readonly InterviewAnswer[] | undefined): string[] =>
  (interview ?? []).filter((one) => one.key === 'earlier_proceedings' && !one.notApplicable && hasVisibleText(one.answer))
    .map((one) => one.answer);
const noneFiledAnswerAgrees = (answer: string): boolean =>
  onlySigns(answer) || NONE_FILED_AGREE_WORDS.has(bareAnswer(answer));
const earlierPetitionAnswersStateNothing = (interview: readonly InterviewAnswer[] | undefined): boolean => {
  const answers = earlierProceedingAnswersShown(interview);
  return answers.length > 0 && answers.every(statesNothing);
};
// True when there is at least one visible written answer and every one of them is in the longer plain-no list.
export const earlierPetitionNoneFiledAgreesAnswer = (interview: readonly InterviewAnswer[] | undefined): boolean => {
  const answers = earlierProceedingAnswersShown(interview);
  return answers.length > 0 && answers.every(noneFiledAnswerAgrees);
};

// Register order, as every reader uses it (printedTexts.byRegisterOrder). Written out here so printedTexts can import
// this file without a cycle.
const byRegisterOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The advocate's choice on an earlier petition, new draft and old alike: only the two exact stored values count;
// anything else stored, blank or absent, is no choice at all, so nothing is declared for them. A typed answer is
// never read as the choice: a declaration in court papers never comes from a guess.
export const earlierPetitionChoice = (m: MatterBodyV1): EarlierPetitionChoice | null => {
  const stored: CaseDetails['earlierPetition'] = m.caseDetails?.earlierPetition;
  return stored === 'none_filed' || stored === 'filed' ? stored : null;
};

// A new draft with a plain no typed in the interview and no stored choice: this opens a question for the advocate
// (print the declaration?), never the declaration itself.
export const earlierPetitionQuestion = (m: MatterBodyV1): boolean => {
  if (!isNewPaperLayout(m) || earlierPetitionChoice(m) !== null) return false;
  const typed = earlierPetitionPlainNoAnswer(m.interview);
  if (typed === null) return false;
  // Answered No to the question for this same typed answer: the question stays away until the answer changes.
  return m.caseDetails?.earlierQuestionDismissed !== typed;
};

// What the file goes by: the stored choice, or, while the question above stands open and no earlier case is recorded,
// the declaration as the file printed it before the question existed. The question can change it: a No stored for that
// answer prints no declaration.
export const earlierPetitionInForce = (m: MatterBodyV1): EarlierPetitionChoice | null => {
  const stored = earlierPetitionChoice(m);
  if (stored !== null) return stored;
  return earlierPetitionQuestion(m) && !(m.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref))
    ? 'none_filed' : null;
};

// The advocate answered No to printing the declaration, so the paper says nothing about an earlier petition: the
// checks say so in words of their own, and the file never goes out silent on it.
export const earlierPetitionNothingStated = (m: MatterBodyV1): boolean => {
  if (!isNewPaperLayout(m) || earlierPetitionInForce(m) !== null) return false;
  const typed = earlierPetitionPlainNoAnswer(m.interview);
  return typed !== null && m.caseDetails?.earlierQuestionDismissed === typed
    && !(m.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref));
};

// A new draft that stores none_filed while the record names an earlier case or the written answer says more than a
// plain no: the declaration and the record disagree, so the download stops instead of printing nothing in silence.
// The detail names the cause so the panel can say which place disagrees: a fuller typed answer in the Brief comes
// first when both are there, else an earlier case recorded in the case details.
// The other way round, filed stored and a bare no written in the Brief, stops too, naming both places.
export type EarlierPetitionNoneConflictDetail = 'conflict_none' | 'conflict_none_record' | 'conflict_filed_no';
export const earlierPetitionNoneConflictDetail = (m: MatterBodyV1): EarlierPetitionNoneConflictDetail | null => {
  const stored = earlierPetitionChoice(m);
  if (!isNewPaperLayout(m) || stored === null) return null;
  if (earlierPetitionStatement(m) !== 'conflict') return null;
  if (stored === 'filed') return earlierPetitionPlainNoAnswer(m.interview) === null ? null : 'conflict_filed_no';
  const answered = m.interview.some((given) => given.key === 'earlier_proceedings' && !given.notApplicable
    && hasVisibleText(given.answer));
  const plainNoAnswer = earlierPetitionNoneFiledAgreesAnswer(m.interview);
  if (answered && !plainNoAnswer) return 'conflict_none';
  const recorded = (m.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref));
  return recorded ? 'conflict_none_record' : null;
};
export const earlierPetitionNoneConflict = (m: MatterBodyV1): boolean =>
  earlierPetitionNoneConflictDetail(m) !== null;

// The party the register names as the deponent: the first with that role in register order, whatever order the stored
// list is in. A hidden word is no party and is never the deponent (hiddenWords.ts). The export prints this name when
// none was typed, and the download gate reads the same one.
export const deponentOnRegister = (m: Pick<MatterBodyV1, 'parties'>): Party | null =>
  realParties(m.parties).filter((p) => p.role === 'deponent' && p.roleChosen !== false).sort(byRegisterOrder)[0] ?? null;

// The impleadment question "Is the person to be added making this application?" (a yes/no question: its button
// stores boolean true for Yes, boolean false for No, and nothing when not chosen). A new draft reads that stored
// value alone: any other stored text is not chosen. An old draft keeps the earlier reading of typed text.
export const madeByNewParty = (
  m: Pick<MatterBodyV1, 'parties'> & { docAnswers?: MatterBodyV1['docAnswers']; paperLayout?: unknown },
): 'yes' | 'no' | null => {
  const answer = docAnswerOf(m.docAnswers, 'made_by_new_party');
  if (isNewPaperLayout(m)) return answer === true ? 'yes' : answer === false ? 'no' : null;
  if (answer === true || (typeof answer === 'string' && PLAIN_YES.test(answer))) return 'yes';
  return answer === false ? 'no' : null;
};

// True when the impleadment application's answer says the person to be added is making the application and no named
// other_person row is recorded, so a party recorded with the deponent role is that person to be added. A separate
// deponent-role party (an authorised signatory when the answer is No, or a second party beside an other_person row)
// is not the added side.
export const otherPartyDeponentIsAdded = (m: Pick<MatterBodyV1, 'parties'> & { docAnswers?: MatterBodyV1['docAnswers']; paperLayout?: unknown }): boolean => {
  if (madeByNewParty(m) !== 'yes') return false;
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
export const deponentOnRegisterFor = (m: Pick<MatterBodyV1, 'parties'> & { docAnswers?: MatterBodyV1['docAnswers']; paperLayout?: unknown },
  definition: DocTypeDefinition | null): Party | null => {
  const recorded = deponentOnRegister(m);
  if (recorded !== null || definition === null) return recorded;
  if (definition.id === 'counter_affidavit') return deponentForDocument(m, definition.id);
  // On the impleadment application the answer that the person to be added is making the application names that
  // person as the deponent, so the register entry of the added party is the one the affidavit prints.
  if (definition.id === 'other_party_application') {
    if (madeByNewParty(m) === 'yes') {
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
  const choice = earlierPetitionInForce(m);
  if (choice === null) return 'unset';
  const answered = m.interview.some((given) => given.key === 'earlier_proceedings' && !given.notApplicable && hasVisibleText(given.answer));
  const refsRecorded = (m.earlierProceedingRefs ?? []).some((ref) => hasVisibleText(ref));
  // A new draft counts a written answer as a record unless it is a plain no: with none_filed chosen, every written
  // answer in the longer plain no list agrees with the choice; with filed chosen, L1's fixed list decides, so a bare
  // no beside filed is the contradiction L1's stop names.
  const plainNoAnswer = isNewPaperLayout(m) && choice === 'none_filed'
    ? earlierPetitionNoneFiledAgreesAnswer(m.interview)
    : earlierPetitionChoiceFromInterview(m.interview) === 'none_filed';
  // With filed chosen, an answer that states nothing is no record of a case either.
  const saysNothing = choice === 'filed' && earlierPetitionAnswersStateNothing(m.interview);
  // A plain no beside filed is the contradiction also where a case is recorded: the no would vanish without a word.
  if (isNewPaperLayout(m) && choice === 'filed' && plainNoAnswer) return 'conflict';
  const recorded = refsRecorded || (isNewPaperLayout(m) ? answered && !plainNoAnswer && !saysNothing : answered);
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
// own paragraph, and a bare no with no choice made never prints as a paragraph; an old draft prints it only where the advocate declared one. A conflicting choice prints nothing in
// either.
export const earlierPetitionAnswerPrinted = (m: MatterBodyV1): boolean => {
  const statement = earlierPetitionStatement(m);
  if (!isNewPaperLayout(m)) return statement === 'filed';
  // Also beside a recorded case: the case prints, a bare no never does.
  if (earlierPetitionPlainNoAnswer(m.interview) !== null) return false;
  // Nor does an answer that states nothing: with no case recorded and no choice made, the download stops.
  if (earlierPetitionAnswersStateNothing(m.interview)) return false;
  if (statement === 'none_filed' && earlierPetitionNoneFiledAgreesAnswer(m.interview)) return false;
  return statement !== 'conflict';
};
