// Contract for the annexure checks of stream S3A. Types, plain data and signatures only. Planner-owned: no piece
// edits this file. Each block names the file that implements it.
//
// What already exists and is not planned again: checkAnnexures (annexures.ts) already reports an annexure on the list
// that no text names, a text that names a number the list does not carry, an unattached copy and a scanned copy whose
// text could not be read; AnnexureCheckPanel shows those and the registry defects. Everything below is the part that
// is missing, and none of it ever stops a download: a warning is shown, and the advocate decides.
//
// DECISIONS (docs/ is closed, so they are written here):
//
// 1. A warning is data, never a stop. Every warning carries the rule it came from, a stable key, the catalogue key of
//    its words and the parameters those words insert. The words live in this stream's own catalogue pair
//    (i18n-areas/annexure_rules.ts, English and Hindi) and nowhere else, so no court's wording is written in core.
//    The export gate is not touched: annexure gaps and checks warn there today and go on warning.
//
// 2. Where the new details of an annexure live. NOT as new keys on the Annexure row: parseAnnexures (matterOps.ts)
//    rebuilds every row from its known keys, so a key added to the row would be dropped on the next save and the
//    advocate's work lost. They live in one more body key, ANNEXURE_RECORDS_KEY, the way the page settings of a draft
//    live in 'pageSettings': the body keeps an unknown key as an extension field, it syncs and goes into the backup with
//    the draft, and no other stream's file has to change. Old drafts have no such key and read as "nothing recorded";
//    a damaged entry is dropped on its own and never blocks opening, saving, exporting or syncing. A record for an id
//    that is no longer on the list is ignored when read and kept untouched on write.
//
// 3. A field never filled is ONE line, not one per annexure. A rule that reads a recorded detail (pages, translation,
//    true copy, illegible pages) reports a single "not recorded" line for the whole draft while no annexure records it,
//    and only then reports one line per annexure that is still empty. A draft made before this feature therefore shows
//    at most one line per detail and never a flood of warnings.
//
// 4. Where the rules are set. The values live on the device, under ANNEXURE_RULES_STORAGE_KEY, in exactly the shape of
//    the page sets (pageFormat.ts): a library of named sets, and a default set per court. "For a court" means the court
//    template id in force (courtFormat.ts id), so the advocate makes a set once ("High Court, Lucknow Bench") and names
//    it the default for that court. A draft never points at a live set: the check reads the settings for the court of
//    the moment, which is what the advocate asked for ("my rules for this court"). Nothing here syncs to Drive, the
//    same as the page sets.
//
// 5. The shipped defaults are DATA marked as not confirmed by a lawyer (origin 'plan', confirmed false), exactly as the
//    shipped template's values are. Every rule is on by default because each one is a warning and none of them speaks
//    about the law: the checks count what the advocate entered. -number_skipped- carries a value: how many missing
//    numbers to allow (0). A value outside its limits cannot be stored and cannot be read back.
//
// 6. A dismissal is per draft and per warning. The key of a warning is built from rule, annexure id and the one datum
//    that makes the warning that warning (a page number, the other annexure's label, a count). It never holds typed
//    text, so it survives an edit of the draft, and it is stable across runs. A dismissed key is stored in the body
//    (ANNEXURE_DISMISSED_KEY) and can be restored. A key that no warning carries today is kept: the warning may return.
//
// 7. Reading is tolerant everywhere. An unknown rule id, a value out of range, a record of the wrong type and a
//    dismissal that is not a string are dropped, each named in `dropped`, and the rest is kept. Nothing here throws on
//    stored data.
//
// 8. Nothing in this stream reads a client name, a party name or a file body, nothing is sent anywhere, and no text is
//    ever written to a log. Every function is pure: ids and times come in.
import type { CourtTemplateV1 } from './courtFormat'
import type * as M from './matter'
import type { IsoDateTime } from './types'

// -- rules ----------------------------------------------------------------------------------------------------------

/** The rules this stream adds. Each one is a warning. A rule that is missing from a stored set is on with its default. */
export type AnnexureRuleId =
  | 'number_duplicate'
  | 'number_skipped'
  | 'order_of_mention'
  | 'pages_missing'
  | 'pages_overlap'
  | 'pages_index_step'
  | 'translation_missing'
  | 'true_copy_missing'
  | 'page_illegible'

/** One rule as data: the catalogue key of its plain name, the value it takes (if any) and where the default came from. */
export interface AnnexureRuleSpec {
  readonly id: AnnexureRuleId
  readonly wordKey: string
  readonly valueMin: number | null
  readonly valueMax: number | null
  readonly valueDefault: number | null
  readonly origin: 'plan'
  readonly confirmed: false
}

/** A rule as the advocate has it: on or off, and its value. `value` is null for a rule that takes none. */
export interface AnnexureRuleSetting { readonly id: AnnexureRuleId; readonly enabled: boolean; readonly value: number | null }

/** Every rule, in the order the check reports them, with the shipped default. Not confirmed by a lawyer. */
export const ANNEXURE_RULE_SPECS: readonly AnnexureRuleSpec[] = [
  { id: 'number_duplicate', wordKey: 'annexure_rules.rule.number_duplicate', valueMin: null, valueMax: null, valueDefault: null, origin: 'plan', confirmed: false },
  { id: 'number_skipped', wordKey: 'annexure_rules.rule.number_skipped', valueMin: 0, valueMax: 10, valueDefault: 0, origin: 'plan', confirmed: false },
  { id: 'order_of_mention', wordKey: 'annexure_rules.rule.order_of_mention', valueMin: null, valueMax: null, valueDefault: null, origin: 'plan', confirmed: false },
  { id: 'pages_missing', wordKey: 'annexure_rules.rule.pages_missing', valueMin: null, valueMax: null, valueDefault: null, origin: 'plan', confirmed: false },
  { id: 'pages_overlap', wordKey: 'annexure_rules.rule.pages_overlap', valueMin: null, valueMax: null, valueDefault: null, origin: 'plan', confirmed: false },
  { id: 'pages_index_step', wordKey: 'annexure_rules.rule.pages_index_step', valueMin: null, valueMax: null, valueDefault: null, origin: 'plan', confirmed: false },
  { id: 'translation_missing', wordKey: 'annexure_rules.rule.translation_missing', valueMin: null, valueMax: null, valueDefault: null, origin: 'plan', confirmed: false },
  { id: 'true_copy_missing', wordKey: 'annexure_rules.rule.true_copy_missing', valueMin: null, valueMax: null, valueDefault: null, origin: 'plan', confirmed: false },
  { id: 'page_illegible', wordKey: 'annexure_rules.rule.page_illegible', valueMin: null, valueMax: null, valueDefault: null, origin: 'plan', confirmed: false },
]

export const ANNEXURE_RULE_IDS: readonly AnnexureRuleId[] = ANNEXURE_RULE_SPECS.map((spec) => spec.id)

/** The rules a fresh library starts with: every rule on, every value at its default. */
export const defaultAnnexureRuleSettings = (): AnnexureRuleSetting[] =>
  ANNEXURE_RULE_SPECS.map((spec) => ({ id: spec.id, enabled: true, value: spec.valueDefault }))

// -- the library on the device ---------------------------------------------------------------------------------------

export const ANNEXURE_RULES_STORAGE_KEY = 'arzi:annexure-rules'
export const ANNEXURE_RULES_KIND = 'arzi-annexure-rules'
export const ANNEXURE_RULES_VERSION = 1
export const MAX_ANNEXURE_RULE_SETS = 20
export const MAX_ANNEXURE_SET_NAME = 60

/**
 * The library: named sets of rule settings and the default set for a court. `defaults` is keyed by the court template
 * id in force. A default that names a set that is not there is dropped on read, as in the page sets.
 */
export interface AnnexureRuleSet {
  readonly id: string
  readonly name: string
  readonly settings: readonly AnnexureRuleSetting[]
  readonly updatedAt: IsoDateTime
}
export interface AnnexureRuleLibrary {
  readonly kind: typeof ANNEXURE_RULES_KIND
  readonly version: typeof ANNEXURE_RULES_VERSION
  readonly sets: readonly AnnexureRuleSet[]
  readonly defaults: Readonly<Record<string, string>>
}

export interface ReadAnnexureRuleLibrary { readonly library: AnnexureRuleLibrary; readonly dropped: number }

/** pagesCheck.ts reads like this: the library as stored, never throwing, damaged entries dropped one by one. */
export type ParseAnnexureRuleLibraryFn = (raw: unknown) => ReadAnnexureRuleLibrary
/** The rules in force for a court: the library's default set for it, or the shipped defaults. Always every rule. */
export type CourtRuleSettingsFn = (library: AnnexureRuleLibrary, courtId: string) => readonly AnnexureRuleSetting[]
/** Store this court's settings as a named set and make it that court's default. A name already taken: replaced. */
export type PutCourtRulesFn = (library: AnnexureRuleLibrary, courtId: string, name: string,
  settings: readonly AnnexureRuleSetting[], setId: string, now: IsoDateTime) => AnnexureRuleLibrary
/** Forget a court's default: the shipped defaults come back. */
export type ClearCourtRulesFn = (library: AnnexureRuleLibrary, courtId: string) => AnnexureRuleLibrary

// -- what the advocate recorded about one annexure ---------------------------------------------------------------

export const ANNEXURE_RECORDS_KEY = 'annexureRecords'
export const ANNEXURE_RECORDS_KIND = 'arzi-annexure-records'

/** The language an annexure is written in, as the advocate recorded it. English needs no translation. */
export type AnnexureLanguage = 'en' | 'other'

/**
 * What the advocate recorded about one annexure. Every field is optional: `null` is "not recorded", and that is what
 * every field of every draft made before this feature reads as.
 */
export interface AnnexureRecord {
  readonly language: AnnexureLanguage | null
  readonly translation: boolean | null      // a translation is attached to the copy
  readonly trueCopy: boolean | null         // the "true copy" marking is on the copy
  readonly pages: { readonly from: number; readonly to: number } | null   // the page numbers of the copy
  readonly illegiblePages: readonly number[]  // pages the advocate recorded as illegible or missing
}

export const EMPTY_ANNEXURE_RECORD: AnnexureRecord = {
  language: null, translation: null, trueCopy: null, pages: null, illegiblePages: [],
}

/** A record with only the fields the advocate has filled, or a field the caller asked for. */
export type ReadAnnexureRecordsFn = (m: M.MatterBodyV1) => ReadonlyMap<string, AnnexureRecord>
/** The body with one record changed. A patch field of `null` or `undefined` clears that field. Never throws. */
export type WithAnnexureRecordFn = (m: M.MatterBodyV1, id: string,
  patch: Partial<AnnexureRecord>) => M.MatterBodyV1

// -- the checks ----------------------------------------------------------------------------------------------------

/**
 * One warning. `kind` says whether it points at something to correct, or says once that a detail was never recorded.
 * `key` is the dismissal key, built from the rule, the annexure id and the one datum that makes the warning that
 * warning; it never holds typed text. `params` inserts the label and that datum into `wordKey`.
 */
export interface AnnexureWarning {
  readonly id: AnnexureRuleId
  readonly kind: 'warn' | 'not_recorded'
  readonly key: string
  readonly wordKey: string
  readonly params: Readonly<Record<string, string | number>>
  readonly annexureId: string | null
}

/** A number style formatter, as the template hands it to checkAnnexures. */
export type AnnexureNumberFormat = (n: number, style: string) => string

/** number_duplicate, number_skipped, order_of_mention (annexureNumberChecks.ts). */
export type AnnexureNumberWarningsFn = (m: M.MatterBodyV1, template: CourtTemplateV1,
  format: AnnexureNumberFormat) => readonly AnnexureWarning[]
/** pages_missing, pages_overlap, pages_index_step (annexurePageChecks.ts). The records come from the caller. */
export type AnnexurePageWarningsFn = (m: M.MatterBodyV1, records: ReadonlyMap<string, AnnexureRecord>) => readonly AnnexureWarning[]
/** translation_missing, true_copy_missing, page_illegible (annexureContentChecks.ts). */
export type AnnexureContentWarningsFn = (m: M.MatterBodyV1, records: ReadonlyMap<string, AnnexureRecord>) => readonly AnnexureWarning[]
/**
 * Every warning of one draft, in rule order: the three checks above, the rules that are off left out, the dismissed
 * keys left out. The only function the screen calls (annexureRules.ts).
 */
export type AnnexureWarningsFn = (m: M.MatterBodyV1, template: CourtTemplateV1, format: AnnexureNumberFormat,
  settings: readonly AnnexureRuleSetting[], dismissed: readonly string[]) => readonly AnnexureWarning[]

// -- dismissals in one draft ---------------------------------------------------------------------------------------

export const ANNEXURE_DISMISSED_KEY = 'annexureDismissed'

/** The dismissal keys this draft holds. A damaged entry is dropped; nothing blocks opening. */
export type ReadAnnexureDismissalsFn = (m: M.MatterBodyV1) => readonly string[]
/** The body with one key dismissed or restored. */
export type SetAnnexureDismissedFn = (m: M.MatterBodyV1, key: string, dismissed: boolean) => M.MatterBodyV1

// -- one reader both number and order checks need ----------------------------------------------------------------

const DEVANAGARI_DIGITS = /[\u0966-\u096F]/g
const latinDigits = (text: string): string =>
  text.replace(DEVANAGARI_DIGITS, (digit) => String.fromCharCode(0x30 + digit.charCodeAt(0) - 0x0966))

/**
 * A label read as the words and digits that name one number: white space, case, a number word ("No."), a full stop and
 * Devanagari digits do not matter, so a stored "Annexure No. 2" and a template's "Annexure 2" are the same number.
 * Implemented here because two pieces need the same reading and neither may own it.
 */
export const labelKeyOf = (label: string): string =>
  latinDigits(label).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '').replace(/nos?(?=\d)/gu, '')

/** The numbers the template's labels carry, so a stored label can be read back as its number. */
export const annexureLabelNumbers = (labelOf: (n: number) => string, scanTo = 500): ReadonlyMap<string, number> => {
  const numbers = new Map<string, number>()
  for (let n = 1; n <= scanTo; n += 1) {
    const label = labelOf(n)
    if (label === '') continue
    const key = labelKeyOf(label)
    if (key !== '' && !numbers.has(key)) numbers.set(key, n)
  }
  return numbers
}

/** The number a stored label carries, or null. */
export const numberOfLabel = (numbers: ReadonlyMap<string, number>, label: string): number | null =>
  label === '' ? null : numbers.get(labelKeyOf(label)) ?? null
