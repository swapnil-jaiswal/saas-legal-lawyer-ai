// A waiting Shusha word in the middle of the field: a click at the end and a space typed there convert only that
// waiting word, leave every other letter as it was, keep the caret at the end, and one undo takes it back.
// Invented text only.
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, renderHook } from '@testing-library/react'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'

const setup = (value = '') => {
  const map = new Map<string, string>()
  const store = createHindiShushaStore({
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, v) => {
      map.set(key, v)
    },
  })
  const hook = renderHook(() => useHindiShusha(store))
  const el = document.createElement('textarea')
  el.value = value
  document.body.appendChild(el)
  el.focus()
  el.setSelectionRange(value.length, value.length)
  act(() => {
    hook.result.current.setOn(true)
  })
  return el
}

const type = (el: HTMLTextAreaElement, keys: string): void => {
  for (const key of Array.from(keys)) {
    act(() => {
      const start = el.selectionStart
      el.value = el.value.slice(0, start) + key + el.value.slice(el.selectionEnd)
      el.setSelectionRange(start + 1, start + 1)
      fireEvent.input(el, { inputType: 'insertText', data: key })
    })
  }
}

const select = (el: HTMLTextAreaElement, start: number, end = start): void => {
  el.setSelectionRange(start, end)
  fireEvent.mouseDown(el)
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('a waiting Shusha word in the middle of the field', () => {
  it('converts only ka when the caret is clicked to the end and a space is typed, and undo takes it back', () => {
    const el = setup('Alpha Beta Gamma')
    select(el, 6)
    type(el, 'ka')
    expect(el.value).toBe('Alpha kaBeta Gamma')
    select(el, el.value.length)
    type(el, ' ')
    expect(el.value).toBe('Alpha काBeta Gamma ')
    expect(el.selectionStart).toBe(el.value.length)
    expect(el.selectionEnd).toBe(el.value.length)
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('Alpha kaBeta Gamma ')
  })
})
