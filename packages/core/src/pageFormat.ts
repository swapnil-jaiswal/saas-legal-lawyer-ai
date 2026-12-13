// Contract for adjustable page settings (PAGES-PLAN). Types, limits and signatures only. Planner-owned: no piece
// edits this file. Each block names the file that implements it.
//
// What the owner asked for: different courts and forums want different pages, and the advocate changes them himself,
// with no code change. The shipped court template (templateData/court-default.v1.json) stays the standard and is
// never edited by any of this; page values are laid over a copy of it just before a file is built.
//
// DECISIONS (docs/ is closed, so they are written here):
//
// 1. Where the named sets live. A set is a name ("High Court, Lucknow Bench", "RERA") and a PageValues. Every set is
//    kept in one PageSetLibrary in the same place as the other settings of this branch: the browser's localStorage,
//    under PAGE_SETS_STORAGE_KEY, read and written only by apps/web/src/lib/pageSetStore.ts. Settings on this branch
//    (interface language, draft language, numerals) are kept per device and are neither synced to Drive nor put in a
//    backup file; sync.ts and backup.ts carry draft records only. The sets follow the settings: they stay on the
//    device. So there is no merge of sets today. Should settings ever sync, the rule is fixed now: sets merge one by
//    one by id, the newer updatedAt wins, a removed set travels as a removal, and a default that names a set that is
//    not there is dropped. That is not built by this plan.
//
// 2. How a draft refers to a set. A draft never points at a live set. It holds a copy: DraftPageSettings, stored in
//    the matter body under the key DRAFT_PAGE_SETTINGS_KEY ('pageSettings'). The copy keeps the set's id and name
//    and the set's values as they were when chosen (fromSet), and the values changed for this draft only (own). The
//    body syncs and goes into the backup with the draft, so the draft prints the same on another device, and the
//    same after the set is edited or removed. The draft takes the set's new values only when the advocate presses
//    "Take the set's new values". 'pageSettings' is not one of matterOps KNOWN_KEYS: parseMatterBody keeps it as an
//    extension field, untouched, and only readDraftPageSettings (pageSets.ts) reads it.
//
// 3. How values are laid over the template. applyPageValues (pageSettings.ts) is the one pure function. It never
//    changes the template it is given. The order is template, then fromSet, then own: the later one wins per value.
//    A value that is absent keeps the template's value. The result always passes parseCourtTemplate. Every value it
//    sets gets a provenance entry { origin: 'lawyer', source: PAGE_VALUES_SOURCE, checkedOn: null, confirmed: true,
//    note: null } on its exact path, so unconfirmedPaths stops naming it (the advocate chose it himself) and goes on
//    naming every shipped value still in use: the "not confirmed" notes stay true. Identity (id, name, revision) is
//    not changed, so resolveTemplate and the export panel's template line work as before.
//
// 4. Safe ranges. PAGE_LIMITS below. Text room: the page must keep at least MIN_TEXT_WIDTH_MM across and
//    MIN_TEXT_HEIGHT_MM down after the margins. When the advocate's values leave less, applyPageValues drops the
//    advocate's two margins of that direction first; if the room is still short, it drops the advocate's paper too.
//    What is dropped is reported, never silent. checkPageValues gives the same answers to the form before anything is
//    saved, each with a catalogue key and its parameters, so the words are plain and come in English and Hindi.
//
// 5. Damaged stored values. Reading never throws and never blocks a draft from opening or exporting. A value that is
//    not a known key, of the wrong type or out of range is dropped on its own and the rest is kept. A
//    DraftPageSettings that is not an object of the right kind and version reads as null: the draft prints with the
//    standard values. A set that cannot be read is dropped from the library; a default that names no set is dropped.
//    Drafts made before this feature have no 'pageSettings' key and print exactly as before, byte for byte.
//
// 6. Approval and the exported state. A page change is a change of layout only. It writes the 'pageSettings' key of
//    the body and, for a named paper, meta.paperSize; it never touches sections, revisions, approval, staleness,
//    questions or the draft's status. Approved text stays approved. The last export time is not cleared: a file saved
//    earlier keeps its old layout, and the advocate exports again to get the new one.
//
// 7. "Back to the standard values" is always offered. For a draft it removes the 'pageSettings' key. For a set it
//    makes its values empty ({}), which means the template's values.
//
// 8. Paper. PaperChoice is a named size the template offers ('A4', 'legal') or a custom width and height in mm. A
//    named size in the page values wins over meta.paperSize; the wiring keeps the two in step. A custom paper is laid
//    into the template as the dimensions of the option of the size the file is set on, so the template's option list
//    stays exactly PAPER_OPTIONS and the result stays valid.
import type { IsoDateTime, PaperSize } from './types'
import type { DocTypeId } from './doctype'
import type { CourtTemplateV1, PageNumberPlace } from './courtFormat'
import type { MatterBodyV1 } from './matter'

// ---------------------------------------------------------------------------------------------------------------
// One set of page values. Every field optional: absent means "the template's value".
export type PaperChoice = { size: PaperSize } | { size: 'custom'; widthMm: number; heightMm: number }
export type BodyAlignment = 'justify' | 'left'

export interface PageValues {
  paper?: PaperChoice
  topMm?: number
  bottomMm?: number
  leftMm?: number
  rightMm?: number
  headerMm?: number            // distance of the header from the top edge
  footerMm?: number            // distance of the footer from the bottom edge
  fontFamily?: string
  fontSizePt?: number
  lineSpacingMultiple?: number
  spaceAfterPt?: number
  firstLineIndentMm?: number
  alignment?: BodyAlignment
  pageNumbers?: boolean
  pageNumberPlace?: PageNumberPlace
}
export type PageValueKey = keyof PageValues
export const PAGE_VALUE_KEYS: readonly PageValueKey[] = ['paper', 'topMm', 'bottomMm', 'leftMm', 'rightMm', 'headerMm',
  'footerMm', 'fontFamily', 'fontSizePt', 'lineSpacingMultiple', 'spaceAfterPt', 'firstLineIndentMm', 'alignment',
  'pageNumbers', 'pageNumberPlace']

// The template path each value lands on. 'paper' lands on paper.defaultSize, or on the chosen option's widthMm and
// heightMm for a custom paper.
export const PAGE_VALUE_PATHS: Readonly<Record<Exclude<PageValueKey, 'paper'>, string>> = {
  topMm: 'margins.topMm', bottomMm: 'margins.bottomMm', leftMm: 'margins.leftMm', rightMm: 'margins.rightMm',
  headerMm: 'margins.headerMm', footerMm: 'margins.footerMm', fontFamily: 'body.fontFamily',
  fontSizePt: 'body.fontSizePt', lineSpacingMultiple: 'body.lineSpacingMultiple', spaceAfterPt: 'body.spaceAfterPt',
  firstLineIndentMm: 'body.firstLineIndentMm', alignment: 'body.alignment', pageNumbers: 'pageNumbers.show',
  pageNumberPlace: 'pageNumbers.place',
}

// ---------------------------------------------------------------------------------------------------------------
// Safe ranges, inclusive. The template validator's own ranges (courtTemplate.ts) are never wider than these.
export interface NumberLimit { min: number; max: number; unit: 'mm' | 'pt' | 'times' }
export const PAGE_LIMITS: Readonly<Record<'paperWidthMm' | 'paperHeightMm' | 'topMm' | 'bottomMm' | 'leftMm' | 'rightMm'
  | 'headerMm' | 'footerMm' | 'fontSizePt' | 'lineSpacingMultiple' | 'spaceAfterPt' | 'firstLineIndentMm', NumberLimit>> = {
  paperWidthMm: { min: 100, max: 500, unit: 'mm' },
  paperHeightMm: { min: 100, max: 500, unit: 'mm' },
  topMm: { min: 0, max: 80, unit: 'mm' },
  bottomMm: { min: 0, max: 80, unit: 'mm' },
  leftMm: { min: 0, max: 80, unit: 'mm' },
  rightMm: { min: 0, max: 80, unit: 'mm' },
  headerMm: { min: 0, max: 80, unit: 'mm' },
  footerMm: { min: 0, max: 80, unit: 'mm' },
  fontSizePt: { min: 8, max: 24, unit: 'pt' },
  lineSpacingMultiple: { min: 1, max: 3, unit: 'times' },
  spaceAfterPt: { min: 0, max: 72, unit: 'pt' },
  firstLineIndentMm: { min: 0, max: 50, unit: 'mm' },
}
export const MIN_TEXT_WIDTH_MM = 60
export const MIN_TEXT_HEIGHT_MM = 100
// The short list the form offers first. Any other name may be typed: 1 to 64 characters of letters, digits, spaces
// and hyphens (FONT_NAME_PATTERN), trimmed. Word falls back to its own font when a named one is not installed.
export const SAFE_FONTS: readonly string[] = ['Times New Roman', 'Arial', 'Cambria', 'Georgia', 'Book Antiqua',
  'Bookman Old Style']
export const FONT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$/
export const PAGE_VALUES_SOURCE = 'Page settings chosen by the advocate' as const

// ---------------------------------------------------------------------------------------------------------------
// pageSettings.ts (piece PG1-CORE-PAGES): reading, checking and laying values over the template.

/** Why a value cannot be used. messageKey is a catalogue key of the area 'pages_check' (i18n-areas/pages_check.ts). */
export type PageProblemCode = 'not_a_number' | 'too_small' | 'too_large' | 'unknown_choice' | 'font_name'
  | 'text_too_narrow' | 'text_too_short'
export interface PageProblem { key: PageValueKey; code: PageProblemCode; messageKey: `pages_check.${PageProblemCode}`;
  params: Readonly<Record<string, string | number>> }   // params: min, max, unit, room (mm left), need (mm wanted)

/** Tolerant read of stored values: every bad or unknown key is dropped on its own and named in dropped. Never throws. */
export interface ReadPageValues { values: PageValues; dropped: readonly string[] }
export type ParsePageValuesFn = (raw: unknown) => ReadPageValues
/** Problems of these values laid over this template on this paper, in PAGE_VALUE_KEYS order. Empty: all usable. */
export type CheckPageValuesFn = (values: PageValues, template: CourtTemplateV1, paperSize: PaperSize) => PageProblem[]
/** The template the file is built from. paperSize: the size the file is set on (a named paper in values wins). */
export interface AppliedPage { template: CourtTemplateV1; paperSize: PaperSize; dropped: readonly PageValueKey[] }
export type ApplyPageValuesFn = (template: CourtTemplateV1, values: PageValues, paperSize: PaperSize) => AppliedPage
/** The template's own values as PageValues, every key present: what the form shows as the standard. */
export type StandardPageValuesFn = (template: CourtTemplateV1, paperSize: PaperSize) => Required<PageValues>

// ---------------------------------------------------------------------------------------------------------------
// pageSets.ts (piece PG2-CORE-SETS): the named sets and the draft's copy. Pure: ids and times come in.
export interface PageSet { id: string; name: string; values: PageValues; updatedAt: IsoDateTime }
export interface PageSetLibrary { kind: 'arzi-page-sets'; version: 1; sets: PageSet[];
  defaults: Partial<Record<DocTypeId, string>> }   // a document type id to the id of its default set
export const EMPTY_PAGE_SET_LIBRARY: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, sets: [], defaults: {} }
export const MAX_PAGE_SETS = 50
export const MAX_SET_NAME = 80

export interface DraftPageSettings {
  kind: 'arzi-draft-page'; version: 1
  setId: string | null         // the set the values were copied from; null: the standard values plus own changes
  setName: string | null       // the set's name when it was copied, shown even when the set is gone
  fromSet: PageValues          // the set's values when copied; never refreshed without the advocate asking
  own: PageValues              // values changed for this draft only; laid over fromSet
}
export const DRAFT_PAGE_SETTINGS_KEY = 'pageSettings' as const

// 'none': no set. 'same': the set holds the values copied. 'set_changed': the set was edited since. 'set_missing': no
// set with that id on this device (removed here, or made on another device: sets are not synced).
export type DraftSetLink = 'none' | 'same' | 'set_changed' | 'set_missing'
export type SetNameProblem = 'name_empty' | 'name_too_long' | 'name_taken' | 'too_many_sets' | 'no_such_set'
export type LibraryResult = { ok: true; library: PageSetLibrary } | { ok: false; problem: SetNameProblem }

/** Tolerant read: a damaged set is dropped, a default naming no set is dropped. Never throws. */
export type ParsePageSetLibraryFn = (raw: unknown) => { library: PageSetLibrary; dropped: number }
/** Names are trimmed; unique without regard to case; 1 to MAX_SET_NAME characters. */
export type CreatePageSetFn = (lib: PageSetLibrary, name: string, values: PageValues, id: string, now: IsoDateTime) => LibraryResult
export type UpdatePageSetFn = (lib: PageSetLibrary, id: string, patch: { name?: string; values?: PageValues },
  now: IsoDateTime) => LibraryResult
/** name: the copy's name, chosen by the caller (the screen offers "<name> (copy)" from the catalogue). */
export type CopyPageSetFn = (lib: PageSetLibrary, id: string, newId: string, name: string, now: IsoDateTime) => LibraryResult
/** Also removes every default that names it. Drafts keep their copies. */
export type RemovePageSetFn = (lib: PageSetLibrary, id: string) => LibraryResult
/** setId null clears the default of that document type. */
export type SetDefaultPageSetFn = (lib: PageSetLibrary, docType: DocTypeId, setId: string | null) => LibraryResult
export type DefaultPageSetForFn = (lib: PageSetLibrary, docType: DocTypeId) => PageSet | null
/** A fresh copy for a draft: fromSet a deep copy of the set's values, own empty. */
export type DraftSettingsFromSetFn = (set: PageSet) => DraftPageSettings
export type DraftSetLinkFn = (draft: DraftPageSettings | null, lib: PageSetLibrary) => DraftSetLink
/** fromSet with own laid over it. null: {} (the standard values). */
export type EffectivePageValuesFn = (draft: DraftPageSettings | null) => PageValues
/** Takes the set's current values into fromSet and its current name; own is kept. Unchanged when the set is gone. */
export type RefreshFromSetFn = (draft: DraftPageSettings, lib: PageSetLibrary) => DraftPageSettings
/** Sets (value given) or clears (undefined) one own value. From null, starts a draft copy with no set. */
export type SetOwnPageValueFn = <K extends PageValueKey>(draft: DraftPageSettings | null, key: K,
  value: PageValues[K] | undefined) => DraftPageSettings
/** Reads body.pageSettings tolerantly: null when absent or damaged; damaged single values are dropped. */
export type ReadDraftPageSettingsFn = (matter: MatterBodyV1) => DraftPageSettings | null
/** A new body with the key set, or removed when null. Nothing else in the body changes. */
export type WithDraftPageSettingsFn = (matter: MatterBodyV1, settings: DraftPageSettings | null) => MatterBodyV1
