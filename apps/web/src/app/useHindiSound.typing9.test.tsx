// Round 9 faults: a letter replaced inside the word being typed, a space put inside joined words, and a word
// corrected before existing text. Every string here is invented.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiSoundStore } from '../lib/hindiSoundStore'
import { useHindiSound } from './useHindiSound'

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

const mount = (value = ''): { el: HTMLTextAreaElement; unmount: () => void } => {
  const hook = renderHook(() => useHindiSound(createHindiSoundStore(memory())))
  act(() => {
    hook.result.current.setOn(true)
  })
  const el = document.createElement('textarea')
  el.value = value
  document.body.appendChild(el)
  el.focus()
  fireEvent.focusIn(el)
  return {
    el,
    unmount: () => {
      hook.unmount()
      el.remove()
    },
  }
}

/** One key typed at the caret, with event.data as a phone or a browser sends it. */
const typeAt = (el: HTMLTextAreaElement, char: string, at = el.selectionStart ?? el.value.length): void => {
  el.value = el.value.slice(0, at) + char + el.value.slice(at)
  el.setSelectionRange(at + char.length, at + char.length)
  fireEvent.input(el, { inputType: 'insertText', data: char })
}

/** Replaces the selection with one typed character, as typing over selected text does. */
const replaceAt = (el: HTMLTextAreaElement, char: string): void => {
  const start = el.selectionStart ?? 0
  const end = el.selectionEnd ?? start
  el.value = el.value.slice(0, start) + char + el.value.slice(end)
  el.setSelectionRange(start + char.length, start + char.length)
  fireEvent.input(el, { inputType: 'insertText', data: char })
}

const typeText = (el: HTMLTextAreaElement, text: string, at?: number): void => {
  let caret = at ?? el.selectionStart ?? el.value.length
  for (const char of text) {
    typeAt(el, char, caret)
    caret = el.selectionStart ?? caret + char.length
  }
}

describe('fault 1: a letter replaced inside the word being typed', () => {
  it('converts the word at the space after a letter is replaced', () => {
    const { el, unmount } = mount('')
    typeText(el, 'kel')
    el.setSelectionRange(1, 2)
    replaceAt(el, 'a')
    const end = el.value.length
    el.setSelectionRange(end, end)
    typeAt(el, ' ', end)
    expect(el.value).toBe('कल ')
    unmount()
  })

})

describe('fault 2: a space put inside joined words', () => {
  it('converts both words when the space is typed inside them', () => {
    const { el, unmount } = mount('')
    typeText(el, 'kalmera')
    el.setSelectionRange(3, 3)
    typeAt(el, ' ', 3)
    const end = el.value.length
    el.setSelectionRange(end, end)
    typeAt(el, ' ', end)
    expect(el.value).toBe('कल मेर ')
    unmount()
  })
})

describe('fault 3: a correction inside a word before existing text', () => {
  it('keeps the corrected word together until the field is left', () => {
    const { el, unmount } = mount('old text')
    el.setSelectionRange(3, 3)
    typeText(el, ' nylaya')
    el.setSelectionRange(6, 6)
    typeText(el, 'aya', 6)
    fireEvent.focusOut(el)
    expect(el.value).toBe('old न्यायालय text')
    unmount()
  })

  it('keeps an email name corrected before the at sign whole', () => {
    const { el, unmount } = mount('old text')
    el.setSelectionRange(3, 3)
    typeText(el, ` advcate${String.fromCharCode(64)}example.com`)
    el.setSelectionRange(7, 7)
    typeText(el, 'o', 7)
    fireEvent.focusOut(el)
    expect(el.value).toBe('old advocate@example.com text')
    unmount()
  })
})
