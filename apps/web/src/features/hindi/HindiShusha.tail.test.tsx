// Shusha typing one key at a time through the real hook and textarea, in the middle of existing
// text. All names, numbers and words here are invented or from the app's own Shusha chart.
import { describe, expect, it } from 'vitest'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { SHUSHA_HELP_ROWS } from '@arzi/core/hindiShusha'
import { createHindiShushaStore } from '../../lib/hindiShushaStore'
import { useHindiShusha } from '../../app/useHindiShusha'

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

const setup = (value: string, caret: number) => {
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

/** Types one key at the caret the way the browser reports it, then lets the hook rewrite the field. */
const typeKey = (el: HTMLTextAreaElement, key: string): void => {
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? start
  el.value = el.value.slice(0, start) + key + el.value.slice(end)
  const caret = start + key.length
  el.setSelectionRange(caret, caret)
  fireEvent.input(el, { inputType: 'insertText' })
}

const typeKeys = (el: HTMLTextAreaElement, keys: string): void => {
  for (const key of Array.from(keys)) {
    act(() => {
      typeKey(el, key)
    })
  }
}

const blur = (el: HTMLTextAreaElement): void => {
  act(() => {
    fireEvent.focusOut(el)
  })
}

const WORDS: readonly (readonly [string, string])[] = [
  ...SHUSHA_HELP_ROWS.filter((row) => row.keys.includes(' ') === false).map(
    (row) => [row.keys, row.result] as const,
  ),
  ['Praqa-naa', 'प्रार्थना'],
  ['p~', 'पत्र'],
  ['yaaicaka', 'याचिका'],
  ['Sapqa', 'शपथ'],
  ['ihndI', 'हिन्दी'],
  ['dRiYT', 'दृष्टि'],
  ['EaI', 'श्री'],
]

const PLACEMENTS: readonly { readonly name: string; readonly initial: string; readonly at: string }[] = [
  { name: 'middle of a Hindi paragraph', initial: 'पक्षकार ने अदालत में कहा ', at: 'पक्षकार ने ' },
  { name: 'between two English words', initial: 'Alpha Beta Gamma', at: 'Alpha ' },
  { name: 'before a word', initial: 'Beta Gamma', at: '' },
  { name: 'after a line break', initial: 'Alpha\nGamma', at: 'Alpha\n' },
  { name: 'at the start', initial: 'Alpha Beta Gamma', at: '' },
  { name: 'at the end', initial: 'Alpha Beta Gamma ', at: 'Alpha Beta Gamma ' },
  { name: 'before an existing space', initial: 'Alpha Beta', at: 'Alpha' },
  { name: 'at the start of an existing word', initial: 'AlphaBeta', at: 'Alpha' },
  { name: 'in the middle of a word', initial: 'Alphabet', at: 'Alp' },
  { name: 'on an empty line with text below', initial: 'Alpha\n\nBeta', at: 'Alpha\n' },
]

const cleanup = (item: { readonly hook: ReturnType<typeof renderHook>; readonly el: HTMLTextAreaElement }): void => {
  item.hook.unmount()
  item.el.remove()
}

describe('Shusha hook typing in the middle of existing text', () => {
  it('types words from the chart one key at a time in every position', () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(12)
    for (const [keys, expected] of WORDS) {
      const fresh = setup('', 0)
      typeKeys(fresh.el, `${keys} `)
      expect(fresh.el.value, `${keys} in an empty field`).toBe(`${expected} `)
      cleanup(fresh)
      for (const placement of PLACEMENTS) {
        const caret = placement.at.length
        const item = setup(placement.initial, caret)
        typeKeys(item.el, `${keys} `)
        expect(
          item.el.value,
          `${keys} ${placement.name}`,
        ).toBe(placement.initial.slice(0, caret) + `${expected} ` + placement.initial.slice(caret))
        blur(item.el)
        expect(
          item.el.value,
          `${keys} ${placement.name} after blur`,
        ).toBe(placement.initial.slice(0, caret) + `${expected} ` + placement.initial.slice(caret))
        cleanup(item)
      }
    }
  })

  it('does not convert a key early before an existing space', () => {
    const initial = 'Alpha Beta'
    const caret = 'Alpha'.length
    const { hook, el } = setup(initial, caret)
    let typed = ''
    for (const key of Array.from('iktaba')) {
      typed += key
      act(() => {
        typeKey(el, key)
      })
      expect(el.value).toBe(initial.slice(0, caret) + typed + initial.slice(caret))
    }
    typeKeys(el, ' ')
    expect(el.value).toBe('Alphaकिताब  Beta')
    hook.unmount()
    el.remove()
  })

  it('keeps a matra typed beside an existing matra through the hook', () => {
    const { hook, el } = setup('राम ', 1)
    typeKeys(el, 'a')
    // The key is kept as typed while the word is still being edited; it is not dropped.
    expect(el.value).toBe('रaाम ')
    blur(el)
    expect(el.value).toBe('रााम ')
    hook.unmount()
    el.remove()
  })
})
