// Contract for the phases after version 1, apart from the document type itself (doctype.ts). Planner-owned: no piece
// edits this file. Each block names the file that implements it.
import type { DraftMeta, DraftStatus, IsoDate } from './types'
import type { DateFieldDef, DocTypeId } from './doctype'
import type { MessageKey } from './signatures45'

// ---------------------------------------------------------------------------------------------------------------
// Work tracker (tracker.ts). The drafts list grows into a tracker. Two optional fields join DraftMeta for listing
// only; the wiring piece writes them on save. A meta without them is a v1 draft: docType 'petition', court unknown.
export interface TrackedMeta extends DraftMeta { docType?: DocTypeId; court?: string }

/** Every field is optional; an absent field filters nothing. court compares trimmed and case-insensitively. */
export interface TrackerFilter {
  docType?: DocTypeId
  court?: string
  status?: DraftStatus
  urgentOnly?: boolean
  dueFrom?: IsoDate      // inclusive, against the draft's due date (dueDate, else nextDate, the nearer of the two)
  dueTo?: IsoDate        // inclusive
}

/** One row of the tracker. due is the nearer of dueDate and nextDate (v1 dueList rule); overdue is due < today. */
export interface TrackerRow { meta: TrackedMeta; docType: DocTypeId; court: string | null; due: IsoDate | null;
  overdue: boolean }

/** The week that holds `today`, Monday to Sunday. days always has seven entries, Monday first. */
export interface WeekView { monday: IsoDate; sunday: IsoDate; overdue: TrackerRow[];
  days: { date: IsoDate; rows: TrackerRow[] }[] }

export interface TrackerOptions { docTypes: DocTypeId[]; courts: string[] }

// Deleted drafts never appear. Filed and archived drafts appear only when the filter asks for that status.
// Sorted: urgent first, then due date ascending (no due date last), then title, then id.
export type TrackerRowsFn = (drafts: readonly TrackedMeta[], filter: TrackerFilter, today: IsoDate) => TrackerRow[]
// Open drafts only (not deleted, not filed, not archived). A draft is placed on the day of each of dueDate and nextDate
// that falls in the week; one whose nearer date is before Monday also goes to overdue. Rows sort as in trackerRows.
export type WeekViewFn = (drafts: readonly TrackedMeta[], today: IsoDate) => WeekView
// The distinct values present in live drafts, sorted; courts trimmed, first spelling kept, blanks dropped.
export type TrackerOptionsFn = (drafts: readonly TrackedMeta[]) => TrackerOptions

// ---------------------------------------------------------------------------------------------------------------
// Date fields (dateFields.ts). The app shows the dates a document type asks for and never computes a period, a last
// day or a count of days from them. When the definition asks for it, the limitation notice is shown instead.
export type DateFieldStatus = 'empty' | 'ok' | 'not_a_date' | 'after_today'
export interface DateFieldRow { key: string; label: string; required: boolean; group?: 'more_details';
  value: string; status: DateFieldStatus }
export interface DateFieldsView { rows: DateFieldRow[]; missingRequired: string[]; showLimitationNotice: boolean }
// value is trimmed. 'not_a_date' unless it is a real YYYY-MM-DD date (isIsoDate). 'after_today': a real date later
// than today, which no order or notice can carry; it is a typing check and says nothing about limitation.
export type DateFieldsViewFn = (fields: readonly DateFieldDef[], values: Readonly<Record<string, string>>,
  today: IsoDate, limitationCheck: boolean) => DateFieldsView

// ---------------------------------------------------------------------------------------------------------------
// Interface language (i18n.ts and messagesHi.ts). One catalogue holds every new interface string in English and
// Hindi. Hindi text is Unicode Devanagari. Keys are dotted lower_snake. Parameters are written {name} in the text.
export type UiLang = 'en' | 'hi'
export const UI_LANGS: readonly UiLang[] = ['en', 'hi']
export type UiCatalogue = Readonly<Record<string, Readonly<Record<UiLang, string>>>>
// Unknown key: returns the key itself (never throws, never an empty string). A {name} with no value stays as written.
// A value is inserted once and never expanded again.
export type TranslateFn = (lang: UiLang, key: string, params?: Readonly<Record<string, string | number>>) => string
// messagesHi.ts: the Hindi text for every MessageKey, keyed by the contract union so a missing one fails to compile.
export type HindiMessageForFn = (key: MessageKey) => string

// ---------------------------------------------------------------------------------------------------------------
// Draft language (devanagari.ts and draftLanguage.ts). Hindi drafts are Unicode. Devanagari numerals are an option.
// A legacy font (Shusha) is a disabled setting with a warning; there is no conversion code anywhere.
export type DraftLanguage = 'en' | 'hi'
export type NumeralScript = 'latin' | 'devanagari'
export interface LegacyFontSetting { name: 'Shusha'; enabled: false; warningKey: 'settings.legacy_font_warning' }
export interface DraftLanguageSettings {
  kind: 'arzi-language'; version: 1
  language: DraftLanguage
  fontFamily: string            // the Latin run font; for 'en' the court template's body font is used instead
  complexScriptFont: string     // the font Word uses for Devanagari (w:cs)
  numeralScript: NumeralScript
  legacyFont: LegacyFontSetting
  confirmed: boolean            // font choices are template data and unconfirmed until the owner checks them
}
export type SettingsCheck = { ok: true; settings: DraftLanguageSettings } | { ok: false; errors: string[] }
// Error strings `invalid language settings: <path> (<why>)`. legacyFont.enabled true is refused with
// `invalid language settings: legacyFont.enabled (legacy fonts are not supported)`.
export type ParseLanguageSettingsFn = (raw: unknown) => SettingsCheck
// ASCII digits 0-9 become ० to ९; everything else (roman numerals, letters, brackets, dots) is unchanged.
export type ToDevanagariDigitsFn = (text: string) => string
export type ApplyNumeralScriptFn = (label: string, script: NumeralScript) => string
/** The fonts of the document's styles (w:rFonts) and the complex-script language mark (w:lang w:bidi). Word sets
 * Devanagari with the cs font, so a Hindi draft needs cs and the bidi language; Latin text keeps the court font. */
export interface StyleFonts { ascii: string; hAnsi: string; cs: string; eastAsia: string; bidiLang: 'hi-IN' | null }
// settings null, or language 'en': all four fonts are latinFont and bidiLang is null (exactly what v1 writes).
// language 'hi': ascii, hAnsi and eastAsia are latinFont, cs is settings.complexScriptFont, bidiLang 'hi-IN'.
// latinFont is the court template's body.fontFamily; settings.fontFamily is not used for it (the template wins).
export type StyleFontsFn = (settings: DraftLanguageSettings | null, latinFont: string) => StyleFonts
/** True when the text holds at least one Devanagari character (U+0900 to U+097F). */
export type HasDevanagariFn = (text: string) => boolean
