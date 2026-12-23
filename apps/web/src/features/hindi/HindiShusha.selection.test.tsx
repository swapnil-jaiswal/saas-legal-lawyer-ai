// Selecting the whole field and typing a word over it converts the word, first letter included.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

describe('Shusha keys typed over a selected whole field', () => {
  it('converts the whole typed word', () => {
    const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
    const el = document.createElement('textarea')
    el.value = 'Old English text '
    document.body.appendChild(el)
    el.focus()
    act(() => {
      hook.result.current.setOn(true)
    })
    el.setSelectionRange(0, el.value.length)
    for (const char of 'iktaba ') {
      el.value = el.value.slice(0, el.selectionStart ?? 0) + char + el.value.slice(el.selectionEnd ?? 0)
      const at = (el.selectionStart ?? 0) + char.length
      el.setSelectionRange(at, at)
      fireEvent.input(el, { inputType: 'insertText' })
    }
    expect(el.value).toBe('किताब ')
    hook.unmount()
    el.remove()
  })

  it('converts the whole typed word when the first key equals the old first letter', () => {
    const hook = renderHook(() => useHindiShusha(createHindiShushaStore(memory())))
    const el = document.createElement('textarea')
    el.value = 'in the court'
    document.body.appendChild(el)
    el.focus()
    act(() => {
      hook.result.current.setOn(true)
    })
    el.setSelectionRange(0, el.value.length)
    for (const char of 'iktaba ') {
      el.value = el.value.slice(0, el.selectionStart ?? 0) + char + el.value.slice(el.selectionEnd ?? 0)
      const at = (el.selectionStart ?? 0) + char.length
      el.setSelectionRange(at, at)
      fireEvent.input(el, { inputType: 'insertText' })
    }
    expect(el.value).toBe('किताब ')
    hook.unmount()
    el.remove()
  })
})
