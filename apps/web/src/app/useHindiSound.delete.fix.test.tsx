// Two faults proved by review in the deletion base of the by-sound hook (hunts.fable.md points 1 and 2).
// Every string here is invented.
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

/** One key typed at the caret (default: at the end), and the browser's word that the field changed. */
const typeAt = (el: HTMLTextAreaElement, char: string, at = el.value.length): void => {
  el.value = el.value.slice(0, at) + char + el.value.slice(at)
  el.setSelectionRange(at + char.length, at + char.length)
  fireEvent.input(el, { inputType: 'insertText' })
}

const typeText = (el: HTMLTextAreaElement, text: string): void => {
  for (const char of text) typeAt(el, char)
}

const backspaceAt = (el: HTMLTextAreaElement, at: number): void => {
  el.value = el.value.slice(0, at - 1) + el.value.slice(at)
  el.setSelectionRange(at - 1, at - 1)
  fireEvent.input(el, { inputType: 'deleteContentBackward' })
}

describe('review point 1: the app set the field and then a Backspace', () => {
  it('keeps the app text in English when the advocate types e and a space after the Backspace', () => {
    const { el, unmount } = mount()
    typeText(el, 'ram ')
    expect(el.value).toBe('रम ')

    // The app replaces the field with its own text, with no input event.
    el.value = 'Invented English words here'
    el.setSelectionRange(el.value.length, el.value.length)
    backspaceAt(el, el.value.length)
    expect(el.value).toBe('Invented English words her')

    typeText(el, 'e ')
    expect(el.value).toBe('Invented English words here ')
    unmount()
  })
})

describe('review point 2: a Backspace away from the word being typed', () => {
  it('leaves the old word def in English when the caret edits abc', () => {
    const { el, unmount } = mount('abc def ')
    typeText(el, 'gh')
    expect(el.value).toBe('abc def gh')

    backspaceAt(el, 2)
    expect(el.value).toBe('ac def gh')
    el.setSelectionRange(1, 1)
    typeAt(el, 'x', 1)
    expect(el.value).toBe('axc def gh')
    unmount()
  })
})
