// A Backspace inside a word still being typed keeps the rest of that word a typed word.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiSoundStore } from '../../lib/hindiSoundStore'
import { useHindiSound } from '../../app/useHindiSound'

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

const type = (el: HTMLTextAreaElement, char: string, inputType = 'insertText'): void => {
  el.value += char
  el.setSelectionRange(el.value.length, el.value.length)
  fireEvent.input(el, { inputType })
}

describe('a Backspace inside the word being typed', () => {
  it('converts the finished word when its space arrives', () => {
    const hook = renderHook(() => useHindiSound(createHindiSoundStore(memory())))
    act(() => {
      hook.result.current.setOn(true)
    })
    const el = document.createElement('textarea')
    document.body.appendChild(el)
    el.focus()
    for (const char of 'nyayalay') type(el, char)
    el.value = el.value.slice(0, -1)
    el.setSelectionRange(el.value.length, el.value.length)
    fireEvent.input(el, { inputType: 'deleteContentBackward' })
    for (const char of 'ya ') type(el, char)
    expect(el.value).toBe('न्यायालय ')
    hook.unmount()
    el.remove()
  })
})
