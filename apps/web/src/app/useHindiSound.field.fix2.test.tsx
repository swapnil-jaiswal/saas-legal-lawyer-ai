// Typing inside English text and typing an address live (hunts.opus.md points 5 and 7). Every string is invented.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { convertHindiSound } from '@arzi/core/hindiSoundText'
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

/** One key typed at the caret, and the browser's word that the field changed. */
const typeAt = (el: HTMLTextAreaElement, char: string, at = el.value.length): void => {
  el.value = el.value.slice(0, at) + char + el.value.slice(at)
  el.setSelectionRange(at + char.length, at + char.length)
  fireEvent.input(el, { inputType: 'insertText' })
}

const typeText = (el: HTMLTextAreaElement, text: string, at?: number): void => {
  let caret = at ?? el.selectionStart ?? el.value.length
  for (const char of text) {
    typeAt(el, char, caret)
    // The hook puts the caret back after a conversion; the next key lands where the field's caret is.
    caret = el.selectionStart ?? caret + char.length
  }
}

const backspaceAt = (el: HTMLTextAreaElement, at: number): void => {
  el.value = el.value.slice(0, at - 1) + el.value.slice(at)
  el.setSelectionRange(at - 1, at - 1)
  fireEvent.input(el, { inputType: 'deleteContentBackward' })
}

describe('review point 5: a caret in the middle of English text', () => {
  it('changes only the typed words and leaves the English before and after as it was', () => {
    const { el, unmount } = mount('the old english text')
    typeText(el, 'kal mera ', 4)
    expect(el.value).toBe(`the ${convertHindiSound('kal mera ')}old english text`)
    expect(el.value.startsWith('the ')).toBe(true)
    expect(el.value.endsWith('old english text')).toBe(true)
    unmount()
  })

  it('keeps the English after the caret through a Backspace inside the typed word', () => {
    const { el, unmount } = mount('the old english text')
    typeText(el, 'kalx', 4)
    backspaceAt(el, 8)
    typeText(el, ' mera ')
    expect(el.value).toBe(`the ${convertHindiSound('kal mera ')}old english text`)
    expect(el.value.endsWith('old english text')).toBe(true)
    unmount()
  })

  it('keeps the English when the caret moves away and comes back before the second word', () => {
    const { el, unmount } = mount('the old english text')
    typeText(el, 'kal ', 4)
    // The advocate clicks at the end of the field, then back after the converted word.
    const back = el.value.indexOf('old') // right after the converted word's space
    el.setSelectionRange(el.value.length, el.value.length)
    el.setSelectionRange(back, back)
    typeText(el, 'mera ', back)
    expect(el.value).toBe(`the ${convertHindiSound('kal mera ')}old english text`)
    expect(el.value.endsWith('old english text')).toBe(true)
    unmount()
  })

  it('keeps the English beside Devanagari that was already in the field', () => {
    const before = 'न्यायालय '
    const { el, unmount } = mount(`${before}old english text`)
    typeText(el, 'kal ', before.length)
    expect(el.value).toBe(`${before}${convertHindiSound('kal ')}old english text`)
    expect(el.value.endsWith('old english text')).toBe(true)
    unmount()
  })
})

describe('review point 7: an address typed live', () => {
  it('leaves an email address and the full stop after it as typed', () => {
    const { el, unmount } = mount('')
    typeText(el, 'advocate@example.com. ')
    expect(el.value).toBe('advocate@example.com. ')
    unmount()
  })

  it('leaves a web address as typed', () => {
    const { el, unmount } = mount('')
    typeText(el, 'www.example.com ')
    expect(el.value).toBe('www.example.com ')
    unmount()
  })
})
