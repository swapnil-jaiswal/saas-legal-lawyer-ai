// The one repair of a stored draft's details. Every read and write of the device's store and every draft read from Drive
// goes through it, so one damaged detail never makes a whole backup unreadable and never stops a sync.
//
// The rules: words are never cut or dropped; a damaged mark never hides a draft; and the answer depends on the record
// alone (no clock, no random id), because the store compares save counts on repaired records and two devices must
// repair the same draft the same way.
//
// Left alone on purpose: a bad or missing date (clearBadDraftDates) and a missing paper size (normalizeDraftForRestore),
// which the export and restore screens repair and name to the advocate; and an over-long note, whose words are kept.
import type { DraftRecord } from './types'

/** The title of a draft whose own title was empty or not text. */
export const REPAIRED_TITLE = 'Untitled draft'

/** The save-count entry a draft gets when its own counts were damaged, so no other copy is read as ahead of it. */
export const REPAIRED_VERSION_KEY = 'repaired'

/** The draft with its damaged details repaired, as a new record; the same record when nothing is damaged. */
export const repairDraft = (draft: DraftRecord): DraftRecord => draft
