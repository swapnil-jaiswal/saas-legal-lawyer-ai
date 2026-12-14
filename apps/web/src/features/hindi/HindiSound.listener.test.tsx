// Piece S4B-3's plumbing (the one listener) tested again for piece S4B-FIN, which changed what one typing step
// converts: the words the advocate has ended, never the word the caret still touches.
//
// The scheme of a word is core work (packages/core/src/hindiSoundText.ts) and is used here as it really is, so this
// file says what an advocate sees. Only hindiSoundEdit — the whole-field conversion the switch's button asks for — is
// replaced by a stand-in, so that a caret the field could never give back, and a conversion that throws, can be tried.
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useState } from 'react'
import type { ChangeEvent, ReactElement } from 'react'
import { createHindiSoundStore } from '../../lib/hindiSoundStore'
import { useHindiSound } from '../../app/useHindiSound'

vi.mock('@arzi/core/hindiSoundText', async (importOriginal) => {
  const real = await importOriginal<typeof import('@arzi/core/hindiSoundText')>()
  return {
    ...real,
    hindiSoundEdit: (text: string, caret: number) => {
      if (text.includes('[[BOOM]]')) throw new Error('a conversion that fails')
      // Two stand-in carets that a real conversion should never give, to prove the nearer end is chosen instead.
      if (text.includes('[[FAR]]')) return { text: text.toUpperCase(), caret: 999 }
      if (text.includes('[[NEAR]]')) return { text: text.toUpperCase(), caret: -5 }
      return { text: text.toUpperCase(), caret }
    },
  }
})

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

const field = (value: string, markup?: (el: HTMLTextAreaElement) => void): HTMLTextAreaElement => {
  const el = document.createElement('textarea')
  el.value = value
  markup?.(el)
  document.body.appendChild(el)
  return el
}

/** A field the advocate clicked into: the switch reads its text as what stood there before this typing. */
const typingField = (value = ''): HTMLTextAreaElement => {
  const el = field(value)
  el.focus()
  return el
}

/** One key press of the advocate's: the field takes the character, then the browser says the field changed. */
const type = (el: HTMLTextAreaElement, char: string, inputType = 'insertText'): void => {
  el.value += char
  el.setSelectionRange(el.value.length, el.value.length)
  fireEvent.input(el, { inputType })
}

const switchedOn = () => {
  const hook = renderHook(() => useHindiSound(createHindiSoundStore(memory())))
  act(() => {
    hook.result.current.setOn(true)
  })
  return hook
}

describe('a typing step of the one listener', () => {
  it('leaves the word being typed as it is, and converts it at the space, with one input event', () => {
    const hook = switchedOn()
    const el = typingField()
    const heard = vi.fn()
    el.addEventListener('input', heard)

    let text = ''
    for (const char of 'nyayalaya') {
      text += char
      type(el, char)
      expect(el.value).toBe(text)
    }
    // Nothing was converted yet, so the hook sent no event of its own.
    expect(heard).toHaveBeenCalledTimes(9)

    type(el, ' ')
    expect(el.value).toBe('न्यायालय ')
    // The space the advocate typed, then the one event the hook sends: no third pass of its own event.
    expect(heard).toHaveBeenCalledTimes(11)
    expect(el.selectionStart).toBe(9)

    // A step that changes nothing writes nothing and sends nothing.
    fireEvent.input(el, { inputType: 'insertText' })
    expect(heard).toHaveBeenCalledTimes(12)
    hook.unmount()
  })

  it('keeps English that stood in the field before the switch was turned on', () => {
    const hook = switchedOn()
    const el = typingField('IPC Section 106 ')
    const before = el.value
    for (const char of 'nyayalaya ') type(el, char)
    expect(el.value).toBe(`${before}न्यायालय `)
    expect(el.value.startsWith(before)).toBe(true)
    hook.unmount()
  })

  it('never converts a pasted text, and converts it when the advocate asks with the switch', () => {
    const hook = switchedOn()
    const el = typingField()
    const pasted = 'nyayalaya kal '
    el.value = pasted
    el.setSelectionRange(pasted.length, pasted.length)
    fireEvent.input(el, { inputType: 'insertFromPaste' })
    expect(el.value).toBe(pasted)

    // The words typed after the paste are converted on their own.
    for (const char of 'ghar ') type(el, char)
    expect(el.value).toBe(`${pasted}घर `)

    // The button of the switch asks for the whole field.
    const el2 = typingField()
    el2.value = pasted
    el2.setSelectionRange(pasted.length, pasted.length)
    fireEvent.input(el2, { inputType: 'insertFromPaste' })
    expect(hook.result.current.convertLastField()).toBe(true)
    // The whole field went through hindiSoundEdit, which is the stand-in here (it upper-cases the text).
    expect(el2.value).toBe('NYAYALAYA KAL ')
    hook.unmount()
  })

  it('takes one conversion back with Ctrl+Z, and one with Backspace', () => {
    const hook = switchedOn()
    const el = typingField()
    for (const char of 'nyayalaya ') type(el, char)
    expect(el.value).toBe('न्यायालय ')

    fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    expect(el.value).toBe('nyayalaya ')
    // The letters are back, so the advocate's next typing step converts them again.
    fireEvent.input(el, { inputType: 'insertText' })
    expect(el.value).toBe('न्यायालय ')

    fireEvent.keyDown(el, { key: 'Backspace' })
    expect(el.value).toBe('nyayalaya ')

    // One press only: a second Backspace has no conversion straight before it, so it deletes as usual (nothing is
    // deleted by a bare key event; what matters is that it does not convert or restore anything).
    fireEvent.keyDown(el, { key: 'Backspace' })
    expect(el.value).toBe('nyayalaya ')
    hook.unmount()
  })

  it('converts the last word when the field is left', () => {
    const hook = switchedOn()
    const el = typingField()
    for (const char of 'nyayalaya kal') type(el, char)
    expect(el.value).toBe('न्यायालय kal')
    fireEvent.focusOut(el)
    expect(el.value).toBe('न्यायालय कल')
    hook.unmount()
  })

  it('leaves a composition of another input method alone from start to end', () => {
    const hook = switchedOn()
    const el = typingField()
    for (const char of 'kal ') type(el, char, 'insertCompositionText')
    expect(el.value).toBe('kal ')

    fireEvent.compositionStart(el)
    type(el, 'ghar', 'insertCompositionText')
    expect(el.value).toBe('kal ghar')
    fireEvent.compositionEnd(el)
    // The last event of a composition is still the other input method's text.
    fireEvent.input(el, { inputType: 'insertFromComposition' })
    expect(el.value).toBe('kal ghar')

    // The next plain typing step is the advocate's own, and converts the words.
    type(el, ' ')
    expect(el.value).toBe('कल घर ')
    hook.unmount()
  })

  it('skips an event that says a composition is open, even without a compositionstart', () => {
    const hook = switchedOn()
    const el = typingField()
    el.value = 'kal '
    fireEvent.input(el, { isComposing: true })
    expect(el.value).toBe('kal ')
    hook.unmount()
  })

  it('is quiet while the switch is off, and after it is unmounted', () => {
    const store = createHindiSoundStore(memory())
    const hook = renderHook(() => useHindiSound(store))
    const el = typingField()
    for (const char of 'kal') type(el, char)
    expect(el.value).toBe('kal')

    act(() => {
      hook.result.current.setOn(true)
    })
    // The word that stood in the field before the switch was on is never changed, even by the space that follows it.
    type(el, ' ')
    expect(el.value).toBe('kal ')
    // The words typed after the switch are this switch's own.
    for (const char of 'ghar ') type(el, char)
    expect(el.value).toBe('kal घर ')

    hook.unmount()
    const other = typingField()
    for (const char of 'kal ') type(other, char)
    expect(other.value).toBe('kal ')
  })
})

describe('the fields the listener never touches', () => {
  it('keeps the text of every field that is not a plain textarea', () => {
    const hook = switchedOn()
    const off = typingField()
    off.setAttribute('data-hindi-sound', 'off')
    const disabled = field('')
    disabled.disabled = true
    const readOnly = field('')
    readOnly.readOnly = true
    const typedPassword = typingField()
    typedPassword.setAttribute('type', 'password')
    const typedSearch = typingField()
    typedSearch.setAttribute('type', 'search')
    const input = document.createElement('input')
    document.body.appendChild(input)
    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    document.body.appendChild(editable)

    for (const el of [off, typedPassword, typedSearch]) {
      for (const char of 'kal ') type(el, char)
      expect(el.value, el.getAttribute('type') ?? 'textarea').toBe('kal ')
    }
    for (const el of [disabled, readOnly]) {
      el.value = 'kal '
      fireEvent.input(el)
      expect(el.value).toBe('kal ')
    }
    input.value = 'kal '
    fireEvent.input(input)
    expect(input.value).toBe('kal ')
    expect(editable.textContent).toBe('')

    // The hook says the same when it is called directly, so a caller cannot get round the guards.
    hook.result.current.convertField(input as unknown as HTMLTextAreaElement)
    expect(input.value).toBe('kal ')
    hook.unmount()
  })

  it('puts the caret the whole-field conversion asked for back in the field', () => {
    const hook = switchedOn()
    const el = field('kal kal')
    el.focus()
    el.setSelectionRange(5, 5)
    hook.result.current.convertField(el)
    expect(el.value).toBe('KAL KAL')
    expect(el.selectionStart).toBe(5)
    expect(el.selectionEnd).toBe(5)
    hook.unmount()
  })

  it('brings a caret that comes back outside the text to the nearer end', () => {
    const hook = switchedOn()
    const far = field('[[FAR]] kal')
    hook.result.current.convertField(far)
    expect(far.value).toBe('[[FAR]] KAL')
    expect(far.selectionStart).toBe(far.value.length)

    const near = field('[[NEAR]] kal')
    hook.result.current.convertField(near)
    expect(near.value).toBe('[[NEAR]] KAL')
    expect(near.selectionStart).toBe(0)
    hook.unmount()
  })

  it('never throws when the conversion itself throws', () => {
    const hook = switchedOn()
    const el = field('[[BOOM]] kal')
    const heard = vi.fn()
    el.addEventListener('input', heard)
    expect(() => hook.result.current.convertField(el)).not.toThrow()
    expect(el.value).toBe('[[BOOM]] kal')
    expect(heard).not.toHaveBeenCalled()
    hook.unmount()
  })
})

describe('a controlled field above the hook', () => {
  it('takes the converted text through its own state, not through the value it is typed into', () => {
    let seen: string[] = []
    const Box = (): ReactElement => {
      const [value, setValue] = useState('')
      const onChange = (event: ChangeEvent<HTMLTextAreaElement>): void => {
        seen = [...seen, event.target.value]
        setValue(event.target.value)
      }
      return <textarea aria-label="draft body" value={value} onChange={onChange} />
    }
    const store = createHindiSoundStore(memory())
    const hook = renderHook(() => useHindiSound(store))
    act(() => {
      hook.result.current.setOn(true)
    })
    render(<Box />)
    const box = screen.getByLabelText('draft body')
    box.focus()
    for (const char of 'kal ') {
      const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
      native?.call(box, `${(box as HTMLTextAreaElement).value}${char}`)
      fireEvent.input(box, { inputType: 'insertText' })
    }
    expect(box).toHaveValue('कल ')
    expect(seen.at(-1)).toBe('कल ')
    hook.unmount()
  })
})
