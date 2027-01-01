// Matter body operations: the empty body, a tolerant parse of a stored body, answering a question, the list of
// dates, the cause title, annexure labels and staleness. Pure: no I/O, no clock, no crypto. Ids and times arrive
// as parameters. Text is masked or unmasked as the caller holds it; nothing here assumes names are absent.
import { takesReason, withReason } from './staleReasons'
import { isOnlyPaperLayoutMark } from './paperLayout'
import type {
  Annexure, CaseDetails, CauseTitle, ChronologyEntry, Fact, FactSource, InterviewAnswer, InterviewKey, MatterBodyV1, Party,
  PartyRole, Question, SectionDraft, SectionId,
} from './matter'
import type { IsoDate, IsoDateTime } from './types'
import type {
  AnswerQuestionFn, CauseTitleFn, EmptyMatterFn, LabelAnnexuresFn, ListOfDatesFn, MarkStaleFn, ParseMatterBodyFn,
} from './signatures'
import { isIsoDate, isIsoDateTime } from './drafts'
import { hasDraftText } from './visibleText'
import { revisionInForce } from './sections'
import { annexureLabelMaker } from './annexures'
import { DOC_KEY_PATTERN } from './doctype'
import { isFilingCheckId } from './filingChecklist'
import { isOwnDefectTickId } from './defectSettings'
import { ALL_DEFINITIONS } from './doctypes'
import { realParties } from './hiddenWords'
import { standsInCase } from './caseMembership'
import { readDiary } from './caseDiary'
import { sanitizeSelfChecks } from './selfCheck'
import { isSampleMatter } from './sampleCase'

const PARTY_ROLES: readonly PartyRole[] = ['petitioner', 'respondent', 'proforma_respondent', 'deponent', 'other_person']
const FACT_SOURCES: readonly FactSource[] = ['bare_facts', 'impugned_order', 'interview', 'answer', 'advocate']
const INTERVIEW_KEYS: readonly InterviewKey[] = [
  'territorial_jurisdiction', 'maintainability_alternative_remedy', 'delay', 'earlier_proceedings',
  'necessary_parties', 'urgency', 'deponent_authority', 'filed_under', 'appeal_late',
]
const SECTION_IDS: readonly SectionId[] = [
  'cause_title', 'synopsis', 'list_of_dates', 'facts', 'grounds', 'prayer', 'affidavit', 'verification',
  'stay_application', 'stay_affidavit',
]
const SECTION_STATUSES = ['drafted', 'stale', 'approved'] as const

// Every section key this build knows, the ten version 1 keys first and then every key a definition after version 1
// adds. A stored draft keeps the key it was saved under, so reading a newer type back never relabels its sections; a
// key no definition names is still read as 'facts', as it always was.
const KNOWN_SECTION_IDS: ReadonlySet<string> = new Set<string>([
  ...SECTION_IDS,
  ...ALL_DEFINITIONS.flatMap((definition) => definition.sections.map((section) => section.key)),
])

// The case-detail fields the contract names, in the order the Entry form asks for them. applicationNumber is the stay
// application's own number and earlierPetition the advocate's answer on an earlier petition: both are stored as text,
// and only the two exact earlier-petition values mean a choice (filingChoices.earlierPetitionChoice).
export const CASE_DETAIL_FIELDS = ['court', 'bench', 'caseNumber', 'applicationNumber', 'advocateName',
  'advocateEnrolment', 'counselFor', 'deponent', 'place', 'date', 'earlierPetition'] as const

// The draft languages the contract names, and the three names that must never be written into a stored record as
// plain keys: a body arrives from storage, so a key such as __proto__ is data, never a written property.
const DRAFT_LANGUAGES = ['en', 'hi'] as const
const GUARDED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype'])

// Every key the contract names. Anything else on a stored body is an extension field and is kept as it is.
const KNOWN_KEYS: ReadonlySet<string> = new Set([
  'templateId', 'kind', 'version', 'entryMode', 'impugnedOrder', 'bareFacts', 'reliefSought', 'stay', 'parties',
  'facts', 'chronology', 'annexures', 'interview', 'sections', 'questions', 'earlierProceedingRefs', 'authorities',
  'confirmations', 'caseDetails', 'annexureNumberUsed', 'docTypeId', 'dateValues', 'fieldValues', 'draftLanguage', 'draftNumerals',
  'groundsNumbering', 'applicationSides', 'sample', 'oneBasis',
  'docAnswers', 'filingChecks', 'stayFilingChecks', 'diary', 'selfChecks',
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isOneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)

const byOrder = (a: Party, b: Party): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export const emptyMatter: EmptyMatterFn = () => ({
  kind: 'matter',
  version: 1,
  entryMode: 'interview',
  impugnedOrder: null,
  bareFacts: '',
  reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [],
  facts: [],
  chronology: [],
  annexures: [],
  interview: [],
  sections: {},
  questions: [],
  earlierProceedingRefs: [],
  authorities: [],
  confirmations: [],
})

// -- reading one field at a time --------------------------------------------------------------------------------
// A missing field keeps the empty matter's value; a field of the wrong type is an error, never a silent repair.

const readText = (value: unknown, field: string, errors: string[]): string => {
  if (value === undefined) return ''
  if (typeof value === 'string') return value
  errors.push(`${field} is not text`)
  return ''
}

const readTextList = (value: unknown, field: string, errors: string[]): string[] => {
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    errors.push(`${field} is not a list`)
    return []
  }
  value.forEach((item, index) => {
    if (typeof item !== 'string') errors.push(`${field}[${index}] is not text`)
  })
  return value.filter((item): item is string => typeof item === 'string')
}

const LONG_YEAR = /^\+?\d{5,6}-\d{2}-\d{2}$/

const readDate = (value: unknown, field: string, errors: string[]): IsoDate | null => {
  if (value === undefined || value === null) return null
  if (isIsoDate(value)) return value
  // A date box once let a year have five or six digits, and that date was saved. It is read as no date, so the draft
  // opens again and the advocate can type the date anew. Every other value is still refused.
  if (typeof value === 'string' && LONG_YEAR.test(value)) return null
  errors.push(`${field} is not a date`)
  return null
}

const readDateTime = (value: unknown, field: string, errors: string[]): IsoDateTime => {
  if (isIsoDateTime(value)) return value
  errors.push(`${field} is not a date and time`)
  return ''
}

// The time of the advocate's own edit. Damaged new data is dropped and never blocks opening the draft, so a value
// that is not a date and time is left out without an error, and an absent one adds no key at all.
const readEditedAt = (value: unknown): { editedAt?: IsoDateTime } => {
  if (value === undefined || value === null) return {}
  return isIsoDateTime(value) ? { editedAt: value } : {}
}

const readBoolean = (value: unknown, field: string, errors: string[], fallback: boolean): boolean => {
  if (value === undefined) return fallback
  if (typeof value === 'boolean') return value
  errors.push(`${field} is not true or false`)
  return fallback
}

const readList = (value: unknown, field: string, errors: string[]): unknown[] | null => {
  if (value === undefined) return []
  if (Array.isArray(value)) return value
  errors.push(`${field} is not a list`)
  return null
}

const readObject = (value: unknown, field: string, errors: string[]): Record<string, unknown> | null => {
  if (value === undefined) return {}
  if (isRecord(value)) return value
  errors.push(`${field} is not an object`)
  return null
}

const readEnum = <T extends string>(value: unknown, field: string, allowed: readonly T[], errors: string[],
  fallback: T): T => {
  if (isOneOf(value, allowed)) return value
  errors.push(`${field} is not one of ${allowed.join(', ')}`)
  return fallback
}

// A particular a party may carry, kept only when it is there: an absent one adds no key at all, so a draft saved
// before the particulars existed opens and saves back exactly as it was. A value of the wrong type is an error that
// names the field and never its value.
const readParticular = (value: unknown, field: string, errors: string[]): string | undefined => {
  if (value === undefined) return undefined
  if (typeof value === 'string') return value
  errors.push(`${field} is not text`)
  return undefined
}

// The flag of a hidden word (hiddenWords.ts). True is the one value that means anything, and it is written back as it
// was read, so the flag survives a save, a backup and a sync. An absent key, false and null are all "not hidden" and
// write no key at all, so a party saved without the flag saves back without it. Any other value is a bad field and is
// refused like every other one, never guessed at.
const readHidden = (value: unknown, field: string, errors: string[]): true | undefined => {
  if (value === undefined || value === null || value === false) return undefined
  if (value === true) return true
  errors.push(`${field} is not true or false`)
  return undefined
}

// The unchosen-role flag of a party added in the register (matter.ts). False is the one value that means anything:
// it is written back as it was read, so the flag survives a save, a backup and a sync, and the party still asks for a
// role after a reload. An absent key, true and null are all "role chosen" and write no key at all, so an older draft
// and a party whose role was chosen save back exactly as they were. Any other value is a bad field and is refused.
const readRoleChosen = (value: unknown, field: string, errors: string[]): false | undefined => {
  if (value === undefined || value === null || value === true) return undefined
  if (value === false) return false
  errors.push(`${field} is not true or false`)
  return undefined
}

const parseParties = (value: unknown, errors: string[], inCase = false): Party[] => {
  const list = readList(value, 'parties', errors)
  if (list === null) return []
  const parties: Party[] = []
  list.forEach((raw, index) => {
    const at = `parties[${index}]`
    if (!isRecord(raw)) {
      errors.push(`${at} is not an object`)
      return
    }
    const id = readText(raw.id, `${at}.id`, errors)
    // A party with an empty or whitespace-only name is accepted: a draft already saved with a nameless row must open
    // again, and the row is shown blank and can be removed or named. A name of the wrong type is still refused.
    const name = readText(raw.name, `${at}.name`, errors)
    if (id === '') errors.push(`${at}.id is required`)
    const role = readEnum(raw.role, `${at}.role`, PARTY_ROLES, errors, 'other_person')
    const order = typeof raw.order === 'number' && Number.isInteger(raw.order) ? raw.order : index + 1
    const particulars: Pick<Party, 'age' | 'parentage' | 'address'> = {}
    for (const field of ['age', 'parentage', 'address'] as const) {
      const text = readParticular(raw[field], `${at}.${field}`, errors)
      if (text !== undefined) particulars[field] = text
    }
    const hidden = readHidden(raw.hidden, `${at}.hidden`, errors)
    const roleChosen = readRoleChosen(raw.roleChosen, `${at}.roleChosen`, errors)
    const signingAs = raw.signingAs === undefined ? undefined
      : readEnum(raw.signingAs, `${at}.signingAs`, ['guardian', 'next_friend', 'attorney'] as const, errors, 'guardian')
    const signingFor = readParticular(raw.signingFor, `${at}.signingFor`, errors)
    parties.push({
      id, role, order, name,
      aliases: readTextList(raw.aliases, `${at}.aliases`, errors),
      description: readText(raw.description, `${at}.description`, errors),
      ...particulars,
      ...(signingAs === undefined ? {} : { signingAs }),
      ...(signingFor === undefined ? {} : { signingFor }),
      ...(hidden === true ? { hidden: true as const } : {}),
      // The case register's mark on a hidden word (hiddenWords.ts), kept only while the paper belongs to a case.
      ...(inCase && hidden === true && raw.guard === true ? { guard: true as const } : {}),
      ...(roleChosen === false ? { roleChosen: false as const } : {}),
    })
  })
  return parties
}

const parseFacts = (value: unknown, errors: string[]): Fact[] => {
  const list = readList(value, 'facts', errors)
  if (list === null) return []
  const facts: Fact[] = []
  list.forEach((raw, index) => {
    const at = `facts[${index}]`
    if (!isRecord(raw)) {
      errors.push(`${at} is not an object`)
      return
    }
    const id = readText(raw.id, `${at}.id`, errors)
    if (id === '') errors.push(`${at}.id is required`)
    facts.push({
      id,
      text: readText(raw.text, `${at}.text`, errors),
      source: readEnum(raw.source, `${at}.source`, FACT_SOURCES, errors, 'advocate'),
      status: readEnum(raw.status, `${at}.status`, ['proposed', 'confirmed'] as const, errors, 'proposed'),
      quote: raw.quote === undefined || raw.quote === null ? null : readText(raw.quote, `${at}.quote`, errors),
      createdAt: readDateTime(raw.createdAt, `${at}.createdAt`, errors),
      ...(raw.carriedFrom === 'earlier_paper' ? { carriedFrom: 'earlier_paper' as const } : {}),
    })
  })
  return facts
}

const parseChronology = (value: unknown, errors: string[]): ChronologyEntry[] => {
  const list = readList(value, 'chronology', errors)
  if (list === null) return []
  const entries: ChronologyEntry[] = []
  list.forEach((raw, index) => {
    const at = `chronology[${index}]`
    if (!isRecord(raw)) {
      errors.push(`${at} is not an object`)
      return
    }
    const id = readText(raw.id, `${at}.id`, errors)
    if (id === '') errors.push(`${at}.id is required`)
    entries.push({
      id,
      date: readDate(raw.date, `${at}.date`, errors),
      dateText: readText(raw.dateText, `${at}.dateText`, errors),
      event: readText(raw.event, `${at}.event`, errors),
      factIds: readTextList(raw.factIds, `${at}.factIds`, errors),
      annexureId: raw.annexureId === undefined || raw.annexureId === null
        ? null
        : readText(raw.annexureId, `${at}.annexureId`, errors),
      quote: raw.quote === undefined || raw.quote === null ? null : readText(raw.quote, `${at}.quote`, errors),
      status: readEnum(raw.status, `${at}.status`, ['proposed', 'confirmed'] as const, errors, 'proposed'),
      ...(raw.proposedBy === 'model' ? { proposedBy: 'model' as const } : {}),
      ...(raw.carriedFrom === 'earlier_paper' ? { carriedFrom: 'earlier_paper' as const } : {}),
    })
  })
  return entries
}

const parseAnnexures = (value: unknown, errors: string[]): Annexure[] => {
  const list = readList(value, 'annexures', errors)
  if (list === null) return []
  const annexures: Annexure[] = []
  list.forEach((raw, index) => {
    const at = `annexures[${index}]`
    if (!isRecord(raw)) {
      errors.push(`${at} is not an object`)
      return
    }
    const id = readText(raw.id, `${at}.id`, errors)
    if (id === '') errors.push(`${at}.id is required`)
    const application = typeof raw.application === 'string' ? raw.application.trim() : ''
    annexures.push({
      id,
      label: readText(raw.label, `${at}.label`, errors),
      description: readText(raw.description, `${at}.description`, errors),
      date: readDate(raw.date, `${at}.date`, errors),
      attached: readBoolean(raw.attached, `${at}.attached`, errors, false),
      scanned: readBoolean(raw.scanned, `${at}.scanned`, errors, false),
      ...(application === '' ? {} : { application }),
      ...(raw.impugned === true ? { impugned: true } : {}),
    })
  })
  return annexures
}

const parseInterview = (value: unknown, errors: string[]): InterviewAnswer[] => {
  const list = readList(value, 'interview', errors)
  if (list === null) return []
  const answers: InterviewAnswer[] = []
  list.forEach((raw, index) => {
    const at = `interview[${index}]`
    if (!isRecord(raw)) {
      errors.push(`${at} is not an object`)
      return
    }
    answers.push({
      key: readEnum(raw.key, `${at}.key`, INTERVIEW_KEYS, errors, 'urgency'),
      answer: readText(raw.answer, `${at}.answer`, errors),
      notApplicable: readBoolean(raw.notApplicable, `${at}.notApplicable`, errors, false),
      answeredAt: readDateTime(raw.answeredAt, `${at}.answeredAt`, errors),
    })
  })
  return answers
}

const LEFT_OUT_REASONS: readonly string[] = ['no_fact', 'unknown_fact', 'unsupported_date', 'unsupported_amount',
  'unknown_token', 'citation_not_listed', 'citation_marker']

const parseQuestions = (value: unknown, errors: string[]): Question[] => {
  const list = readList(value, 'questions', errors)
  if (list === null) return []
  const questions: Question[] = []
  list.forEach((raw, index) => {
    const at = `questions[${index}]`
    if (!isRecord(raw)) {
      errors.push(`${at} is not an object`)
      return
    }
    const id = readText(raw.id, `${at}.id`, errors)
    if (id === '') errors.push(`${at}.id is required`)
    const sectionId = raw.sectionId === undefined || raw.sectionId === null
      ? null
      : readEnum(raw.sectionId, `${at}.sectionId`, [...KNOWN_SECTION_IDS], errors, 'facts')
    const leftOutReasonRaw = raw.leftOutReason;
    const leftOutReason = typeof leftOutReasonRaw === 'string'
      && LEFT_OUT_REASONS.includes(leftOutReasonRaw as Question['leftOutReason'] & string)
      ? leftOutReasonRaw as Question['leftOutReason']
      : null;
    questions.push({
      id,
      origin: readEnum(raw.origin, `${at}.origin`,
        ['model', 'grounding', 'extraction', 'citation', 'contradiction'] as const, errors, 'model'),
      sectionId,
      text: readText(raw.text, `${at}.text`, errors),
      factKey: raw.factKey === undefined || raw.factKey === null
        ? null
        : readText(raw.factKey, `${at}.factKey`, errors),
      status: readEnum(raw.status, `${at}.status`, ['open', 'answered', 'dismissed'] as const, errors, 'open'),
      answer: raw.answer === undefined || raw.answer === null ? null : readText(raw.answer, `${at}.answer`, errors),
      createdAt: readDateTime(raw.createdAt, `${at}.createdAt`, errors),
      answeredAt: raw.answeredAt === undefined || raw.answeredAt === null
        ? null
        : readDateTime(raw.answeredAt, `${at}.answeredAt`, errors),
      ...(leftOutReason === null ? {} : { leftOutReason }),
    });
  })
  return questions
}

const parseSections = (value: unknown, errors: string[]): Partial<Record<SectionId, SectionDraft>> => {
  const record = readObject(value, 'sections', errors)
  const sections: Partial<Record<SectionId, SectionDraft>> = {}
  if (record === null) return sections
  for (const [key, raw] of Object.entries(record)) {
    const at = `sections.${key}`
    if (!isRecord(raw)) {
      errors.push(`${at} is not an object`)
      continue
    }
    const sectionId: SectionId = (KNOWN_SECTION_IDS.has(key) ? key : 'facts') as SectionId
    const revisions = readList(raw.revisions, `${at}.revisions`, errors)
    const revisionList = (revisions ?? []).filter(isRecord)
    const section: SectionDraft = {
      sectionId,
      status: readEnum(raw.status, `${at}.status`, SECTION_STATUSES, errors, 'drafted'),
      currentRev: typeof raw.currentRev === 'number' && Number.isInteger(raw.currentRev) ? raw.currentRev : 0,
      revisions: revisionList.map((revision, index) => ({
        rev: typeof revision.rev === 'number' && Number.isInteger(revision.rev) ? revision.rev : index,
        createdAt: readDateTime(revision.createdAt, `${at}.revisions[${index}].createdAt`, errors),
        paragraphs: readList(revision.paragraphs, `${at}.revisions[${index}].paragraphs`, errors) === null
          ? []
          : (revision.paragraphs as unknown[]).filter(isRecord).map((paragraph, pIndex) => ({
            id: readText(paragraph.id, `${at}.revisions[${index}].paragraphs[${pIndex}].id`, errors),
            text: readText(paragraph.text, `${at}.revisions[${index}].paragraphs[${pIndex}].text`, errors),
            factIds: readTextList(paragraph.factIds,
              `${at}.revisions[${index}].paragraphs[${pIndex}].factIds`, errors),
            // An empty text was stored when Not set was chosen: it reads back as no basis, so a draft already
            // stored that way opens again. Any other unknown value is refused as it always was.
            basis: paragraph.basis === undefined || paragraph.basis === null || paragraph.basis === ''
              ? null
              : readEnum(paragraph.basis, `${at}.revisions[${index}].paragraphs[${pIndex}].basis`,
                ['personal_knowledge', 'records', 'legal_advice'] as const, errors, 'records'),
            // An explicit "not set" stays apart from a paragraph never touched, so it survives save and reload and
            // still blocks beside a draft-wide basis. An empty stored text reads as the same explicit choice.
            ...(paragraph.basis === '' || paragraph.basisNotSet === true ? { basisNotSet: true as const } : {}),
            // The mark of the advocate's own words (paragraphEdit.ts). A mark this build does not know is dropped
            // here and never refuses the draft, and a paragraph without one adds no key, so its body is as it was.
            ...(paragraph.editedBy === 'advocate' ? { editedBy: 'advocate' as const } : {}),
            ...(readEditedAt(paragraph.editedAt)),
          })),
        instruction: revision.instruction === undefined || revision.instruction === null
          ? null
          : readText(revision.instruction, `${at}.revisions[${index}].instruction`, errors),
        model: revision.model === undefined || revision.model === null
          ? null
          : readText(revision.model, `${at}.revisions[${index}].model`, errors),
        promptVersion: revision.promptVersion === undefined || revision.promptVersion === null
          ? null
          : readText(revision.promptVersion, `${at}.revisions[${index}].promptVersion`, errors),
      })),
      staleBecause: raw.staleBecause === undefined || raw.staleBecause === null
        ? null
        : readText(raw.staleBecause, `${at}.staleBecause`, errors),
    }
    // A stored section keeps the key it was saved under, so an extension key survives the round trip.
    ;(sections as Record<string, SectionDraft>)[key] = section
  }
  return sections
}

const parseCaseDetails = (value: unknown, errors: string[]): CaseDetails => {
  const details: CaseDetails = {}
  if (!isRecord(value)) {
    errors.push('caseDetails is not an object')
    return details
  }
  // Each field is optional text. A wrong type is refused like every other field; an empty string is allowed and
  // prints as a line to fill in by hand.
  for (const field of CASE_DETAIL_FIELDS) {
    const raw = value[field]
    if (raw === undefined) continue
    if (typeof raw !== 'string') {
      errors.push(`caseDetails.${field} is not text`)
      continue
    }
    details[field] = raw
  }
  // A key caseDetails does not name is an extension field and is kept exactly as it was stored.
  for (const [key, extra] of Object.entries(value)) {
    if (!(CASE_DETAIL_FIELDS as readonly string[]).includes(key)) (details as Record<string, unknown>)[key] = extra
  }
  return details
}

// The three fields a build after version 1 added. A value of the wrong type is dropped here and never refuses the
// matter: a body that opens is worth more than a field this build cannot read, and the field is written back by the
// build that understands it. An absent field writes nothing, so an older body saves exactly as it was.
const isDocTypeId = (value: unknown): value is string =>
  typeof value === 'string' && DOC_KEY_PATTERN.test(value)

// Every date value is text and every key is a plain key. One malformed value drops the whole field, because a record
// that holds a number where a date belongs is not the record the document type asked for.
const parseDateValues = (value: unknown): Record<string, string> | null => {
  if (!isRecord(value)) return null
  const out: Record<string, string> = {}
  for (const [key, held] of Object.entries(value)) {
    if (typeof held !== 'string' || GUARDED_KEYS.has(key)) return null
    out[key] = held
  }
  return out
}

// The typed particulars of an appeal (fieldValues) are read entry by entry: a malformed entry is skipped on its own,
// so one bad value never drops the others. A record whose every entry is malformed writes nothing, as before. A value
// is kept exactly as typed, spaces included; trimming happens where the value is checked or printed, never here.
const parseFieldValues = (value: unknown): Record<string, string> | null => {
  if (!isRecord(value)) return null
  const out: Record<string, string> = {}
  const entries = Object.entries(value)
  for (const [key, held] of entries) {
    if (typeof held !== 'string' || GUARDED_KEYS.has(key)) continue
    out[key] = held
  }
  return entries.length > 0 && Object.keys(out).length === 0 ? null : out
}

// Answers to a document type's questions (DocQuestion, doctype.ts). A value is text or true or false; a malformed
// key or value is dropped on its own and never refuses the matter, so a draft saved in a later build still opens.
// An absent field writes nothing, so a draft saved before it saves back exactly as it was.
const parseDocAnswers = (value: unknown): Record<string, string | boolean> | null => {
  if (!isRecord(value)) return null
  const out: Record<string, string | boolean> = {}
  for (const [key, held] of Object.entries(value)) {
    if (GUARDED_KEYS.has(key)) continue
    if (typeof held !== 'string' && typeof held !== 'boolean') continue
    out[key] = held
  }
  return Object.keys(out).length > 0 ? out : null
}

// The ticks of the "Before filing" checklist. A tick is kept when some document type's checklist names it, even when
// this matter's own type does not show it, so a tick stored under an earlier list or another type stays in the matter.
// An id no list names is dropped here; a duplicate, a value that is not text and everything past the cap are dropped
// too. The field is never refused: a body that opens is worth more than a tick of a list that only reminds the
// advocate, and a matter saved without ticks saves back without them.
const MAX_FILING_CHECKS = 200 as const
const parseFilingChecks = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) return null
  const kept: string[] = []
  // The cap counts the entries the stored list holds, so an entry past it is dropped whatever it names.
  // An own defect check tick (the advocate's own reminders, kept in settings) is also a valid tick id, so those
  // ticks survive a save; an id the device no longer knows is harmless and simply shows no tick on any screen.
  for (const raw of value.slice(0, MAX_FILING_CHECKS)) {
    if (typeof raw !== 'string' || (!isFilingCheckId(raw) && !isOwnDefectTickId(raw)) || kept.includes(raw)) continue
    kept.push(raw)
  }
  return kept
}

export const parseMatterBody: ParseMatterBodyFn = (body) => {
  if (!isRecord(body)) return { ok: false, errors: ['body is not an object'] }
  // {} is a valid empty matter: a draft is stored with an empty body before entry starts.
  if (Object.keys(body).length === 0) return { ok: true, matter: emptyMatter() }
  // A new draft saved before any entry holds only the paper-layout mark: an empty matter, the same as {}, with the
  // mark kept so the draft stays a new one when it is saved back.
  if (isOnlyPaperLayoutMark(body)) {
    const matter = emptyMatter()
    if (typeof body.paperLayout === 'number' && Number.isFinite(body.paperLayout)) matter.paperLayout = body.paperLayout
    return { ok: true, matter }
  }

  const errors: string[] = []
  if (body.kind !== 'matter') errors.push('kind is not a matter')
  if (body.version !== 1) {
    errors.push(typeof body.version === 'number' && Number.isInteger(body.version)
      ? `unsupported version: ${body.version}`
      : 'version is not 1')
  }
  const entryMode = readEnum(body.entryMode, 'entryMode', ['interview', 'full_form'] as const, errors, 'interview')
  const stayRecord = readObject(body.stay, 'stay', errors) ?? {}
  const order = body.impugnedOrder === undefined || body.impugnedOrder === null
    ? null
    : readObject(body.impugnedOrder, 'impugnedOrder', errors)

  const matter: MatterBodyV1 = {
    ...emptyMatter(),
    entryMode,
    impugnedOrder: order === null ? null : {
      text: readText(order.text, 'impugnedOrder.text', errors),
      date: readDate(order.date, 'impugnedOrder.date', errors),
      authority: readText(order.authority, 'impugnedOrder.authority', errors),
      reference: readText(order.reference, 'impugnedOrder.reference', errors),
    },
    bareFacts: readText(body.bareFacts, 'bareFacts', errors),
    reliefSought: readText(body.reliefSought, 'reliefSought', errors),
    stay: {
      sought: readBoolean(stayRecord.sought, 'stay.sought', errors, false),
      interimRelief: readText(stayRecord.interimRelief, 'stay.interimRelief', errors),
    },
    parties: parseParties(body.parties, errors, standsInCase(body)),
    facts: parseFacts(body.facts, errors),
    chronology: parseChronology(body.chronology, errors),
    annexures: parseAnnexures(body.annexures, errors),
    interview: parseInterview(body.interview, errors),
    sections: parseSections(body.sections, errors),
    questions: parseQuestions(body.questions, errors),
    earlierProceedingRefs: readTextList(body.earlierProceedingRefs, 'earlierProceedingRefs', errors),
    authorities: Array.isArray(body.authorities) ? body.authorities as MatterBodyV1['authorities'] : [],
    confirmations: Array.isArray(body.confirmations) ? body.confirmations as MatterBodyV1['confirmations'] : [],
  }

  if (body.templateId !== undefined) {
    // A stored templateId written as anything but a non-empty string is damaged data: it is dropped so the draft
    // still opens on the default court template and is never refused for a field that only picks a layout.
    if (typeof body.templateId === 'string' && body.templateId !== '') matter.templateId = body.templateId
  }
  if (body.authorities !== undefined && !Array.isArray(body.authorities)) errors.push('authorities is not a list')
  if (body.confirmations !== undefined && !Array.isArray(body.confirmations)) errors.push('confirmations is not a list')
  // Absent case details add no key, so a matter saved before stage 4 saves back exactly as it was.
  if (body.caseDetails !== undefined) matter.caseDetails = parseCaseDetails(body.caseDetails, errors)
  // The same rule for the three fields of a later version: kept when they are well formed, dropped when they are not,
  // and never written when the body does not hold them.
  if (isDocTypeId(body.docTypeId)) matter.docTypeId = body.docTypeId
  // The interim relief application stored its prayer under `prayer` before the key was renamed to `interim_prayer`
  // so it could carry its own numbering rule. An old draft or backup is moved onto the new key when it is opened,
  // with its paragraphs kept as they are. When both keys are stored the new one wins and the old text stays in the
  // body, never dropped.
  if (matter.docTypeId === 'interim_relief_application') {
    const sections = matter.sections as Partial<Record<string, SectionDraft>>
    const legacy = sections.prayer
    if (legacy !== undefined && sections.interim_prayer === undefined) {
      sections.interim_prayer = { ...legacy, sectionId: 'interim_prayer' }
      delete sections.prayer
    }
  }
  const dateValues = parseDateValues(body.dateValues)
  if (dateValues !== null) matter.dateValues = dateValues
  const fieldValues = parseFieldValues(body.fieldValues)
  if (fieldValues !== null) matter.fieldValues = fieldValues
  const docAnswers = parseDocAnswers(body.docAnswers)
  if (docAnswers !== null) matter.docAnswers = docAnswers
  if (isOneOf(body.draftLanguage, DRAFT_LANGUAGES)) matter.draftLanguage = body.draftLanguage
  if (isOneOf(body.draftNumerals, ['latin', 'devanagari'] as const)) matter.draftNumerals = body.draftNumerals
  // Absent on an older draft, which keeps its lettered grounds; a damaged value is dropped like the others.
  if (isOneOf(body.groundsNumbering, ['letters', 'roman'] as const)) matter.groundsNumbering = body.groundsNumbering
  // Absent on an older draft, whose side words stay Petitioner and Respondent; a damaged value is dropped.
  if (isOneOf(body.applicationSides, ['applicant'] as const)) matter.applicationSides = body.applicationSides
  if (isSampleMatter(body)) matter.sample = true
  // The draft-wide basis (oneBasis.ts). Absent on every older draft, which keeps its paragraph-by-paragraph rule;
  // a damaged value is dropped and never refuses the draft.
  if (isOneOf(body.oneBasis, ['personal_knowledge', 'records', 'legal_advice'] as const)) matter.oneBasis = body.oneBasis
  // The ticks are read by the ids every shipped checklist names, whatever paper type they belong to: a tick either
  // paper type does not show stays in the matter, never shown or counted. The stay application of a petition draft
  // keeps its own ticks in its own field, so a tick of one file never shows on the other.
  const filingChecks = parseFilingChecks(body.filingChecks)
  if (filingChecks !== null) matter.filingChecks = filingChecks
  const stayFilingChecks = parseFilingChecks(body.stayFilingChecks)
  if (stayFilingChecks !== null) matter.stayFilingChecks = stayFilingChecks
  // The case diary, read by the module that owns its shape. A field that is not a list, and a list whose entries all
  // fail to read, is dropped here and never refuses the matter, by the same rule as docTypeId and filingChecks above,
  // so a damaged field never blocks opening a draft or downloading it. A body that holds no diary writes none back.
  if (Array.isArray(body.diary)) {
    const diary = readDiary(body.diary)
    if (diary.length > 0) matter.diary = diary
  }

  // The advocate's own citation checks (selfCheck.ts). A damaged record is dropped and never refuses the body: the
  // text of the draft still opens, and a check this build cannot read is simply not shown. An absent field writes
  // nothing, so an older draft saves back exactly as it was.
  if (body.selfChecks !== undefined) {
    const selfChecks = sanitizeSelfChecks(body.selfChecks)
    if (selfChecks.length > 0) matter.selfChecks = selfChecks
  }

  // A damaged value is dropped, never an error: the list itself still says which numbers are used.
  const used = body.annexureNumberUsed
  if (typeof used === 'number' && Number.isSafeInteger(used) && used > 0 && used <= 10_000) matter.annexureNumberUsed = used

  if (errors.length > 0) return { ok: false, errors }

  // A field the contract does not name is an extension field and stays exactly as it was stored.
  const withExtensions = matter as MatterBodyV1 & Record<string, unknown>
  for (const [key, value] of Object.entries(body)) {
    if (!KNOWN_KEYS.has(key)) withExtensions[key] = value
  }
  return { ok: true, matter: withExtensions }
}

// -- answering a question ---------------------------------------------------------------------------------------

// The paragraphs of the revision being shown. The rule for two revisions with the same number lives in
// sections.ts, and the last revision is the fallback when currentRev names nothing stored.
const currentParagraphs = (section: SectionDraft): SectionDraft['revisions'][number]['paragraphs'] =>
  revisionInForce(section)?.paragraphs ?? section.revisions[section.revisions.length - 1]?.paragraphs ?? []

// A section goes stale when a draft of it leans on a fact that changed. A section with no draft stays as it is.
const staleAffected = (m: MatterBodyV1, changedFactIds: readonly string[], reason: string,
  extraSections: readonly SectionId[]): MatterBodyV1 => {
  const changed = new Set(changedFactIds)
  const extra = new Set<string>(extraSections)
  const sections: Record<string, SectionDraft> = {}
  let touched = false
  for (const [key, section] of Object.entries(m.sections)) {
    if (section === undefined) continue
    // A section with no draft has nothing to invalidate; it is carried over as it is.
    const usesChangedFact = section.revisions.length > 0 && currentParagraphs(section)
      .some((paragraph) => paragraph.factIds.some((factId) => changed.has(factId)))
    const needsReason = section.revisions.length > 0 && (usesChangedFact || extra.has(key))
    if (!needsReason || !takesReason(section)) {
      sections[key] = section
      continue
    }
    sections[key] = withReason(section, reason)
    touched = true
  }
  return touched ? { ...m, sections } : { ...m, sections: { ...m.sections } }
}

export const markStale: MarkStaleFn = (m, changedFactIds, reason) => staleAffected(m, changedFactIds, reason, [])

export const answerQuestion: AnswerQuestionFn = (m, questionId, answer, now, newId) => {
  const question = m.questions.find((candidate) => candidate.id === questionId)
  if (question === undefined) throw new Error(`unknown question: ${questionId}`)

  const fact: Fact = { id: newId(), text: answer, source: 'answer', status: 'confirmed', quote: null, createdAt: now }
  const answerText = answer.trim()
  const withAnswer: MatterBodyV1 = {
    ...m,
    facts: [...m.facts, fact],
    questions: m.questions.map((candidate) => candidate.id === questionId
      ? { ...candidate, status: 'answered', answer: answerText, answeredAt: now }
      : candidate),
  }
  // The answer is a new confirmed fact, so the section that asked and every section that leans on the fact go stale.
  const asked = question.sectionId === null ? [] : [question.sectionId]
  return staleAffected(withAnswer, [fact.id], `answered question ${questionId}`, asked)
}

// -- list of dates ----------------------------------------------------------------------------------------------

export const listOfDates: ListOfDatesFn = (m) => {
  const labels = new Map(m.annexures.map((annexure) => [annexure.id, annexure.label]))
  return m.chronology
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.status === 'confirmed')
    // Dated entries rise in date order and undated ones follow in the order they were entered.
    .sort((a, b) => {
      if (a.entry.date !== null && b.entry.date !== null) {
        return a.entry.date < b.entry.date ? -1 : a.entry.date > b.entry.date ? 1 : a.index - b.index
      }
      if (a.entry.date !== null) return -1
      if (b.entry.date !== null) return 1
      return a.index - b.index
    })
    .map(({ entry }) => ({
      dateText: entry.dateText !== '' ? entry.dateText : entry.date ?? '',
      event: entry.event,
      annexureLabel: entry.annexureId === null ? null : labels.get(entry.annexureId) ?? null,
    }))
}

// -- cause title ------------------------------------------------------------------------------------------------

export const causeTitle: CauseTitleFn = (m): CauseTitle => {
  // A hidden word is no party: it is never printed in the cause title. See hiddenWords.ts. A party with no name
  // prints nothing either, so an empty row is left out of every side of the cause title.
  const pick = (role: PartyRole): Party[] => realParties(m.parties)
    .filter((party) => party.role === role && hasDraftText(m, party.name)).sort(byOrder)
  return {
    petitioners: pick('petitioner'),
    respondents: pick('respondent'),
    proforma: pick('proforma_respondent'),
  }
}

// -- annexure labels --------------------------------------------------------------------------------------------

// Numbers a list in its order, from the template. The rule for a list that already has numbers is in annexures.ts.
export const labelAnnexures: LabelAnnexuresFn = (annexures, template, format) => {
  const labelOf = annexureLabelMaker(template.annexure.pattern, format, template.annexure.style)
  return annexures.map((annexure, index) => ({ ...annexure, label: labelOf(index + 1) }))
}
