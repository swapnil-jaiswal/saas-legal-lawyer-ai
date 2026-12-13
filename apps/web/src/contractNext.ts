// Props of the new screens for the phases after version 1. Planner-owned: no piece edits this file.
// Every component takes its text through `t`, so it renders in English or Hindi without importing the catalogue; the
// wiring piece passes the real translate bound to the chosen language. Tests pass a fake `t`.
import type { DraftStatus, IsoDate } from '@arzi/core/types'
import type { DocTypeId } from '@arzi/core/doctype'
import type { DateFieldsView, TrackerFilter, TrackerOptions, TrackerRow, UiLang, WeekView } from '@arzi/core/signaturesNext'

export type T = (key: string, params?: Readonly<Record<string, string | number>>) => string

// features/drafts/TrackerFilters.tsx
export interface TrackerFiltersProps { t: T; value: TrackerFilter; options: TrackerOptions; statuses: DraftStatus[];
  onChange(next: TrackerFilter): void }
// features/drafts/TrackerTable.tsx: one row per TrackerRow, in the order given.
export interface TrackerTableProps { t: T; rows: TrackerRow[]; today: IsoDate; onOpen(id: string): void }
// features/drafts/WeekView.tsx
export interface WeekViewProps { t: T; week: WeekView; onOpen(id: string): void }

// features/doctype/DocTypePicker.tsx: a labelled select of the definitions given; an unconfirmed one shows the badge.
export interface DocTypeChoice { id: DocTypeId; title: string; confirmed: boolean; family: string }
export interface DocTypePickerProps { t: T; choices: DocTypeChoice[]; value: DocTypeId; onChange(id: DocTypeId): void }
// features/doctype/DateFieldsPanel.tsx
export interface DateFieldsPanelProps { t: T; view: DateFieldsView; onChange(key: string, value: string): void }

// features/settings/LanguageSettings.tsx: the interface language switch and the draft language settings.
export interface LanguageSettingsProps { t: T; uiLang: UiLang; onUiLang(lang: UiLang): void;
  draftLanguage: 'en' | 'hi'; onDraftLanguage(lang: 'en' | 'hi'): void;
  devanagariNumerals: boolean; onDevanagariNumerals(on: boolean): void }

// lib/uiLanguage.ts: the chosen interface language, kept in the browser (no account, no relay).
export interface UiLanguageStore { load(): UiLang; save(lang: UiLang): void }
export type CreateUiLanguageStore = (storage: Pick<Storage, 'getItem' | 'setItem'> | null) => UiLanguageStore
export type ApplyDocumentLang = (doc: Pick<Document, 'documentElement'>, lang: UiLang) => void
export const UI_LANG_STORAGE_KEY = 'arzi.uiLang' as const
