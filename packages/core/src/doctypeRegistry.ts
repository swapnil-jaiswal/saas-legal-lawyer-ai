// Validation and lookup of document type definitions (piece N-1-doctype-registry). Pure: no I/O, no clock.
// Every check collects faults and returns them; nothing here throws on bad data. The error form is
// `invalid doctype: <path> (<why>)`, the same form courtTemplate.ts uses.
import type { InterviewKey, PartyRole } from './matter'
import type { StandardPartId } from './export'
import type {
  BuildRegistryFn, CatalogueOfFn, DefinitionByIdFn, DocFamily, DocQuestionKind, DocSectionDef, DocSectionSpec, DocSlot,
  DocTypeDefinition, DocTypeId, DocTypeRegistry, ForumKind, RequiredSectionsOfFn, ResolvedSlot,
  ResolveSlotsFn, SectionKey, StandardPartsOfFn, SwornSectionsOfFn, ValidateDefinitionFn,
} from './doctype'
import { DOC_KEY_PATTERN } from './doctype'
import type { NumberStyle } from './numbering'

type Obj = Record<string, unknown>
type Source = 'code' | 'model'

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isBool = (v: unknown): v is boolean => typeof v === 'boolean'

const FORUM_KINDS: readonly ForumKind[] = ['high_court', 'district_court', 'tribunal', 'appellate_court', 'no_forum']
const DOC_FAMILIES: readonly DocFamily[] = ['petition', 'application', 'notice', 'pleading', 'affidavit', 'appeal']
const PARTY_ROLES: readonly PartyRole[] = ['petitioner', 'respondent', 'proforma_respondent', 'deponent', 'other_person']
const SOURCES: readonly Source[] = ['code', 'model']
// The kinds of answer a question takes; an omitted kind means 'text'.
const QUESTION_KINDS: readonly DocQuestionKind[] = ['text', 'yes_no', 'court']
const INTERVIEW_KEYS: readonly InterviewKey[] = ['territorial_jurisdiction', 'maintainability_alternative_remedy', 'delay',
  'earlier_proceedings', 'necessary_parties', 'urgency', 'deponent_authority', 'filed_under', 'appeal_late']
// Ranges from export.ts, written out here because only types cross the contract boundary.
const STANDARD_PART_IDS: readonly StandardPartId[] = ['index', 'cause_title', 'memo_of_parties', 'earlier_proceedings',
  'alternative_remedy', 'advocate_block', 'verification_block', 'stay_title']
const SLOT_KINDS = ['part', 'model', 'list_of_dates', 'earlier_proceedings', 'alternative_remedy', 'answers_table'] as const
const COMPONENTS = ['index', 'memoOfParties'] as const
const ANSWER_ROW_KINDS: readonly ('heading' | 'answer' | 'date')[] = ['heading', 'answer', 'date']
// The styles formatNumber in numbering.ts formats; only types cross the contract boundary, so they are written out here.
const NUMBER_STYLES: readonly NumberStyle[] = ['arabic', 'upper_alpha', 'lower_alpha', 'lower_roman']
// A definition is data, so a key may arrive from JSON with one of these names. They are never sections.
const GUARDED_KEYS = new Set(['__proto__', 'constructor'])

const at = (base: string, key: string | number): string => `${base}.${String(key)}`
const fault = (path: string, why: string): string => `invalid doctype: ${path} (${why})`

function strField(out: string[], path: string, v: unknown): void {
  if (!isStr(v)) out.push(fault(path, 'not a string'))
}

function textField(out: string[], path: string, v: unknown): void {
  if (!isStr(v)) out.push(fault(path, 'not a string'))
  else if (v.trim() === '') out.push(fault(path, 'empty'))
}

function boolField(out: string[], path: string, v: unknown): void {
  if (!isBool(v)) out.push(fault(path, 'not a boolean'))
}

function oneOf<T extends string>(out: string[], path: string, v: unknown, allowed: readonly T[]): void {
  if (!isStr(v) || !allowed.includes(v as T)) out.push(fault(path, 'unexpected value'))
}

function keyField(out: string[], path: string, v: unknown): boolean {
  if (!isStr(v) || !DOC_KEY_PATTERN.test(v)) { out.push(fault(path, 'not a key')); return false }
  return true
}

/** The sections a parent definition offers a child: what it has and who writes each one. */
interface ParentSections { has: (key: string) => boolean; sourceOf: (key: string) => Source | undefined }

function parentSectionsOf(parent: DocTypeDefinition): ParentSections {
  const sources = new Map<SectionKey, Source>(parent.sections.map((s) => [s.key, s.source]))
  return { has: (key) => sources.has(key), sourceOf: (key) => sources.get(key) }
}

function check(raw: unknown, parent: ParentSections | null): string[] {
  const out: string[] = []
  if (!isObj(raw)) return [fault('root', 'not an object')]

  if (raw.kind !== 'arzi-doctype') out.push(fault('kind', 'unexpected value'))
  if (raw.version !== 1) out.push(fault('version', 'unexpected value'))
  keyField(out, 'id', raw.id)
  strField(out, 'title', raw.title)
  oneOf(out, 'family', raw.family, DOC_FAMILIES)
  oneOf(out, 'forum', raw.forum, FORUM_KINDS)
  boolField(out, 'confirmed', raw.confirmed)
  if (raw.parent !== null) keyField(out, 'parent', raw.parent)

  const ownKeys = new Set<SectionKey>()
  const ownSources = new Map<SectionKey, Source>()
  // A definition that names a parent can borrow that parent's section keys; until the registry hands them over,
  // those references are deferred rather than called unknown.
  const deferred = raw.parent !== null && raw.parent !== undefined && parent === null
  const hasSection = (key: string): boolean =>
    ownKeys.has(key) || (parent !== null && parent.has(key)) || deferred
  const sourceOf = (key: string): Source | undefined =>
    ownSources.get(key) ?? (parent === null ? undefined : parent.sourceOf(key))
  const sections = raw.sections
  if (!Array.isArray(sections)) out.push(fault('sections', 'not a list'))
  else {
    sections.forEach((section, i) => {
      const p = at('sections', i)
      if (!isObj(section)) { out.push(fault(p, 'not a section')); return }
      if (keyField(out, at(p, 'key'), section.key)) {
        const key = section.key as SectionKey
        if (ownKeys.has(key)) out.push(fault(at(p, 'key'), 'repeated key'))
        else { ownKeys.add(key); ownSources.set(key, section.source === 'model' ? 'model' : 'code') }
      }
      strField(out, at(p, 'title'), section.title)
      oneOf(out, at(p, 'source'), section.source, SOURCES)
      boolField(out, at(p, 'sworn'), section.sworn)
      boolField(out, at(p, 'required'), section.required)
      boolField(out, at(p, 'requiresFacts'), section.requiresFacts)
      if (!Array.isArray(section.contextFrom)) out.push(fault(at(p, 'contextFrom'), 'not a list'))
      if (section.printOnlyWithText !== undefined) boolField(out, at(p, 'printOnlyWithText'), section.printOnlyWithText)
      if (section.blocksWhenEmpty !== undefined) boolField(out, at(p, 'blocksWhenEmpty'), section.blocksWhenEmpty)
    })
    // A second pass, so a section may draw context from one listed after it.
    sections.forEach((section, i) => {
      if (!isObj(section) || !Array.isArray(section.contextFrom)) return
      const base = at(at('sections', i), 'contextFrom')
      section.contextFrom.forEach((ref, j) => {
        if (!keyField(out, at(base, j), ref)) return
        if (!hasSection(ref as SectionKey)) out.push(fault(at(base, j), 'unknown section'))
      })
    })
  }

  const layout = raw.layout
  let answersSlots = 0
  if (!Array.isArray(layout)) out.push(fault('layout', 'not a list'))
  else {
    layout.forEach((slot, i) => {
      const p = at('layout', i)
      if (!isObj(slot)) { out.push(fault(p, 'not a slot')); return }
      oneOf(out, at(p, 'kind'), slot.kind, SLOT_KINDS)
      if (slot.kind === 'answers_table') {
        // The table is printed once, so the slot may stand once.
        answersSlots += 1
        if (answersSlots > 1) out.push(fault(p, 'repeated slot'))
      } else if (slot.kind === 'part') {
        oneOf(out, at(p, 'part'), slot.part, STANDARD_PART_IDS)
        if (slot.sectionId !== null && keyField(out, at(p, 'sectionId'), slot.sectionId)
            && !hasSection(slot.sectionId as SectionKey)) {
          out.push(fault(at(p, 'sectionId'), 'unknown section'))
        }
        if (slot.component !== undefined) oneOf(out, at(p, 'component'), slot.component, COMPONENTS)
        if (slot.closes !== undefined) {
          const named = keyField(out, at(p, 'closes'), slot.closes)
          const key = slot.closes as SectionKey
          if (named) {
            if (!hasSection(key)) out.push(fault(at(p, 'closes'), 'unknown section'))
            else if (sourceOf(key) !== undefined && sourceOf(key) !== 'model') {
              out.push(fault(at(p, 'closes'), 'not a model section'))
            }
          }
        }
      } else if (slot.kind === 'model') {
        const named = keyField(out, at(p, 'section'), slot.section)
        const key = slot.section as SectionKey
        if (!named) return
        if (!hasSection(key)) out.push(fault(at(p, 'section'), 'unknown section'))
        else if (sourceOf(key) !== undefined && sourceOf(key) !== 'model') {
          out.push(fault(at(p, 'section'), 'not a model section'))
        }
      }
    })
  }

  const parties = raw.parties
  if (!Array.isArray(parties)) out.push(fault('parties', 'not a list'))
  else {
    const roles = new Set<string>()
    parties.forEach((side, i) => {
      const p = at('parties', i)
      if (!isObj(side)) { out.push(fault(p, 'not a side')); return }
      if (!isStr(side.role) || !PARTY_ROLES.includes(side.role as PartyRole)) {
        out.push(fault(at(p, 'role'), 'unexpected value'))
      } else if (roles.has(side.role)) out.push(fault(at(p, 'role'), 'repeated role'))
      else roles.add(side.role)
      strField(out, at(p, 'label'), side.label)
    })
  }

  const questions = raw.questions
  const questionKeys = new Set<string>()
  // The kind each question takes, by key: a title variant may only be selected by a yes/no question of this definition.
  const questionKinds = new Map<string, DocQuestionKind>()
  // A question's showWhen names another question of this definition; checked once every question is read, so a later
  // question may be named.
  const showWhenRefs: { path: string; question: string }[] = []
  if (!Array.isArray(questions)) out.push(fault('questions', 'not a list'))
  else {
    questions.forEach((question, i) => {
      const p = at('questions', i)
      if (!isObj(question)) { out.push(fault(p, 'not a question')); return }
      if (keyField(out, at(p, 'key'), question.key)) {
        const key = question.key as string
        if (questionKeys.has(key)) out.push(fault(at(p, 'key'), 'repeated key'))
        else questionKeys.add(key)
      }
      strField(out, at(p, 'label'), question.label)
      if (question.interviewKey !== null) {
        oneOf<InterviewKey>(out, at(p, 'interviewKey'), question.interviewKey, INTERVIEW_KEYS)
      }
      if (question.kind !== undefined) oneOf<DocQuestionKind>(out, at(p, 'kind'), question.kind, QUESTION_KINDS)
      if (question.defaultAnswer !== undefined) {
        if (!isStr(question.defaultAnswer)) out.push(fault(at(p, 'defaultAnswer'), 'not a string'))
        else if (question.defaultAnswer.trim() === '') out.push(fault(at(p, 'defaultAnswer'), 'empty'))
      }
      if (question.defaultAnswerInNewDraftsOnly !== undefined) {
        boolField(out, at(p, 'defaultAnswerInNewDraftsOnly'), question.defaultAnswerInNewDraftsOnly)
      }
      if (question.screenDefault !== undefined) {
        if (!isStr(question.screenDefault)) out.push(fault(at(p, 'screenDefault'), 'not a string'))
        else if (question.screenDefault.trim() === '') out.push(fault(at(p, 'screenDefault'), 'empty'))
      }
      if (question.guidance !== undefined) {
        if (!isStr(question.guidance)) out.push(fault(at(p, 'guidance'), 'not a string'))
        else if (question.guidance.trim() === '') out.push(fault(at(p, 'guidance'), 'empty'))
      }
      if (question.required !== undefined) boolField(out, at(p, 'required'), question.required)
      if (question.showWhen !== undefined) {
        if (!isObj(question.showWhen)) out.push(fault(at(p, 'showWhen'), 'not an object'))
        else {
          strField(out, at(at(p, 'showWhen'), 'question'), question.showWhen.question)
          if (isStr(question.showWhen.question)) {
            showWhenRefs.push({ path: at(at(p, 'showWhen'), 'question'), question: question.showWhen.question })
          }
          boolField(out, at(at(p, 'showWhen'), 'answer'), question.showWhen.answer)
        }
      }
      if (isStr(question.key) && !questionKinds.has(question.key)) {
        questionKinds.set(question.key, question.kind === 'yes_no' ? 'yes_no' : 'text')
      }
    })
  }

  for (const ref of showWhenRefs) {
    const kind = questionKinds.get(ref.question)
    if (kind === undefined) out.push(fault(ref.path, 'unknown question'))
    else if (kind !== 'yes_no') out.push(fault(ref.path, 'not a yes/no question'))
  }

  // A title variant is taken when one of this definition's yes/no questions is answered with its boolean answer.
  if (raw.titleVariants !== undefined) {
    if (!Array.isArray(raw.titleVariants)) out.push(fault('titleVariants', 'not a list'))
    else {
      raw.titleVariants.forEach((variant, i) => {
        const p = at('titleVariants', i)
        if (!isObj(variant)) { out.push(fault(p, 'not a title variant')); return }
        if (keyField(out, at(p, 'question'), variant.question)) {
          const kind = questionKinds.get(variant.question as string)
          if (kind === undefined) out.push(fault(at(p, 'question'), 'unknown question'))
          else if (kind !== 'yes_no') out.push(fault(at(p, 'question'), 'not a yes/no question'))
        }
        boolField(out, at(p, 'answer'), variant.answer)
        if (!isStr(variant.title)) out.push(fault(at(p, 'title'), 'not a string'))
        else if (variant.title.trim() === '') out.push(fault(at(p, 'title'), 'empty'))
      })
    }
  }

  const dateFields = raw.dateFields
  const dateFieldKeys = new Set<string>()
  if (!Array.isArray(dateFields)) out.push(fault('dateFields', 'not a list'))
  else {
    dateFields.forEach((field, i) => {
      const p = at('dateFields', i)
      if (!isObj(field)) { out.push(fault(p, 'not a date field')); return }
      if (keyField(out, at(p, 'key'), field.key)) {
        const key = field.key as string
        if (dateFieldKeys.has(key)) out.push(fault(at(p, 'key'), 'repeated key'))
        else dateFieldKeys.add(key)
      }
      strField(out, at(p, 'label'), field.label)
      boolField(out, at(p, 'required'), field.required)
    })
  }

  boolField(out, 'limitationCheck', raw.limitationCheck)
  if (raw.titleHeading !== undefined) boolField(out, 'titleHeading', raw.titleHeading)
  if (raw.trial !== undefined && raw.trial !== true) out.push('invalid doctype: trial (must be true)')
  if (raw.causeTitleQuestions !== undefined) {
    if (!isObj(raw.causeTitleQuestions)) out.push(fault('causeTitleQuestions', 'not an object'))
    else {
      for (const key of ['court', 'suitNumber']) {
        const value = raw.causeTitleQuestions[key]
        const p = at('causeTitleQuestions', key)
        if (!isStr(value)) out.push(fault(p, 'not a string'))
        else if (value.trim() === '') out.push(fault(p, 'empty'))
        else if (!questionKeys.has(value)) out.push(fault(p, 'unknown question'))
      }
    }
  }

  // The slot and the table need each other: the slot prints the rows and rows with no slot would print nowhere.
  const answersTable = raw.answersTable
  if (answersTable !== undefined) {
    if (!isObj(answersTable)) out.push(fault('answersTable', 'not an object'))
    else if (!Array.isArray(answersTable.rows)) out.push(fault('answersTable.rows', 'not a list'))
    else {
      const rows = answersTable.rows
      if (rows.length < 1 || rows.length > 40) out.push(fault('answersTable.rows', 'needs 1 to 40 rows'))
      const asked = new Set<string>()
      const askedDates = new Set<string>()
      rows.forEach((row, i) => {
        const p = at('answersTable.rows', i)
        if (!isObj(row)) { out.push(fault(p, 'not a row')); return }
        oneOf(out, at(p, 'kind'), row.kind, ANSWER_ROW_KINDS)
        textField(out, at(p, 'label'), row.label)
        textField(out, at(p, 'labelHi'), row.labelHi)
        if (row.kind === 'date') {
          if (!keyField(out, at(p, 'field'), row.field)) return
          const field = row.field as string
          if (!dateFieldKeys.has(field)) out.push(fault(at(p, 'field'), 'unknown date field'))
          else if (askedDates.has(field)) out.push(fault(at(p, 'field'), 'repeated date field'))
          else askedDates.add(field)
          return
        }
        if (row.kind !== 'answer' || !keyField(out, at(p, 'question'), row.question)) return
        const key = row.question as string
        if (!questionKeys.has(key)) out.push(fault(at(p, 'question'), 'unknown question'))
        else if (asked.has(key)) out.push(fault(at(p, 'question'), 'repeated question'))
        else asked.add(key)
      })
    }
  }
  if (answersTable !== undefined && answersSlots === 0) out.push(fault('answersTable', 'no answers slot'))
  if (answersTable === undefined && answersSlots > 0) out.push(fault('layout', 'no answers table'))

  const numbering = raw.numbering
  if (!isObj(numbering)) out.push(fault('numbering', 'not an object'))
  else {
    for (const [key, rule] of Object.entries(numbering)) {
      const p = at('numbering', key)
      if (GUARDED_KEYS.has(key) || !DOC_KEY_PATTERN.test(key) || !hasSection(key)) {
        out.push(fault(p, 'not a section'))
        continue
      }
      if (!isObj(rule)) { out.push(fault(p, 'not a numbering rule')); continue }
      strField(out, at(p, 'group'), rule.group)
      // The formatter throws on a style it does not have, so a definition may only name one it does.
      oneOf(out, at(p, 'style'), rule.style, NUMBER_STYLES)
      if (rule.prefix !== undefined) strField(out, at(p, 'prefix'), rule.prefix)
      if (rule.suffix !== undefined) strField(out, at(p, 'suffix'), rule.suffix)
    }
  }

  return out
}

export const validateDefinition: ValidateDefinitionFn = (raw: unknown) => {
  try {
    const errors = check(raw, null)
    if (errors.length > 0) return { ok: false, errors }
    // A copy, so a caller that edits the result never edits the data it was given.
    return { ok: true, definition: structuredClone(raw) as DocTypeDefinition }
  } catch {
    // A throwing getter or a value that cannot be copied is bad data like any other, never a crash.
    return { ok: false, errors: [fault('root', 'unreadable')] }
  }
}

/** The faults only a parent definition can settle: a key reused from the parent, a reference the parent answers. */
function crossCheck(raw: unknown, definition: DocTypeDefinition, parent: DocTypeDefinition): string[] {
  const out: string[] = []
  const parentKeys = new Set<SectionKey>(parent.sections.map((s) => s.key))
  definition.sections.forEach((s, i) => {
    if (parentKeys.has(s.key)) out.push(fault(at(at('sections', i), 'key'), 'repeated in parent'))
  })
  return out.concat(check(raw, parentSectionsOf(parent)))
}

export const buildRegistry: BuildRegistryFn = (raws: readonly unknown[]) => {
  const rejected: { index: number; errors: string[] }[] = []
  const candidates: { index: number; raw: unknown; definition: DocTypeDefinition }[] = []
  const taken = new Set<DocTypeId>()

  raws.forEach((raw, index) => {
    const result = validateDefinition(raw)
    if (!result.ok) { rejected.push({ index, errors: result.errors }); return }
    const definition = result.definition
    if (taken.has(definition.id)) { rejected.push({ index, errors: [fault('id', 'repeated id')] }); return }
    taken.add(definition.id)
    candidates.push({ index, raw, definition })
  })

  const byId = new Map<DocTypeId, { raw: unknown; definition: DocTypeDefinition }>()
  for (const c of candidates) byId.set(c.definition.id, { raw: c.raw, definition: c.definition })

  // A definition counts only when its whole parent chain is in this list and every one of them settled. A cycle
  // therefore never settles, and neither does a child of a definition that was itself refused.
  const verdict = new Map<DocTypeId, 'ok' | 'bad'>()
  const definitions: DocTypeDefinition[] = []
  let changed = true
  while (changed) {
    changed = false
    for (const c of candidates) {
      const id = c.definition.id
      if (verdict.has(id)) continue
      const parentId = c.definition.parent
      if (parentId !== null) {
        if (!byId.has(parentId) || verdict.get(parentId) !== 'ok') continue
      }
      changed = true
      const parent = parentId === null ? null : byId.get(parentId)!.definition
      const errors = parent === null ? [] : crossCheck(c.raw, c.definition, parent)
      if (errors.length > 0) { verdict.set(id, 'bad'); rejected.push({ index: c.index, errors }); continue }
      verdict.set(id, 'ok')
      definitions.push(c.definition)
    }
  }

  for (const c of candidates) {
    if (!verdict.has(c.definition.id)) {
      rejected.push({ index: c.index, errors: [fault('parent', 'unknown parent')] })
    }
  }

  rejected.sort((a, b) => a.index - b.index)
  return { definitions, rejected }
}

export const definitionById: DefinitionByIdFn = (registry: DocTypeRegistry, id: DocTypeId) =>
  registry.definitions.find((d) => d.id === id) ?? null

export const catalogueOf: CatalogueOfFn = (definitions: readonly DocTypeDefinition[]): DocSectionSpec[] =>
  definitions.flatMap((d) => d.sections.map((s: DocSectionDef) => ({
    id: s.key, document: d.id, title: s.title, source: s.source, requiresFacts: s.requiresFacts,
    contextFrom: [...s.contextFrom],
  })))

export const resolveSlots: ResolveSlotsFn = (definition: DocTypeDefinition): ResolvedSlot[] => {
  const required = new Map<SectionKey, boolean>(definition.sections.map((s: DocSectionDef) => [s.key, s.required]))
  return definition.layout.map((slot: DocSlot): ResolvedSlot => {
    switch (slot.kind) {
      case 'part': {
        // Never `component: undefined` or `closes: undefined`: the v1 shapes have no such key and toEqual compares it.
        const base: ResolvedSlot = slot.component === undefined
          ? { kind: 'part', part: slot.part, sectionId: slot.sectionId }
          : { kind: 'part', part: slot.part, sectionId: slot.sectionId, component: slot.component }
        return slot.closes === undefined ? base : { ...base, closes: slot.closes }
      }
      case 'model':
        return { kind: 'model', section: slot.section, required: required.get(slot.section) ?? false }
      case 'list_of_dates':
        return { kind: 'list_of_dates' }
      case 'earlier_proceedings':
        return { kind: 'earlier_proceedings' }
      case 'alternative_remedy':
        return { kind: 'alternative_remedy' }
      case 'answers_table':
        return { kind: 'answers_table' }
    }
  })
}

export const requiredSectionsOf: RequiredSectionsOfFn = (definition: DocTypeDefinition): SectionKey[] => {
  const byKey = new Map<SectionKey, DocSectionDef>(definition.sections.map((s) => [s.key, s]))
  return definition.layout.flatMap((slot) => {
    if (slot.kind !== 'model') return []
    const section = byKey.get(slot.section)
    return section !== undefined && section.source === 'model' && section.required ? [slot.section] : []
  })
}

export const swornSectionsOf: SwornSectionsOfFn = (definitions: readonly DocTypeDefinition[]): SectionKey[] => {
  const seen = new Set<SectionKey>()
  const out: SectionKey[] = []
  for (const d of definitions) {
    for (const s of d.sections) {
      if (s.sworn && !seen.has(s.key)) { seen.add(s.key); out.push(s.key) }
    }
  }
  return out
}

export const standardPartsOf: StandardPartsOfFn = (definition: DocTypeDefinition): StandardPartId[] => {
  const seen = new Set<StandardPartId>()
  const out: StandardPartId[] = []
  for (const slot of definition.layout) {
    if (slot.kind === 'part' && !seen.has(slot.part)) { seen.add(slot.part); out.push(slot.part) }
  }
  return out
}
