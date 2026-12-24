// The switch's convert button takes the focus, so the field is focused again as it is converted. One undo must still
// take the conversion back. Invented text only.
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { createHindiSoundStore } from '../../lib/hindiSoundStore'
import { useHindiShusha } from '../../app/useHindiShusha'
import { useHindiSound } from '../../app/useHindiSound'

const storage = () => {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  }
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe.each([
  ['by sound', () => useHindiSound(createHindiSoundStore(storage()))],
  ['Shusha keys', () => useHindiShusha(createHindiShushaStore(storage()))],
] as const)('the convert button, %s', (_name, useTyping) => {
  it.each(['key', 'backspace'])('is taken back by one undo (%s)', (how) => {
    const hook = renderHook(useTyping)
    const el = document.createElement('textarea')
    const button = document.createElement('button')
    document.body.append(el, button)
    act(() => {
      hook.result.current.setOn(true)
    })
    const pasted = 'Alpha Traders filed on time '
    act(() => {
      el.focus()
      el.value = pasted
      el.setSelectionRange(pasted.length, pasted.length)
      fireEvent.input(el, { inputType: 'insertFromPaste' })
    })
    act(() => {
      button.focus()
      hook.result.current.convertLastField()
    })
    expect(el.value).not.toBe(pasted)
    act(() => {
      fireEvent.keyDown(el, how === 'key' ? { key: 'z', ctrlKey: true } : { key: 'Backspace' })
    })
    expect(el.value).toBe(pasted)
  })
})
