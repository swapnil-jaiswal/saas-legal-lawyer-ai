// Round 8 faults: composed words, a letter corrected inside the word, undo from another place, a word typed beside
// old text, the app changing the field before leaving, and undo offered after the caret moved.
// Every string here is invented.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { convertHindiSound } from '@arzi/core/hindiSoundText'
import { createHindiSoundStore } from '../lib/hindiSoundStore'
import { useHindiSound } from './useHindiSound'

const AT = String.fromCharCode(64)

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

const typeText = (el: HTMLTextAreaElement, text: string, at?: number): void => {
  let caret = at ?? el.selectionStart ?? el.value.length
  for (const char of text) {
    typeAt(el, char, caret)
    caret = el.selectionStart ?? caret + char.length
  }
}

/** A whole word composed by a phone keyboard: compositionstart, the input with the word, compositionend. */
const compose = (el: HTMLTextAreaElement, text: string): void => {
  const at = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? at
  fireEvent.compositionStart(el)
  el.value = el.value.slice(0, at) + text + el.value.slice(end)
  el.setSelectionRange(at + text.length, at + text.length)
  fireEvent.input(el, { inputType: 'insertCompositionText', data: text, isComposing: true })
  fireEvent.compositionEnd(el, { data: text })
  fireEvent.input(el, { inputType: 'insertFromComposition', data: text })
}

describe('fault 1: words a phone keyboard composes', () => {
  it('converts each composed word at its space', () => {
    const { el, unmount } = mount('')
    compose(el, 'kal')
    typeAt(el, ' ')
    expect(el.value).toBe('कल ')
    compose(el, 'mera')
    typeAt(el, ' ')
    expect(el.value).toBe(`${convertHindiSound('kal ')}${convertHindiSound('mera ')}`)
    unmount()
  })

  it('converts a composed word when the advocate leaves the field', () => {
    const { el, unmount } = mount('')
    compose(el, 'kal')
    fireEvent.focusOut(el)
    expect(el.value).toBe('कल')
    unmount()
  })

  it('converts a composed word at Enter', () => {
    const { el, unmount } = mount('')
    compose(el, 'kal')
    typeAt(el, '\n')
    expect(el.value).toBe('कल\n')
    unmount()
  })
})

describe('fault 2: a letter corrected inside the word being typed', () => {
  it('still converts the whole word at the space', () => {
    const { el, unmount } = mount('')
    typeText(el, 'nyaylaya')
    typeAt(el, 'a', 4)
    const end = el.value.length
    el.setSelectionRange(end, end)
    typeAt(el, ' ', end)
    expect(el.value).toBe('न्यायालय ')
    unmount()
  })
})

describe('fault 3: undo after typing in another place', () => {
  it('restores the typed step and leaves old English alone on leaving', () => {
    const { el, unmount } = mount('he is on my ')
    typeText(el, 'mera')
    el.setSelectionRange(0, 0)
    el.value = 'kal ' + el.value
    el.setSelectionRange(4, 4)
    fireEvent.input(el, { inputType: 'insertText', data: 'kal ' })
    fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    fireEvent.focusOut(el)
    expect(el.value).toBe(`कल he is on my mera`)
    unmount()
  })
})

describe('fault 4: a word typed just before existing text', () => {
  it('stays as typed while the word is open and converts once ended', () => {
    const { el, unmount } = mount('old text')
    el.setSelectionRange(3, 3)
    typeText(el, ' nyayalaya')
    expect(el.value).toBe('old nyayalaya text')
    fireEvent.focusOut(el)
    expect(el.value).toBe(`old ${convertHindiSound('nyayalaya')} text`)
    unmount()
  })

  it('keeps an email address typed there whole', () => {
    const { el, unmount } = mount('old text')
    el.setSelectionRange(3, 3)
    typeText(el, ` ${'advocate'}${AT}example.com`)
    fireEvent.focusOut(el)
    expect(el.value).toBe(`old ${'advocate'}${AT}example.com text`)
    unmount()
  })
})

describe('fault 5: the app changed the field before the advocate left it', () => {
  it('leaves the app text alone', () => {
    const { el, unmount } = mount('')
    typeText(el, 'mera')
    el.value = 'some text here'
    fireEvent.focusOut(el)
    expect(el.value).toBe('some text here')
    unmount()
  })
})

describe('fault 7: undo offered after the caret moved', () => {
  it('does not undo the conversion when the caret is elsewhere', () => {
    const { el, unmount } = mount('')
    typeText(el, 'nyayalaya ')
    expect(el.value).toBe('न्यायालय ')
    el.setSelectionRange(0, 0)
    fireEvent.keyDown(el, { key: 'Backspace' })
    expect(el.value).toBe('न्यायालय ')
    unmount()
  })
})
