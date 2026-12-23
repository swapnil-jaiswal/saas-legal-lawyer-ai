// A field that already has the focus when the switch's listener mounts still converts the first word typed into it.
import { describe, expect, it } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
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

const type = (el: HTMLTextAreaElement, char: string): void => {
  el.value += char
  el.setSelectionRange(el.value.length, el.value.length)
  fireEvent.input(el, { inputType: 'insertText' })
}

describe('the switch mounted over a field already focused', () => {
  it('converts the first word typed into that field', () => {
    const el = document.createElement('textarea')
    document.body.appendChild(el)
    el.focus()
    const store = createHindiSoundStore(memory())
    store.save(true)
    const hook = renderHook(() => useHindiSound(store))
    for (const char of 'nyayalaya ') type(el, char)
    expect(el.value).toBe('न्यायालय ')
    hook.unmount()
    el.remove()
  })
})
