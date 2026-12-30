// A paste, a drop or a replacement at another place while a Shusha word is still pending converts that word first.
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

const insertAt = (el: HTMLTextAreaElement, start: number, text: string, inputType: string, announced = false): void => {
  act(() => {
    el.setSelectionRange(start, start)
    if (announced) el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType }))
    el.value = el.value.slice(0, start) + text + el.value.slice(start)
    el.setSelectionRange(start + text.length, start + text.length)
    fireEvent.input(el, { inputType })
  })
}

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('a pending Shusha word when text arrives at another place', () => {
  it.each(['insertFromPaste', 'insertFromDrop', 'insertReplacementText'])(
    'is converted first when %s puts text before it, and the caret stays after the new text',
    (inputType) => {
      const el = setup('Alpha Beta')
      type(el, 'iktaba')
      insertAt(el, 0, 'zz ', inputType, true)
      expect(el.value).toBe('zz Alpha Betaकिताब')
      expect(el.selectionStart).toBe(3)
      act(() => {
        fireEvent.blur(el)
      })
      expect(el.value).toBe('zz Alpha Betaकिताब')
    },
  )

  it('is converted first when text is pasted after it, with the caret after the pasted text', () => {
    const el = setup('Alpha Beta')
    type(el, 'iktaba')
    insertAt(el, el.value.length, 'zz ', 'insertFromPaste', true)
    expect(el.value).toBe('Alpha Betaकिताबzz ')
    expect(el.selectionStart).toBe('Alpha Betaकिताबzz '.length)
  })

  it('keeps its present behaviour when the paste falls on the pending word itself', () => {
    const el = setup('Alpha Beta')
    type(el, 'iktaba')
    act(() => {
      el.setSelectionRange(10, 16)
      el.value = 'Alpha Beta' + 'zz '
      el.setSelectionRange(13, 13)
      fireEvent.input(el, { inputType: 'insertFromPaste' })
    })
    expect(el.value).toBe('Alpha Betazz ')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('Alpha Betazz ')
  })

  it.each(['insertFromPaste', 'insertFromDrop', 'insertReplacementText'])(
    'keeps the pending word waiting when %s replaces a selection before it',
    (inputType) => {
      const el = setup('Alpha Beta ')
      type(el, 'kml')
      act(() => {
        el.setSelectionRange(6, 10)
        el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType }))
        el.value = 'Alpha GAMMA kml'
        // A drop leaves the dropped text selected; the caret alone is at its end.
        if (inputType === 'insertFromDrop') el.setSelectionRange(6, 11)
        else el.setSelectionRange(11, 11)
        fireEvent.input(el, { inputType })
      })
      expect(el.value).toBe('Alpha GAMMA कम्ल्')
      act(() => {
        el.setSelectionRange(el.value.length, el.value.length)
      })
      type(el, ' ')
      expect(el.value).toBe('Alpha GAMMA कम्ल् ')
    },
  )

  it.each([
    ['insertFromPaste over the word', 'insertFromPaste', 6, 9],
    ['insertFromDrop over the word', 'insertFromDrop', 6, 9],
    ['insertFromPaste over the whole box', 'insertFromPaste', 0, 9],
  ])(
    'keeps the letters as pasted when %s puts the same letters back',
    (_label, inputType, from, to) => {
      const el = setup('Alpha ')
      type(el, 'kml')
      act(() => {
        el.setSelectionRange(from, to)
        el.value = 'Alpha kml'
        if (inputType !== 'insertFromDrop') el.setSelectionRange(9, 9)
        fireEvent.input(el, { inputType })
      })
      expect(el.value).toBe('Alpha kml')
      act(() => {
        el.setSelectionRange(9, 9)
      })
      type(el, ' ')
      expect(el.value).toBe('Alpha kml ')
      act(() => {
        fireEvent.blur(el)
      })
      expect(el.value).toBe('Alpha kml ')
    },
  )

  // The browser tells the selection as it stood before the change on beforeinput: a paste, drop or replacement over
  // any letter of the waiting word ends the waiting there, wherever the caret stands afterwards.
  const replaceSelection = (
    el: HTMLTextAreaElement,
    from: number,
    to: number,
    text: string,
    inputType: string,
  ): void => {
    act(() => {
      el.setSelectionRange(from, to)
      el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType }))
      el.value = el.value.slice(0, from) + text + el.value.slice(to)
      // A drop leaves the dropped text selected; the caret alone is at its end.
      if (inputType === 'insertFromDrop') el.setSelectionRange(from, from + text.length)
      else el.setSelectionRange(from + text.length, from + text.length)
      fireEvent.input(el, { inputType })
    })
  }

  it.each([
    ['insertFromPaste', 'kml '],
    ['insertFromDrop', 'kml '],
    ['insertReplacementText', 'kml '],
  ])(
    'keeps the letters as pasted when %s replaces a selection running past the waiting word',
    (inputType, text) => {
      const el = setup('Alpha  Beta')
      el.setSelectionRange(6, 6)
      type(el, 'kml')
      expect(el.value).toBe('Alpha kml Beta')
      replaceSelection(el, 6, 10, text, inputType)
      expect(el.value).toBe('Alpha kml Beta')
      act(() => {
        el.setSelectionRange(10, 10)
      })
      type(el, ' ')
      expect(el.value).toBe('Alpha kml  Beta')
      act(() => {
        fireEvent.blur(el)
      })
      expect(el.value).toBe('Alpha kml  Beta')
    },
  )

  it.each(['insertFromPaste', 'insertFromDrop'])(
    'keeps the letters as pasted when %s replaces a selection from the middle of the word to its far side',
    (inputType) => {
      const el = setup('Alpha  Beta')
      el.setSelectionRange(6, 6)
      type(el, 'kml')
      replaceSelection(el, 7, 14, 'ml Beta', inputType)
      expect(el.value).toBe('Alpha kml Beta')
      act(() => {
        el.setSelectionRange(14, 14)
      })
      type(el, ' ')
      expect(el.value).toBe('Alpha kml Beta ')
    },
  )

  it.each(['insertFromPaste', 'insertFromDrop'])(
    'keeps the letters as pasted when %s replaces the whole waiting word alone',
    (inputType) => {
      const el = setup('Alpha  Beta')
      el.setSelectionRange(6, 6)
      type(el, 'kml')
      replaceSelection(el, 6, 9, 'kml', inputType)
      expect(el.value).toBe('Alpha kml Beta')
      act(() => {
        el.setSelectionRange(9, 9)
      })
      type(el, ' ')
      expect(el.value).toBe('Alpha kml  Beta')
    },
  )

  it('keeps the letters as pasted when a paste replaces a selection that starts before the word', () => {
    const el = setup('Alpha  Beta')
    el.setSelectionRange(6, 6)
    type(el, 'kml')
    replaceSelection(el, 0, 10, 'Alpha kml ', 'insertFromPaste')
    expect(el.value).toBe('Alpha kml Beta')
    act(() => {
      el.setSelectionRange(10, 10)
    })
    type(el, ' ')
    expect(el.value).toBe('Alpha kml  Beta')
  })

  // Without a beforeinput the browser tells no selection: what the paste, drop or replacement replaced cannot be
  // known, so the waiting word ends there unconverted, as it did before overlapping pastes were converted.
  const replaceUnannounced = (
    el: HTMLTextAreaElement,
    from: number,
    to: number,
    text: string,
    inputType: string,
  ): void => {
    act(() => {
      el.setSelectionRange(from, to)
      el.value = el.value.slice(0, from) + text + el.value.slice(to)
      // A drop leaves the dropped text selected; the caret alone is at its end.
      if (inputType === 'insertFromDrop') el.setSelectionRange(from, from + text.length)
      else el.setSelectionRange(from + text.length, from + text.length)
      fireEvent.input(el, { inputType })
    })
  }

  it.each([
    ['insertFromPaste', 6, 10, 'kml '],
    ['insertFromDrop', 6, 10, 'kml '],
    ['insertReplacementText', 6, 10, 'kml '],
    ['insertFromPaste', 7, 14, 'ml Beta'],
    ['insertFromDrop', 7, 14, 'ml Beta'],
    ['insertReplacementText', 7, 14, 'ml Beta'],
  ])(
    'leaves pasted letters Latin when %s puts the same text back over an unknown selection',
    (inputType, from, to, text) => {
      const el = setup('Alpha  Beta')
      el.setSelectionRange(6, 6)
      type(el, 'kml')
      expect(el.value).toBe('Alpha kml Beta')
      replaceUnannounced(el, from, to, text, inputType)
      expect(el.value).toBe('Alpha kml Beta')
      act(() => {
        el.setSelectionRange(10, 10)
      })
      type(el, ' ')
      expect(el.value).toBe('Alpha kml  Beta')
      act(() => {
        fireEvent.blur(el)
      })
      expect(el.value).toBe('Alpha kml  Beta')
    },
  )

  it.each(['insertFromPaste', 'insertFromDrop', 'insertReplacementText'])(
    'leaves pasted letters Latin when %s puts back a longer text over an unknown selection',
    (inputType) => {
      const el = setup('Alpha  Beta')
      el.setSelectionRange(6, 6)
      type(el, 'kml')
      expect(el.value).toBe('Alpha kml Beta')
      replaceUnannounced(el, 4, 10, 'a kml x', inputType)
      expect(el.value).toBe('Alpha kml xBeta')
      act(() => {
        el.setSelectionRange(11, 11)
      })
      type(el, ' ')
      expect(el.value).toBe('Alpha kml x Beta')
      act(() => {
        fireEvent.blur(el)
      })
      expect(el.value).toBe('Alpha kml x Beta')
    },
  )

  it.each(['insertFromPaste', 'insertFromDrop'])(
    'leaves pasted letters Latin when %s ends exactly at the waiting word end',
    (inputType) => {
      const el = setup('Alpha  Beta')
      el.setSelectionRange(6, 6)
      type(el, 'kml')
      expect(el.value).toBe('Alpha kml Beta')
      replaceUnannounced(el, 4, 9, 'a kml ', inputType)
      expect(el.value).toBe('Alpha kml  Beta')
      act(() => {
        fireEvent.blur(el)
      })
      expect(el.value).toBe('Alpha kml  Beta')
    },
  )

  it('ends the waiting word unconverted when a paste after it replaces an unknown selection', () => {
    const el = setup('Alpha  Beta')
    el.setSelectionRange(6, 6)
    type(el, 'kml')
    expect(el.value).toBe('Alpha kml Beta')
    insertAt(el, el.value.length, 'zz ', 'insertFromPaste')
    expect(el.value).toBe('Alpha kml Betazz ')
    act(() => {
      fireEvent.blur(el)
    })
    expect(el.value).toBe('Alpha kml Betazz ')
  })

  it('takes the conversion back with one undo, and the paste stays', () => {
    const el = setup('Alpha Beta')
    type(el, 'iktaba')
    insertAt(el, 0, 'zz ', 'insertFromPaste', true)
    expect(el.value).toBe('zz Alpha Betaकिताब')
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('zz Alpha Betaiktaba')
    act(() => {
      fireEvent.keyDown(el, { key: 'z', ctrlKey: true })
    })
    expect(el.value).toBe('zz Alpha Betaiktaba')
  })
})
