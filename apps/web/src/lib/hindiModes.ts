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

const loadChoice = (store: { load(): boolean }): boolean => {
  try {
    return store.load() === true
  } catch {
    return false
  }
}

export const reconcileHindiModes = (stores: HindiModeStores): HindiModeChoice => {
  const shusha = loadChoice(stores.shusha)
  const soundWas = loadChoice(stores.sound)
  const sound = shusha === true && soundWas === true ? false : soundWas
  if (shusha === true && soundWas === true) {
    try {
      stores.sound.save(false)
    } catch {
      // A storage that refuses the write still leaves by-sound off for this page.
    }
  }
  return { sound, shusha }
}
