// Contract for the phases after version 1: a document type as data. Planner-owned: no piece edits this file.
// A DocTypeDefinition says everything a kind of filing needs: its forum, its sides and their role names, its sections
// in order (who writes each, which are sworn and required), the filing layout with its standard parts, the questions
// it asks, the date fields it shows and its default numbering. Code reads definitions; no definition lives in code
// outside packages/core/src/doctypes/.
//
// Version 1 becomes two definitions with ids 'petition' and 'stay' (the DocumentId values stored matters, the export
// gate and the release check already use), and their output must stay byte for byte what version 1 prints.
// Every other definition is a neutral placeholder: confirmed is false, titles and labels are plain descriptions, and no
// court-specific format value, legal wording, statutory period or prompt text is in it.
import type { InterviewKey, PartyRole } from './matter'
import type { StandardPartId } from './export'
import type { NumberStyle } from './numbering'

/** lower_snake_case, 1 to 40 characters, a letter first: /^[a-z][a-z0-9_]{0,39}$/. 'petition' and 'stay' are v1. */
export type DocTypeId = string
/** A section's key inside a matter. Same pattern as DocTypeId. The v1 keys are exactly the v1 SectionId values. */
export type SectionKey = string
export const DOC_KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/

export type ForumKind = 'high_court' | 'district_court' | 'tribunal' | 'appellate_court' | 'no_forum'
export type DocFamily = 'petition' | 'application' | 'notice' | 'pleading' | 'affidavit' | 'appeal'

/** One side of the matter as this document names it. role is the register role it maps to; label is the screen name. */
export interface DocPartySide { role: PartyRole; label: string }

export interface DocSectionDef {
  key: SectionKey
  title: string                       // screen title; the printed heading still comes from the court template
  source: 'code' | 'model'            // 'code' sections are built by the app and never sent to a model
  sworn: boolean                      // sworn sections need a basis for every paragraph (v1 rule in sections.ts)
  required: boolean                   // the export gate names it when empty
  requiresFacts: boolean
  /** True: this section cites judgments, so the next-step line asks for them before it is drafted. */
  citesJudgments?: boolean
  contextFrom: readonly SectionKey[]  // keys of this definition, or of its parent definition
  /** A model section that prints only when its revision in force holds a paragraph with text. */
  printOnlyWithText?: boolean
  /** A required section the export gate blocks on while it holds no text (empty, spaces or blank paragraphs only). */
  blocksWhenEmpty?: boolean
}

/** One place in the filing order. Same meaning as the private Slot of buildDocument.ts, with `required` read from the
 * section definition instead of being repeated here. */
export type DocSlot =
  | { kind: 'part'; part: StandardPartId; sectionId: SectionKey | null; component?: 'index' | 'memoOfParties';
    closes?: SectionKey }
  | { kind: 'model'; section: SectionKey }
  | { kind: 'list_of_dates' }
  | { kind: 'earlier_proceedings' }
  | { kind: 'alternative_remedy' }
  /** The table of the definition's typed answers (answersTable), printed word for word and never sent to a model as a section. */
  | { kind: 'answers_table' }

/** A row of the answers table: a heading across it, one question's answer beside its printed label, or one of the
 * definition's date fields printed as the paper's other dates. */
export type DocAnswersRow =
  | { kind: 'heading'; label: string; labelHi: string; newLayoutOnly?: boolean }
  | { kind: 'answer'; question: string; label: string; labelHi: string; newLayoutOnly?: boolean }
  | { kind: 'date'; field: string; label: string; labelHi: string; newLayoutOnly?: boolean;
    /** A date row has no question; the optional never keeps an existing heading-or-answer reader compiling. */
    question?: never }
/** The table of particulars a paper prints from the advocate's own answers. An answer left empty prints a blank to fill in; in a new draft (paperLayout 2) an unanswered optional row marked newLayoutOnly prints no row and no blank. */
export interface DocAnswersTable { rows: readonly DocAnswersRow[] }

/** The kind of answer a question takes: free text (the default when kind is omitted) or yes or no. */
export type DocQuestionKind = 'text' | 'yes_no' | 'court'
/** interviewKey: the v1 interview question this reuses, or null for a question of this type only. */
export interface DocQuestion {
  key: string
  label: string
  interviewKey: InterviewKey | null
  kind?: DocQuestionKind
  /** Text pre-filled in the question box when no answer is saved, and printed when the question is unanswered. A
   * default answer that came with the new paper is marked as new drafts only: an old draft had none for it. */
  defaultAnswer?: string
  /** True: the default answer belongs to a new draft alone; an old draft keeps the live rule with no default. */
  defaultAnswerInNewDraftsOnly?: true
  /** Text offered in the question box when no answer is saved; never printed or sent until saved. A new draft of the
   * type stores it in docAnswers when the draft is created. */
  screenDefault?: string
  /** Key of another question whose answer fills this box when this question has no answer of its own. */
  defaultFromAnswer?: string
  /** A reminder shown beside the question for the advocate. Never printed in the document. */
  guidance?: string
  /** A text question that must be answered before export: an empty answer blocks the download. */
  required?: boolean
  /** True: only a new draft must answer it; an older draft may leave it empty, as when it was written. */
  requiredInNewDraftsOnly?: true
  /** True: its answer prints in a new draft only, so an older draft is not asked it. */
  askedInNewDraftsOnly?: true
  /** True: not shown on the Questions step; a stored answer is kept and still sent for an old draft. */
  hidden?: true
  /** True: a hidden question still shown when an old draft holds an answer for it. */
  showStored?: true
  /** Asked only when the named yes/no question has the given answer. Absent: always asked. */
  showWhen?: { question: string; answer: boolean }
  /** An answer naming a provision or a postal address, never a person: no screen scans it for party names or masks
   *  it as one, and the send preview offers no word of it for the register. */
  notAName?: boolean
}

/** The two answers that print as the cause title's court line and suit number line in place of the template's. */
export interface DocCauseTitleQuestions { court: string; suitNumber: string }

/** A title the definition takes instead of its usual one once a yes/no question is answered with `answer`. */
export interface DocTitleVariant { question: string; answer: boolean; title: string }

/** A date the advocate types. The app shows the field and never computes a period or a last day from it. */
export interface DateFieldDef { key: string; label: string; required: boolean; group?: 'more_details' }

/** Default numbering for a section the court template has no rule for. The template always wins. */
export interface DocNumberingRule {
  group: string
  style: NumberStyle
  /** Marks printed around the number when the court template has no rule for the section; none when omitted. */
  prefix?: string
  suffix?: string
}

export interface DocTypeDefinition {
  kind: 'arzi-doctype'
  version: 1
  id: DocTypeId
  title: string
  titleVariants?: readonly DocTitleVariant[]
  family: DocFamily
  forum: ForumKind
  confirmed: boolean                  // false: a neutral placeholder no advocate has checked; the screen says so
  parent: DocTypeId | null            // a document filed with another one (v1: 'stay' has parent 'petition')
  parties: readonly DocPartySide[]    // in display order; at most one side per role
  sections: readonly DocSectionDef[]  // in document order
  layout: readonly DocSlot[]          // filing order, standard parts included
  questions: readonly DocQuestion[]
  dateFields: readonly DateFieldDef[]
  limitationCheck: boolean            // true: show LIMITATION_NOTICE_KEY beside the date fields
  numbering: Readonly<Record<SectionKey, DocNumberingRule>>
  /** True: the definition title prints as a heading in the body, after the cause title. */
  titleHeading?: boolean
  /** Question keys whose answers print as the typed court line and suit number line in place of the template's. */
  causeTitleQuestions?: DocCauseTitleQuestions
  /** The rows of the one 'answers_table' slot. Present exactly when the layout holds that slot. */
  answersTable?: DocAnswersTable
  /**
   * True: a paper on trial. A draft of this type opens, prints and is checked like any other, but the type is offered
   * for a new draft only where the switch for trial papers is on, and never as the application of another draft's annexure.
   */
  trial?: true
}

/** The section catalogue row version 1 uses (SectionSpec), with a string document id. */
export interface DocSectionSpec { id: SectionKey; document: DocTypeId; title: string; source: 'code' | 'model';
  requiresFacts: boolean; contextFrom: SectionKey[] }

/** The slot shape buildDocument.ts uses today, `required` included, so the wiring piece can swap its constants. */
export type ResolvedSlot =
  | { kind: 'part'; part: StandardPartId; sectionId: SectionKey | null; component?: 'index' | 'memoOfParties';
    closes?: SectionKey }
  | { kind: 'model'; section: SectionKey; required: boolean }
  | { kind: 'list_of_dates' }
  | { kind: 'earlier_proceedings' }
  | { kind: 'alternative_remedy' }
  | { kind: 'answers_table' }

export type DefinitionCheck = { ok: true; definition: DocTypeDefinition } | { ok: false; errors: string[] }
export interface DocTypeRegistry { definitions: readonly DocTypeDefinition[]; rejected: { index: number; errors: string[] }[] }

// doctypeRegistry.ts
// Error strings: `invalid doctype: <path> (<why>)`, the same form as courtTemplate.ts. Never throws on bad data.
export type ValidateDefinitionFn = (raw: unknown) => DefinitionCheck
// Validates each; a later definition with an id already taken is rejected with `invalid doctype: id (repeated id)`.
// A definition whose parent is not in the list is rejected with `invalid doctype: parent (unknown parent)`.
export type BuildRegistryFn = (raws: readonly unknown[]) => DocTypeRegistry
export type DefinitionByIdFn = (registry: DocTypeRegistry, id: DocTypeId) => DocTypeDefinition | null
export type CatalogueOfFn = (definitions: readonly DocTypeDefinition[]) => DocSectionSpec[]
export type ResolveSlotsFn = (definition: DocTypeDefinition) => ResolvedSlot[]
export type RequiredSectionsOfFn = (definition: DocTypeDefinition) => SectionKey[]
export type SwornSectionsOfFn = (definitions: readonly DocTypeDefinition[]) => SectionKey[]
export type StandardPartsOfFn = (definition: DocTypeDefinition) => StandardPartId[]

/** The message key the date fields show when limitationCheck is true. Its text lives in the i18n catalogue. */
export const LIMITATION_NOTICE_KEY = 'doctype.limitation_notice' as const
/** The badge key every definition with confirmed false shows. */
export const UNCONFIRMED_BADGE_KEY = 'doctype.unconfirmed' as const
