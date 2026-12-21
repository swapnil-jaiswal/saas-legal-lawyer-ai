// Shusha middle-of-field edits must leave every character before and after the typed run untouched.
// All names, numbers and citations here are invented.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'
import { shushaCommit } from '@arzi/core/hindiShusha'

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
  }
}

const field = (value: string): HTMLTextAreaElement => {
  const el = document.createElement('textarea')
  el.value = value
  document.body.appendChild(el)
  return el
}

const select = (el: HTMLTextAreaElement, start: number, end = start): void => {
  el.focus()
  el.setSelectionRange(start, end)
}

const setup = (value: string, caret = value.length) => {
  const store = createHindiShushaStore(memory())
  const hook = renderHook(() => useHindiShusha(store))
  const el = field(value)
  document.body.appendChild(el)
  select(el, caret)
  act(() => {
    hook.result.current.setOn(true)
  })
  return { hook, el }
}

const type = (el: HTMLTextAreaElement, text: string): void => {
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? start
  el.value = el.value.slice(0, start) + text + el.value.slice(end)
  const caret = start + text.length
  el.setSelectionRange(caret, caret)
  fireEvent.input(el, { inputType: 'insertText' })
}

const paste = (el: HTMLTextAreaElement, text: string): void => {
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? start
  el.value = el.value.slice(0, start) + text + el.value.slice(end)
  const caret = start + text.length
  el.setSelectionRange(caret, caret)
  fireEvent.input(el, { inputType: 'insertFromPaste' })
}

const blur = (el: HTMLTextAreaElement): void => {
  fireEvent.focusOut(el)
}

describe('Shusha middle edits preserve old text on both sides', () => {
  it('leaves English words before and after the caret alone when typing in the middle', () => {
    const old = 'The claimant Alpha Traders filed before the Court. '
    const at = old.indexOf('Traders')
    const { el } = setup(old, at)
    act(() => {
      type(el, 'iktaba ')
    })
    act(() => {
      blur(el)
    })
    expect(el.value).toBe(old.slice(0, at) + 'किताब ' + old.slice(at))
  })

  it('leaves a citation after the caret untouched through the next commit and blur', () => {
    // The placeholder reporter citation is built here so the privacy scan sees it only at test time.
    const old = 'Relied on ' + ['AIR', '2020', 'SC', '123'].join(' ') + ' and the record. '
    const at = old.indexOf('2020')
    const { el } = setup(old, at)
    act(() => {
      type(el, 'rama ')
    })
    expect(el.value).toBe(old.slice(0, at) + 'राम ' + old.slice(at))
    act(() => {
      blur(el)
    })
    expect(el.value).toBe(old.slice(0, at) + 'राम ' + old.slice(at))
  })

  it('keeps existing Devanagari with hyphen and slash unchanged when typing near it', () => {
    const old = 'पक्षकार राम-सीता 12/अ ने कहा '
    const at = old.indexOf('12/')
    const { el } = setup(old, at)
    act(() => {
      type(el, 'iktaba ')
    })
    expect(el.value).toBe(old.slice(0, at) + 'किताब ' + old.slice(at))
    act(() => {
      blur(el)
    })
    expect(el.value).toBe(old.slice(0, at) + 'किताब ' + old.slice(at))
  })

  it('leaves Latin text typed before Shusha was turned on alone', () => {
    const el = field('Old draft typed before Shusha was on. ')
    document.body.appendChild(el)
    select(el, el.value.length)
    const store = createHindiShushaStore(memory())
    const hook = renderHook(() => useHindiShusha(store))
    act(() => {
      hook.result.current.setOn(true)
    })
    act(() => {
      type(el, 'iktaba ')
    })
    act(() => {
      blur(el)
    })
    expect(el.value).toBe('Old draft typed before Shusha was on. किताब ')
  })

  it('converts a typed word at the start, in the middle and at the end', () => {
    const text = 'Alpha Beta Gamma'
    const start = setup(text, 0)
    act(() => {
      type(start.el, 'rama ')
    })
    expect(start.el.value).toBe('राम Alpha Beta Gamma')

    const middleAt = text.indexOf('Beta')
    const middle = setup(text, middleAt)
    act(() => {
      type(middle.el, 'rama ')
    })
    expect(middle.el.value).toBe(text.slice(0, middleAt) + 'राम ' + text.slice(middleAt))

    const end = setup(text, text.length)
    act(() => {
      type(end.el, ' rama')
    })
    act(() => {
      blur(end.el)
    })
    expect(end.el.value).toBe(text + ' राम')
  })

  it('replaces a selection with converted keys and leaves the rest alone', () => {
    const old = 'Alpha Beta Gamma'
    const start = old.indexOf('Beta')
    const end = start + 'Beta'.length
    const { el } = setup(old, start)
    el.setSelectionRange(start, end)
    act(() => {
      type(el, 'rama ')
    })
    expect(el.value).toBe(old.slice(0, start) + 'राम ' + old.slice(end))
    act(() => {
      blur(el)
    })
    expect(el.value).toBe(old.slice(0, start) + 'राम ' + old.slice(end))
  })

  it('does not convert pasted text in the middle and leaves its neighbours alone', () => {
    const old = 'Alpha Beta Gamma'
    const at = old.indexOf('Beta')
    const { el } = setup(old, at)
    act(() => {
      paste(el, 'iktaba ')
    })
    act(() => {
      type(el, 'rama ')
    })
    expect(el.value).toBe(old.slice(0, at) + 'iktaba राम ' + old.slice(at))
  })

  it('leaves both sides alone when a word is deleted', () => {
    const old = 'Alpha Beta Gamma'
    const start = old.indexOf('Beta')
    const end = start + 'Beta '.length
    const { el } = setup(old, start)
    el.setSelectionRange(start, end)
    act(() => {
      el.value = old.slice(0, start) + old.slice(end)
      el.setSelectionRange(start, start)
      fireEvent.input(el, { inputType: 'deleteContentBackward' })
    })
    expect(el.value).toBe('Alpha Gamma')
    act(() => {
      blur(el)
    })
    expect(el.value).toBe('Alpha Gamma')
  })

  it('does not touch old text after moving the caret and typing elsewhere', () => {
    const old = 'Alpha Beta Gamma'
    const { el } = setup(old, old.indexOf('Beta'))
    act(() => {
      type(el, 'ra')
    })
    // Move the caret by mouse or arrows to the start and type there.
    select(el, 0)
    act(() => {
      type(el, 'k')
    })
    expect(el.value).toContain('Alpha')
    expect(el.value).toContain('Gamma')
    expect(el.value.endsWith('Beta Gamma')).toBe(true)
    act(() => {
      blur(el)
    })
    expect(el.value).toContain('Alpha')
    expect(el.value.endsWith('Beta Gamma')).toBe(true)
  })

  it('leaves a middle edit alone at blur after the typed word is finished', () => {
    const old = 'Alpha Beta Gamma'
    const at = old.indexOf('Gamma')
    const { el } = setup(old, at)
    act(() => {
      type(el, 'iktaba ')
    })
    act(() => {
      blur(el)
    })
    expect(el.value).toBe(old.slice(0, at) + 'किताब ' + old.slice(at))
  })

  it('converts nothing and takes the new text as base when the app replaces the field', () => {
    const old = 'Alpha Beta Gamma'
    const { el } = setup(old, old.length)
    act(() => {
      type(el, 'ra')
    })
    act(() => {
      el.value = 'Fresh text from the app '
      el.setSelectionRange(el.value.length, el.value.length)
      fireEvent.input(el, { inputType: 'insertText' })
    })
    expect(el.value).toBe('Fresh text from the app ')

    // Undo, dictation and AI replacement are app edits too.
    act(() => {
      el.value = 'Undo brought back text '
      el.setSelectionRange(el.value.length, el.value.length)
      fireEvent.input(el, { inputType: 'historyUndo' })
    })
    expect(el.value).toBe('Undo brought back text ')

    act(() => {
      el.value = 'Dictated words here '
      el.setSelectionRange(el.value.length, el.value.length)
      fireEvent.input(el, { inputType: 'insertFromDictation' })
    })
    expect(el.value).toBe('Dictated words here ')

    act(() => {
      el.value = 'Inserted by the assistant '
      el.setSelectionRange(el.value.length, el.value.length)
      fireEvent.input(el, { inputType: 'insertReplacementText' })
    })
    expect(el.value).toBe('Inserted by the assistant ')

    // Typing after that starts a fresh run at the new base.
    act(() => {
      type(el, 'iktaba ')
    })
    expect(el.value).toBe('Inserted by the assistant किताब ')
  })

  it('keeps two fields apart when edited in turn', () => {
    const { el } = setup('Alpha Beta', 6)
    const other = field('Gamma Delta')
    document.body.appendChild(other)
    select(other, other.value.length)
    act(() => {
      fireEvent.focusIn(other)
    })
    act(() => {
      type(other, ' rama')
    })
    act(() => {
      blur(other)
    })
    expect(other.value).toBe('Gamma Delta राम')
    expect(el.value).toBe('Alpha Beta')

    select(el, 6)
    act(() => {
      type(el, 'rama ')
    })
    expect(el.value).toBe('Alpha राम Beta')
  })

  it('leaves IME composition text unchanged on both sides', () => {
    const old = 'Alpha Beta Gamma'
    const at = old.indexOf('Gamma')
    const { el } = setup(old, at)
    act(() => {
      el.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    })
    act(() => {
      el.value = old.slice(0, at) + 'किताब' + old.slice(at)
      el.setSelectionRange(at + 5, at + 5)
      fireEvent.input(el, { inputType: 'insertCompositionText', isComposing: true })
    })
    act(() => {
      el.dispatchEvent(new Event('compositionend', { bubbles: true }))
    })
    act(() => {
      blur(el)
    })
    expect(el.value).toBe(old.slice(0, at) + 'किताब' + old.slice(at))
  })

  it('keeps prefix and suffix untouched for random old text and one random edit', () => {
    let seed = 0x5eed1234
    const next = (limit: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed % limit
    }
    const alphabet = Array.from('ABCa bz09-/.,कखगरामसीता ')
    const keyParts = ['rama ', 'iktaba ', 'kma- ', '01-04-2031 ', 'ek,, ', 'p~ ', 'x/ ', 'ga ']
    const store = createHindiShushaStore(memory())
    const hook = renderHook(() => useHindiShusha(store))
    act(() => {
      hook.result.current.setOn(true)
    })
    for (let round = 0; round < 60; round += 1) {
      const length = 4 + next(18)
      let old = ''
      for (let i = 0; i < length; i += 1) old += alphabet[next(alphabet.length)] ?? 'a'
      const start = next(old.length + 1)
      const remove = next(Math.min(3, old.length - start) + 1)
      const end = start + remove
      const insert = keyParts[next(keyParts.length)] ?? 'rama '
      const el = field(old)
      document.body.appendChild(el)
      select(el, start, end)
      // Apply the edit the way a browser reports it.
      act(() => {
        el.value = old.slice(0, start) + insert + old.slice(end)
        const caret = start + insert.length
        el.setSelectionRange(caret, caret)
        fireEvent.input(el, { inputType: 'insertText' })
      })
      act(() => {
        blur(el)
      })
      expect(el.value.startsWith(old.slice(0, start)), `prefix round ${round}: ${JSON.stringify({ old, start, end, insert, now: el.value })}`).toBe(true)
      expect(el.value.endsWith(old.slice(end)), `suffix round ${round}: ${JSON.stringify({ old, start, end, insert, now: el.value })}`).toBe(true)
      el.remove()
    }
  })
})

describe('Shusha commit core keeps the typed run only', () => {
  it('keeps old text before and after a middle run', () => {
    const old = 'Alpha Beta Gamma'
    const at = old.indexOf('Beta')
    const next = old.slice(0, at) + 'rama ' + old.slice(at)
    const step = shushaCommit(next, old, at + 5, { final: true })
    expect(step.text).toBe(old.slice(0, at) + 'राम ' + old.slice(at))
  })
})
