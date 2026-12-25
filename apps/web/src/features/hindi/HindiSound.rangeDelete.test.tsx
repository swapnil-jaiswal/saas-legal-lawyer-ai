// Deleting several letters of the word being typed keeps the rest of it a typed word.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiSoundStore } from '../../lib/hindiSoundStore'
import { useHindiSound } from '../../app/useHindiSound'

const input = (el: HTMLTextAreaElement, value: string, caret: number, inputType: string, data: string | null = null): void => {
  el.value = value
  el.setSelectionRange(caret, caret)
  fireEvent.input(el, { inputType, data })
}
const type = (el: HTMLTextAreaElement, text: string): void => {
  for (const char of text) {
    const at = el.selectionStart
    input(el, el.value.slice(0, at) + char + el.value.slice(at), at + 1, 'insertText', char)
  }
}

describe('a selection deleted inside the word being typed', () => {
  it.each(['deleteContentBackward', 'deleteContentForward', 'deleteByCut'])('%s', (inputType) => {
    const hook = renderHook(() => useHindiSound(createHindiSoundStore({ getItem: () => null, setItem: () => {} })))
    act(() => hook.result.current.setOn(true))
    const el = document.createElement('textarea')
    document.body.appendChild(el)
    el.focus()
    type(el, 'xxkal')
    input(el, el.value.slice(2), 0, inputType)
    el.setSelectionRange(3, 3)
    type(el, ' ')
    expect(el.value).toBe('कल ')
    el.remove()
    hook.unmount()
  })
})
