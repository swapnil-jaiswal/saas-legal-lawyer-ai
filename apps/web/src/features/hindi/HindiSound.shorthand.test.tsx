// A shorthand of the law typed one key at a time through the real hook stays as typed. All words are invented.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiSoundStore } from '../../lib/hindiSoundStore'
import { useHindiSound } from '../../app/useHindiSound'

const typed = (keys: string): string => {
  const map = new Map<string, string>()
  const store = createHindiSoundStore({
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  })
  const hook = renderHook(() => useHindiSound(store))
  const el = document.createElement('textarea')
  document.body.appendChild(el)
  el.focus()
  act(() => {
    hook.result.current.setOn(true)
  })
  for (const key of keys) {
    act(() => {
      el.value += key
      el.setSelectionRange(el.value.length, el.value.length)
      fireEvent.input(el, { inputType: 'insertText', data: key })
    })
  }
  const out = el.value
  hook.unmount()
  el.remove()
  return out
}

describe('Hindi by sound, a shorthand typed key by key', () => {
  it.each(['u/s 302 ', 'r/w 34 ', 's/o ', 'w/o ', 'a/c ', 'w.e.f. '])('keeps %s as typed', (keys) => {
    expect(typed(keys)).toBe(keys)
  })

  it('still converts a word with a slash that is not a shorthand', () => {
    expect(typed('kal/')).toBe('कल/')
    expect(typed('kal/aaj ')).toBe('कल/आज ')
    expect(typed('ka/ ')).toBe('क/ ')
    for (const pair of ['ka/ki ', 'ek/do ', 'ko/ya ', 'ka/ki/ke ']) expect(typed(pair)).not.toMatch(/[A-Za-z]/)
  })
})
