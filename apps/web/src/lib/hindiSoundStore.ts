// The Hindi by sound switch of this browser, kept the way the interface language is kept (piece S4B-3).
// Off unless the advocate turned it on here. Nothing leaves the browser.
//
// Only the two words 'on' and 'off' are the value, exactly as saved. Anything else (no value, a
// damaged value, a browser that denies storage) reads as off, and a failed save costs nothing but
// the choice for the next visit. Storage is touched inside load() and save() and nowhere else, so
// importing this module never reads it, and neither function throws.
import { HINDI_SOUND_STORAGE_KEY } from '../contractHindiSound'
import type { CreateHindiSoundStore } from '../contractHindiSound'

/** The two words the key holds. Anything else is not a choice that was made. */
const ON = 'on'
const OFF = 'off'

export const createHindiSoundStore: CreateHindiSoundStore = (storage) => ({
  load: () => {
    if (storage === null) return false
    try {
      return storage.getItem(HINDI_SOUND_STORAGE_KEY) === ON
    } catch {
      // Private mode, a denied storage or a damaged value: the switch is off and the screen opens.
      return false
    }
  },
  save: (on) => {
    if (storage === null) return
    try {
      storage.setItem(HINDI_SOUND_STORAGE_KEY, on === true ? ON : OFF)
    } catch {
      // Quota or a browser that refuses storage: the choice lasts for this page only.
    }
  },
})
