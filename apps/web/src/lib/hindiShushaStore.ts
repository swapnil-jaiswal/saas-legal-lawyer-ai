// The Shusha keys switch of this browser (piece p8-shusha). Off unless the advocate turned it on here.
// Only 'on' and 'off' are choices; anything else, or a storage that throws, reads as off. Nothing leaves the browser.
import { HINDI_SHUSHA_STORAGE_KEY } from '../contractHindiShusha'
import type { CreateHindiShushaStore } from '../contractHindiShusha'

const ON = 'on'
const OFF = 'off'

export const createHindiShushaStore: CreateHindiShushaStore = (storage) => ({
  load: () => {
    if (storage === null) return false
    try {
      return storage.getItem(HINDI_SHUSHA_STORAGE_KEY) === ON
    } catch {
      return false
    }
  },
  save: (on) => {
    if (storage === null) return
    try {
      storage.setItem(HINDI_SHUSHA_STORAGE_KEY, on === true ? ON : OFF)
    } catch {
      // Quota or a denied storage: the choice lasts for this page only.
    }
  },
})
