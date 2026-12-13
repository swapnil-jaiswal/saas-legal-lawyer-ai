// Props and the store of the page-settings screens (PAGES-PLAN). Planner-owned: no piece edits this file.
// Decisions: packages/core/src/pageFormat.ts. Every word comes through `t` (catalogue areas pages_form, pages_sets,
// pages_draft); tests pass a fake `t` or render in Hindi with i18n/testing.tsx.
import type { PaperSize } from '@arzi/core/types'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { DraftPageSettings, PageSetLibrary, PageValues } from '@arzi/core/pageFormat'
import type { DocTypeChoice, T } from './contractNext'

// features/pages/PageValuesForm.tsx (PG3): one set of values. Every field shows the template's standard value until
// changed. A field whose text cannot be used shows its problem (checkPageValues) beside it and is not sent: onChange
// receives only usable values. A field set back to empty means "the standard value" and its key is removed. With
// keepStandardValues (the draft panel) a chosen value is sent as it is, also when it equals the standard value: a
// draft's set may say otherwise for that key. Without it (the settings screen) a value equal to the standard value
// leaves as "the standard value", which is what a set means by it.
// "Back to the standard values" (onReset) is always shown. legend names the form for a screen reader.
export interface PageValuesFormProps { t: T; legend: string; values: PageValues; standard: CourtTemplateV1;
  paperSize: PaperSize; keepStandardValues?: boolean; onChange(next: PageValues): void; onReset(): void }

// features/pages/PageSetsSettings.tsx (PG4): on the settings screen. Lists the sets by name; make, rename, edit
// (PageValuesForm), copy, remove (asks first) and the default set per document type. Every change leaves as a whole
// new library through onChange; ids and times come from newId and now.
export interface PageSetsSettingsProps { t: T; library: PageSetLibrary; standard: CourtTemplateV1; paperSize: PaperSize;
  docTypes: readonly DocTypeChoice[]; onChange(next: PageSetLibrary): void; newId(): string; now(): string }

// features/pages/DraftPagePanel.tsx (PG5): inside one draft, on the Export tab. Chooses a set (or "Standard values"),
// says how the draft stands to its set (DraftSetLink), offers "Take the set's new values" when the set changed,
// changes single values for this draft (PageValuesForm over the effective values), "Back to the set's values" (own
// cleared) and "Back to the standard values" (onChange(null)). States plainly that approved text does not change.
export interface DraftPagePanelProps { t: T; settings: DraftPageSettings | null; library: PageSetLibrary;
  standard: CourtTemplateV1; paperSize: PaperSize; onChange(next: DraftPageSettings | null): void }

// lib/pageSetStore.ts (PG4): the library on this device. load() never throws: storage that is missing, denied or
// damaged gives the readable sets (parsePageSetLibrary) or the empty library. save() reports whether it was kept.
export interface PageSetStore { load(): PageSetLibrary; save(lib: PageSetLibrary): boolean }
export type CreatePageSetStore = (storage: Pick<Storage, 'getItem' | 'setItem'> | null) => PageSetStore
export const PAGE_SETS_STORAGE_KEY = 'arzi.pageSets' as const
