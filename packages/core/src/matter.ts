import type { IsoDate, IsoDateTime } from './types';
import type { AuthorityEntry, CitationConfirmation } from './citations';
import type { SelfCheckRecord } from './selfCheck';
import type { DocTypeId, SectionKey } from './doctype';
import type { DiaryEntry } from './caseDiary';
import type { ReadingRecord } from './reading/contract';
export type PartyRole = 'petitioner' | 'respondent' | 'proforma_respondent' | 'deponent' | 'other_person';
export interface Party { id: string; role: PartyRole; order: number; name: string; aliases: string[];
  description: string;    // every party's name and aliases are masked; there is no opt-out (a register name never leaves)
  // Typed by the advocate in the register, printed only in the deponent's affidavit line; absent or blank prints the
  // blank rule, never a guessed value. A draft saved before these fields opens unchanged.
  age?: string; parentage?: string; address?: string;
  // The capacity in which a deponent signs for another: guardian of a minor, next friend of a person of unsound mind,
  // or attorney under a power of attorney. Absent means the deponent signs in their own person. signingFor names the
  // person the deponent signs for, printed after the capacity in the bracket for a guardian.
  signingAs?: 'guardian' | 'next_friend' | 'attorney'; signingFor?: string;
  // Set to false on a party added in the register whose role the advocate has not chosen yet. The role above is then
  // only a placeholder: the party is never counted or printed under it, the row shows "Role not chosen" and the
  // export gate blocks with a repair until a role is picked. Absent (or true) means the role is the advocate's own:
  // a draft saved before this field opens unchanged, and choosing a role removes the key.
  roleChosen?: false;
  // Set only on a word the advocate hid that is not a party (hiddenWords.ts): masked like a name, never printed.
  hidden?: true }
export type FactSource = 'bare_facts' | 'impugned_order' | 'interview' | 'answer' | 'advocate';
// carriedFrom: set on a fact or row copied into a new paper from an earlier paper. It arrives proposed and waits for
// the advocate to confirm it again. Absent on every entry saved before this field, so an old draft opens unchanged.
export type CarriedFrom = 'earlier_paper';
export interface Fact { id: string; text: string; source: FactSource; status: 'proposed' | 'confirmed'; quote: string | null; createdAt: IsoDateTime;
  carriedFrom?: CarriedFrom }
export interface ChronologyEntry { id: string; date: IsoDate | null; dateText: string; event: string; factIds: string[];
  annexureId: string | null; quote: string | null; status: 'proposed' | 'confirmed';
  // Set only on a row the model proposed whose words could not be placed in the source, so it has no quote to show.
  // Without it such a row would look like one the advocate typed, and would print before anyone confirmed it.
  proposedBy?: 'model';
  carriedFrom?: CarriedFrom }
export interface Annexure { id: string; label: string; description: string; date: IsoDate | null; attached: boolean; scanned: boolean
  /** The application this paper is filed with. Absent means the petition. */
  application?: string
  /** The advocate ticked this annexure as the impugned order or decree of an appeal. Absent means not ticked; an old
   *  draft has none, and the export gate asks for it. */
  impugned?: boolean }
export type InterviewKey =
  | 'territorial_jurisdiction' | 'maintainability_alternative_remedy' | 'delay' | 'earlier_proceedings'
  | 'necessary_parties' | 'urgency' | 'deponent_authority' | 'filed_under' | 'appeal_late';
export interface InterviewAnswer { key: InterviewKey; answer: string; notApplicable: boolean; answeredAt: IsoDateTime }
export interface ImpugnedOrder { text: string; date: IsoDate | null; authority: string; reference: string }
// A document type is a definition id, so any id the registry holds is a DocumentId. The two version 1 ids stay named
// here, and nothing about their behaviour changes.
export type DocumentId = 'petition' | 'stay' | DocTypeId;
// The ten sections of version 1, exact: a name that does not exist is a compile error. The prompt name of a version 1
// section is `section.${ModelSectionId}`, so a typing mistake in it fails to compile as well.
export type V1SectionId = 'cause_title' | 'synopsis' | 'list_of_dates' | 'facts' | 'grounds' | 'prayer' | 'affidavit'
  | 'verification' | 'stay_application' | 'stay_affidavit';
// A section a matter may hold: a version 1 section, or the key of any other document type's definition. The keys of a
// definition are its own type (SectionKey in doctype.ts), and the v1 model sections stay the exact union below.
export type SectionId = V1SectionId | SectionKey;
export type ModelSectionId = Exclude<V1SectionId, 'cause_title' | 'list_of_dates'>;   // these two are built by code
export type Basis = 'personal_knowledge' | 'records' | 'legal_advice';
// text holds real names in the browser; may contain {{para:<id>}} and {{cite:<authorityId>#<passageId>}}
export interface Paragraph { id: string; text: string; factIds: string[]; basis: Basis | null;
  // Set when the advocate chose "not set" for this paragraph: an explicit choice, kept apart from a paragraph never
  // touched (basis null with no mark), so the paragraph never inherits the draft-wide basis and blocks a sworn paper.
  basisNotSet?: true;
  // Set only on words the advocate wrote or changed by hand in this app (paragraphEdit.ts). Absent on a paragraph
  // the model drafted and on every paragraph of a draft saved before this field, so an older draft opens unchanged
  // and saves back exactly as it was.
  editedBy?: 'advocate'; editedAt?: IsoDateTime }

export interface SectionRevision { rev: number; createdAt: IsoDateTime; paragraphs: Paragraph[]; instruction: string | null;
  model: string | null; promptVersion: string | null }
export interface SectionDraft { sectionId: SectionId; status: 'drafted' | 'stale' | 'approved'; currentRev: number;
  revisions: SectionRevision[]; staleBecause: string | null }   // at most 20 revisions kept
// 'grounding' is a question the check raised about a paragraph: either a paragraph it left out, or a paragraph it kept
// while a figure in it may or may not be money, which the advocate is asked to check. The words of the question say
// which. There is no separate origin for the kept one, so a draft holding such a question opens in every version of
// the app that reads a 'grounding' question, including 1.5.1.
export type QuestionOrigin = 'model' | 'grounding' | 'extraction' | 'citation' | 'contradiction';
// Why a paragraph or a citation was left out of a draft, carried as a code from the place that left it out so a
// reader never has to match the English words of the question. An older question without a code falls back to its words.
export type LeftOutReason = 'no_fact' | 'unknown_fact' | 'unsupported_date' | 'unsupported_amount' | 'unknown_token'
  | 'citation_not_listed' | 'citation_marker';
export interface Question { id: string; origin: QuestionOrigin; sectionId: SectionId | null; text: string; factKey: string | null;
  status: 'open' | 'answered' | 'dismissed'; answer: string | null; createdAt: IsoDateTime; answeredAt: IsoDateTime | null;
  leftOutReason?: LeftOutReason }
export type ContradictionKind = 'date_not_in_chronology' | 'party_role_mismatch' | 'annexure_unknown' | 'para_ref_unknown';
export interface Contradiction { id: string; kind: ContradictionKind; sectionIds: SectionId[]; paragraphIds: string[]; message: string }
export interface CauseTitle { petitioners: Party[]; respondents: Party[]; proforma: Party[] }   // layout belongs to stage 4
// The values a court file needs that the draft itself does not hold. Every field is optional text, typed by the
// advocate on the Entry tab; nothing here is filled in for them and nothing here ever leaves the browser. A field
// left blank is printed in the file as a run of underscores to fill in by hand.
// applicationNumber: the stay application's own number. earlierPetition: the advocate's own choice on the declaration
// about an earlier petition; absent prints no declaration and warns. Any other stored text counts as absent.
export type EarlierPetitionChoice = 'none_filed' | 'filed';
export interface CaseDetails { court?: string; bench?: string; caseNumber?: string; advocateName?: string;
  advocateEnrolment?: string; counselFor?: string; deponent?: string; place?: string; date?: string;
  applicationNumber?: string; earlierPetition?: string
  // The plain-no answer typed in the Brief when the advocate answered No to "print that no earlier petition was
  // filed?": the question stays away while that exact answer stands. Kept here, never printed and never sent to a model.
  earlierQuestionDismissed?: string }
export type MatterBodyV1 = {            // a type alias, not an interface, so it is assignable to DraftRecord.body
  templateId?: string; // absent selects the default template; paper choice stays in DraftMeta
  kind: 'matter'; version: 1; entryMode: 'interview' | 'full_form';
  impugnedOrder: ImpugnedOrder | null; bareFacts: string; reliefSought: string;
  stay: { sought: boolean; interimRelief: string };
  parties: Party[]; facts: Fact[]; chronology: ChronologyEntry[]; annexures: Annexure[]; interview: InterviewAnswer[];
  // Keep unknown extension fields on round trips; reject unsupported versions without writing.
  sections: Partial<Record<SectionId, SectionDraft>>; questions: Question[];
  earlierProceedingRefs: string[];                    // allowed by the citation blocker (E17)
  authorities: AuthorityEntry[]; confirmations: CitationConfirmation[];   // stage 3
  // The highest annexure number ever used in this matter, also by an annexure that was removed. A new annexure is
  // numbered past it. Absent: nothing was removed yet, and the list itself says which numbers are used.
  annexureNumberUsed?: number;
  caseDetails?: CaseDetails;   // optional, so a matter saved before stage 4 opens unchanged and CONTRACT_VERSION stays
  // The caseDetails fields of a new draft that came from "My details" (kept in this browser only), so the form can
  // say so once. Absent on a draft that took none, so every older matter opens and saves exactly as it was.
  myDetailsFields?: string[];
  // After version 1, all optional, so a matter saved before them opens and saves back exactly as it was. No
  // key means the version 1 petition, no date values and an English draft. docTypeId may name a document type this
  // build has no definition for: the matter still opens, and the export gate refuses the file with a plain message.
  // draftLanguage and draftNumerals are the draft's own: they are chosen when the draft is made and a later change of
  // the settings never reaches them, so an existing draft's file never changes under the advocate.
  docTypeId?: DocTypeId; dateValues?: Record<string, string>; draftLanguage?: 'en' | 'hi';
  // The typed particulars of a document type that asks for them (appeals: court fee, valuation and the like). Absent
  // when none are entered, so every matter saved before them opens and saves exactly as it was.
  fieldValues?: Record<string, string>;
  draftNumerals?: 'latin' | 'devanagari';
  // A new writ petition numbers its grounds (i), (ii), (iii): 'roman' is set when the draft is made. Absent on a
  // draft begun before that rule, whose grounds keep their letters so a reference it already holds still matches.
  groundsNumbering?: 'letters' | 'roman';
  // The basis the advocate chose for the whole draft, used by every sworn paragraph that states none of its own
  // (oneBasis.ts). Absent means no draft-wide choice: every paragraph reads its own basis, exactly as before.
  oneBasis?: Basis;
  // The five general applications name their sides Applicant and Opposite party in a draft begun with this version.
  // Absent on a draft saved before that rule, whose side words stay Petitioner and Respondent until the draft
  // carries an explicit side-words answer; adding, editing or removing a party never sets it.
  applicationSides?: 'applicant';
  // Answers to the questions the document type asks (doctype.ts DocQuestion), kept with the draft. A yes/no question
  // holds true or false; a text question holds text. Absent on a draft whose type asks nothing or that predates the
  // field, so an older draft opens and saves back exactly as it was.
  docAnswers?: Record<string, string | boolean>;
  // The ids of the "Before filing" points this advocate has ticked (filingChecklist.ts). Ticks are a note to
  // themselves: they are never printed, never block a download and never leave the browser. Absent on a matter that
  // has none, so every matter saved before this field opens and saves exactly as it was.
  filingChecks?: string[];
  // The same, for the stay application of a petition draft. The two documents are filed separately, so each keeps its
  // own ticks: a point ticked for the petition is never shown on the stay. Absent on a matter whose stay has none.
  stayFilingChecks?: string[];
  // The hearings kept with this draft, newest first as the panel draws them (caseDiary.ts). Entries are client facts:
  // they travel to the advocate's own Drive with the body and never to the service or into the Word file. They are
  // notes to themselves and never block a download. Absent on a matter that keeps no diary, so every matter saved
  // before this field opens and saves exactly as it was.
  diary?: DiaryEntry[];
  // The advocate's own checks of single citations (selfCheck.ts). Absent on a draft that has none, so a matter saved
  // before this field opens and saves exactly as it was. A damaged record is dropped on opening and never blocks the
  // draft or its download; nothing here is printed, sent to the relay or sent to a model.
  selfChecks?: SelfCheckRecord[];
  // The readings of documents made in this draft (stream S1): points with short quotes, never the document text. Only
  // the result is kept, and the entries are sanitized when the body is read (drafts.ts readingsOf). Absent when the
  // draft has no reading, so an older draft and a draft without readings serialise exactly as they did before.
  readings?: ReadingRecord[];
  // Reference papers of the case (referencePapers/contract.ts): file name, fingerprint, page status and the advocate's
  // decisions, never the text read from a file. Always read through paperEntriesOf, so the type says nothing about an
  // entry. Written only with the switch on; absent on every draft without papers, which saves exactly as before.
  referencePapers?: unknown[];
  // The details of the facts the advocate chose to leave out of the drafted facts (factDetails.ts). Each entry names
  // the detail and the fact as it stood when they chose it, so the check asks again once that fact changes by one
  // letter. A note to themselves: never printed, never sent to the relay or a model, and never a block on a download.
  // Absent on a matter that has none, so a draft saved before this field opens and saves exactly as it was.
  leftOutDetails?: { key: string; fingerprint: string }[];
  // The link of a new paper back to the case it came from (newPaperCase.ts): the root draft of the chain and the
  // draft it was started from. A top-level body key so an older build keeps it unchanged; absent on older drafts.
  caseLink?: { root: string; sourceDraftId: string };
  // Set only on the sample case kept in this browser. A new paper made from the sample carries it too, so its file
  // keeps the sample header. Absent on every other paper, so an older build ignores it.
  sample?: true;
  // The layout of the saved paper: 2 on a draft created now (useDrafts.createDraft writes it, nothing else), absent or
  // any other value on an old draft, which keeps the build it was written in (paperLayout.ts).
  paperLayout?: number;
};
// The plain word a paper's cause title prints for each of its two sides, for the parties named now, in the
// paper's own language and without the title's leader dots or plural bracket. Only the app fills it, from the same
// source as the title.
export interface PaperSides {
  petitioner: string;
  respondent: string;
}
// Unmasked here; the browser masks it with maskDeep only via the shared outgoing body builder:
export interface PromptMatter { parties: { name: string; role: PartyRole | 'sender' | 'addressee'; description: string }[];
  facts: { id: string; text: string }[]; chronology: { id: string; dateText: string; event: string; annexure: string | null }[];
  annexures: { id: string; label: string; description: string }[]; interview: { key: InterviewKey; answer: string }[];
  impugnedOrder: { dateText: string; authority: string; text: string } | null; reliefSought: string;
  stay: { sought: boolean; interimRelief: string }; answers: { question: string; answer: string }[];             // confirmed facts and entries only
  // Present only on a new draft of a paper whose title prints its own side pair; absent on every other request.
  paperSides?: PaperSides }
export interface PromptSection { sectionId: SectionId; paragraphs: { id: string; text: string; factIds: string[]; basis: Basis | null }[] }
export interface ExtractOutput { facts: { text: string; quote: string }[]; chronology: { dateText: string; event: string; quote: string }[];
  questions: { text: string }[] }
export interface SectionOutput { paragraphs: { id: string; text: string; factIds: string[] }[];   // new paragraphs use id 'new-<n>'
  questions: { text: string; factKey: string | null }[] }
export interface SupportOutput { verdict: 'supports' | 'does_not_support' | 'unclear'; reason: string }
export interface SectionSpec { id: SectionId; document: DocumentId; title: string; source: 'code' | 'model';
  requiresFacts: boolean; contextFrom: SectionId[] }
export interface GroundingResult { paragraphs: Paragraph[]; questions: Question[];
  dropped: { paragraphId: string; reason: 'no_fact' | 'unknown_fact' | 'unsupported_date' | 'unsupported_amount' | 'unknown_token' }[] }
