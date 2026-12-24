// Round 6 faults: only the word just typed ever changes, addresses stay whole, a typed run starts beside old text.
// Every string here is invented.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { convertHindiSound } from '@arzi/core/hindiSoundText'
import { createHindiSoundStore } from '../lib/hindiSoundStore'
import { useHindiSound } from './useHindiSound'

// The addresses are put together here, so no whole address stands in the file.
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

/** One key typed at the caret, with event.data as a browser sends it. */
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

const backspaceAt = (el: HTMLTextAreaElement, at: number): void => {
  el.value = el.value.slice(0, at - 1) + el.value.slice(at)
  el.setSelectionRange(at - 1, at - 1)
  fireEvent.input(el, { inputType: 'deleteContentBackward' })
}

describe('H1: old text is never rewritten when typing in two places', () => {
  it('keeps old English through typing at the end, a Backspace, then typing after "the "', () => {
    const { el, unmount } = mount('the old english text')
    typeText(el, ' kalx')
    backspaceAt(el, el.value.length)
    expect(el.value).toBe('the old english text kal')
    typeText(el, 'mera ', 4)
    expect(el.value).toBe(`the ${convertHindiSound('mera ')}old english text kal`)
    unmount()
  })

  it('keeps old English when earlier keys ended nothing (space, Enter, digits, a capital word)', () => {
    const { el, unmount } = mount('the old english text')
    typeText(el, ' ')
    typeAt(el, '\n')
    typeText(el, ' 12 ')
    typeText(el, ' Ram ')
    typeText(el, 'kal ', 4)
    expect(el.value).toBe(`the ${convertHindiSound('kal ')}old english text \n 12  Ram `)
    unmount()
  })
})

describe('M1: a typed word that starts like the text it meets', () => {
  it('converts "mera " typed before "main" and leaves "main" alone', () => {
    const { el, unmount } = mount('main')
    typeText(el, 'mera ', 0)
    expect(el.value).toBe(`${convertHindiSound('mera ')}main`)
    unmount()
  })

  it('converts "mera " typed before "me and" and leaves "me and" alone', () => {
    const { el, unmount } = mount('me and')
    typeText(el, 'mera ', 0)
    expect(el.value).toBe(`${convertHindiSound('mera ')}me and`)
    unmount()
  })

  it('converts a word typed over a selected whole field', () => {
    const { el, unmount } = mount('the old english text')
    el.setSelectionRange(0, el.value.length)
    // The browser's first key replaces the whole selection.
    el.value = 't'
    el.setSelectionRange(1, 1)
    fireEvent.input(el, { inputType: 'insertText', data: 't' })
    typeText(el, 'um ', 1)
    expect(el.value).toBe(convertHindiSound('tum '))
    unmount()
  })
})

describe('M2: addresses with a dot or a hyphen stay whole', () => {
  it('keeps ram.kumar' + AT + 'example.com as typed', () => {
    const { el, unmount } = mount()
    typeText(el, 'ram.kumar' + AT + 'example.com ')
    expect(el.value).toBe('ram.kumar' + AT + 'example.com ')
    unmount()
  })

  it('keeps adv-ram' + AT + 'example.com as typed', () => {
    const { el, unmount } = mount()
    typeText(el, 'adv-ram' + AT + 'example.com ')
    expect(el.value).toBe('adv-ram' + AT + 'example.com ')
    unmount()
  })

  it('keeps a bare domain example.com as typed', () => {
    const { el, unmount } = mount()
    typeText(el, 'example.com ')
    expect(el.value).toBe('example.com ')
    unmount()
  })
})

describe('one event with a whole word, as a phone sends it', () => {
  it('converts the whole word from event.data', () => {
    const { el, unmount } = mount('')
    el.value = 'kal ghar '
    el.setSelectionRange(el.value.length, el.value.length)
    fireEvent.input(el, { inputType: 'insertText', data: 'kal ghar ' })
    expect(el.value).toBe(`${convertHindiSound('kal ghar ')}`)
    unmount()
  })
})
