// Tests for choosing one stored Hindi typing mode at load: Shusha wins over by-sound.
import { describe, expect, it } from 'vitest'
import { HINDI_SOUND_STORAGE_KEY } from '../contractHindiSound'
import { HINDI_SHUSHA_STORAGE_KEY } from '../contractHindiShusha'
import { createHindiSoundStore } from './hindiSoundStore'
import { createHindiShushaStore } from './hindiShushaStore'
import { reconcileHindiModes } from './hindiModes'

const memory = (initial: Record<string, string> = {}) => {
  const map = new Map<string, string>(Object.entries(initial))
  return {
    map,
    storage: {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value)
      },
    },
  }
}

const stores = (storage: ReturnType<typeof memory>['storage'] | null) => ({
  sound: createHindiSoundStore(storage),
  shusha: createHindiShushaStore(storage),
})

describe('reconcileHindiModes', () => {
  it('keeps Shusha on and turns by-sound off, writing that back, when both are on', () => {
    const { map, storage } = memory({
      [HINDI_SOUND_STORAGE_KEY]: 'on',
      [HINDI_SHUSHA_STORAGE_KEY]: 'on',
    })
    expect(reconcileHindiModes(stores(storage))).toEqual({ sound: false, shusha: true })
    expect(map.get(HINDI_SOUND_STORAGE_KEY)).toBe('off')
    expect(map.get(HINDI_SHUSHA_STORAGE_KEY)).toBe('on')
  })

  it('leaves one stored choice or none alone', () => {
    const shushaOnly = memory({ [HINDI_SHUSHA_STORAGE_KEY]: 'on' })
    expect(reconcileHindiModes(stores(shushaOnly.storage))).toEqual({ sound: false, shusha: true })
    const soundOnly = memory({ [HINDI_SOUND_STORAGE_KEY]: 'on' })
    expect(reconcileHindiModes(stores(soundOnly.storage))).toEqual({ sound: true, shusha: false })
    const none = memory()
    expect(reconcileHindiModes(stores(none.storage))).toEqual({ sound: false, shusha: false })
  })

  it('reads damaged values as off and never throws on a failing storage', () => {
    const damaged = memory({ [HINDI_SOUND_STORAGE_KEY]: '{', [HINDI_SHUSHA_STORAGE_KEY]: 'on' })
    expect(reconcileHindiModes(stores(damaged.storage))).toEqual({ sound: false, shusha: true })
    const failing = {
      getItem: (): string => {
        throw new Error('denied')
      },
      setItem: (): void => {
        throw new Error('denied')
      },
    }
    expect(() => reconcileHindiModes(stores(failing))).not.toThrow()
    expect(reconcileHindiModes(stores(failing))).toEqual({ sound: false, shusha: false })
    expect(reconcileHindiModes(stores(null))).toEqual({ sound: false, shusha: false })
  })

  it('keeps Shusha on in the result even when writing the sound off fails', () => {
    const failingSave = {
      getItem: (key: string) => (key === HINDI_SOUND_STORAGE_KEY || key === HINDI_SHUSHA_STORAGE_KEY ? 'on' : null),
      setItem: (): void => {
        throw new Error('denied')
      },
    }
    expect(() => reconcileHindiModes(stores(failingSave))).not.toThrow()
    expect(reconcileHindiModes(stores(failingSave))).toEqual({ sound: false, shusha: true })
  })
})
