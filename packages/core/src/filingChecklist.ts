// "Before filing" checklist: the points an advocate may tick off before a document goes in, one list per document
// type. The list is a reminder, never advice: every text is a neutral placeholder that any advocate can change, it
// names no count, fee, period, rule or claim of what a court requires, and no advocate has confirmed it yet. A matter
// stores only the ids of the ticks, and those ids never reach a printed file, the relay or a model.
// Ids are lower_snake and stable: a stored tick keeps its meaning when a text is reworded.
import { ALL_DEFINITIONS } from './doctypes'
import type { DocFamily, DocTypeDefinition } from './doctype'

export interface FilingItem {
  id: string              // lower_snake, never repeated inside one list
  labelKey: string        // i18n key of the words shown, always `filing.item.<id>`
  confirmed: false        // no advocate has checked this list yet
}

/** The heading of the panel and the one line saying the list is only a reminder. */
export const FILING_HEADING_KEY = 'filing.heading' as const
export const FILING_NOTICE_KEY = 'filing.not_checked' as const

/** A notice is sent, not filed, so its list is headed "Before sending"; every other list is headed "Before filing". */
export const filingHeadingKey = (docTypeId: string): string =>
  ALL_DEFINITIONS.find((definition) => definition.id === docTypeId)?.family === 'notice'
    ? 'filing.heading_notice' : FILING_HEADING_KEY

// The points every document type needs. Order is the order the panel shows them in.
const BASE_IDS = [
  'signed_by_advocate',
  'copies_for_other_side',
  'annexures_paginated',
  'court_fee_checked',
  'limitation_checked_by_advocate',
  'names_checked',
  'page_numbers_checked',
  'documents_attached',
] as const

// The one extra point a family asks for. A family not named here gets the base list only.
const FAMILY_IDS: Readonly<Partial<Record<DocFamily, readonly string[]>>> = {
  notice: ['dispatch_proof_kept'],
  pleading: ['earlier_pleading_attached'],
  appeal: ['order_copy_attached'],
}

// The e-filing points added last, after every point that came before them, so the earlier order never changes.
// One extra point a document type asks for, after the family points. Keyed by the type's own id.
const TYPE_IDS: Readonly<Record<string, readonly string[]>> = {
  injunction_application: ['ex_parte_rule_3_notice_reasons_checked'],
}

const EFILING_IDS = [
  'pdf_signed_digital_signature',
  'court_fee_paid',
] as const

// A sworn document also asks for its affidavit. The answer comes from the definition, so a type that gains a sworn
// section gains the point without a second list to keep in step.
const isSworn = (definition: DocTypeDefinition): boolean => definition.sections.some((section) => section.sworn)

// A notice is sent, not filed: the points of a court's counter and of e-filing are no points of it. A tick stored under
// one of these ids by an earlier version stays in the matter and is simply not shown.
const COURT_ONLY_IDS: readonly string[] = ['court_fee_checked', ...EFILING_IDS]

const idsFor = (definition: DocTypeDefinition): string[] => {
  const [first, ...rest] = BASE_IDS
  return [
    first,
    ...(isSworn(definition) ? ['affidavit_sworn'] : []),
    ...rest,
    ...(FAMILY_IDS[definition.family] ?? []),
    ...(TYPE_IDS[definition.id] ?? []),
    ...EFILING_IDS,
  ].filter((id) => definition.family !== 'notice' || !COURT_ONLY_IDS.includes(id))
}

const item = (id: string): FilingItem => Object.freeze({ id, labelKey: `filing.item.${id}`, confirmed: false })

// Built once, in the order the registry ships, and frozen: a caller can never change a shipped list.
const LISTS: ReadonlyMap<string, readonly FilingItem[]> = new Map(
  ALL_DEFINITIONS.map((definition) => [definition.id, Object.freeze(idsFor(definition).map(item))] as const),
)

const NO_ITEMS: readonly FilingItem[] = Object.freeze([])

/** The checklist of one document type, in display order. A type this build does not know has no points. */
export const filingChecklistFor = (docTypeId: string): readonly FilingItem[] => LISTS.get(docTypeId) ?? NO_ITEMS

// Every id any shipped list names, whichever paper type it belongs to. A stored tick under one of these ids stays in
// the matter even when its paper type does not show it, so an older tick, or one of another paper type, is never lost.
const KNOWN_IDS: ReadonlySet<string> = new Set(
  [...LISTS.values()].flatMap((items) => items.map((item) => item.id)),
)

/** True for an id that some document type's checklist names. */
export const isFilingCheckId = (id: string): boolean => KNOWN_IDS.has(id)
