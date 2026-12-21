// Choosing one stored Hindi typing mode: Shusha wins over by-sound when both stored choices are on.
// Never throws; a storage that fails reads as off and a failed write leaves the choice for this page only.
import type { HindiSoundStore } from '../contractHindiSound'
import type { HindiShushaStore } from '../contractHindiShusha'

export interface HindiModeStores {
  sound: HindiSoundStore
  shusha: HindiShushaStore
}

export interface HindiModeChoice {
  sound: boolean
  shusha: boolean
}

export const reconcileHindiModes = (stores: HindiModeStores): HindiModeChoice => {
  let shusha = false
  let sound = false
  try {
    shusha = stores.shusha.load() === true
  } catch {
    shusha = false
  }
  try {
    sound = stores.sound.load() === true
  } catch {
    sound = false
  }
  if (shusha === true && sound === true) {
    sound = false
    try {
      stores.sound.save(false)
    } catch {
      // A storage that refuses the write still leaves by-sound off for this page.
    }
  }
  return { sound, shusha }
}
