// Shusha typing step: a word typed in the middle of existing text stays as keys until it is
// finished with its own space, the end of the edit or `final`, and a typed matra beside an
// existing one is kept. All names, numbers and words here are invented or from the app's own
// Shusha chart and existing Shusha tests.
import { describe, expect, it } from 'vitest'
import { SHUSHA_HELP_ROWS, shushaCommit, shushaToUnicode, shushaTypedRun } from './hindiShusha'

interface Typed {
  readonly text: string
  readonly caret: number
}

interface TypeOptions {
  readonly final?: boolean
  readonly onStep?: (step: { readonly key: string; readonly text: string; readonly caret: number }) => void
}

/**
 * Types one key at a time through shushaCommit the way the hook does: insert the key at the
 * caret, run shushaCommit over the typed run, feed its text and caret back, and keep the base
 * holding the old text with the unfinished typed run left out.
 */
const typeKeys = (initial: string, caret: number, keys: string, options?: TypeOptions): Typed => {
  let text = initial
  let base = initial
  let place = Math.max(0, Math.min(caret, text.length))
  for (const key of Array.from(keys)) {
    text = text.slice(0, place) + key + text.slice(place)
    place += key.length
    const run = shushaTypedRun(text, base, place)
    const step = shushaCommit(text, base, place)
    if (run.ok === false) {
      base = text
    } else if (step.changed === false || step.text === text) {
      const typedRun = text.slice(run.start, run.end)
      if (typedRun !== '' && /[ \t\n\r]$/.test(typedRun)) {
        base = text
      } else {
        base = text.slice(0, run.start) + text.slice(run.end)
      }
    } else {
      text = step.text
      place = Math.min(Math.max(Number.isInteger(step.caret) ? step.caret : text.length, 0), text.length)
      let newBase = text
      const convertedRun = text.slice(run.start, place)
      if (convertedRun !== '' && /[ \t\n\r]$/.test(convertedRun) === false) {
        let lastBreak = -1
        for (let at = convertedRun.length - 1; at >= 0; at -= 1) {
          if (/[ \t\n\r]/.test(convertedRun.charAt(at))) {
            lastBreak = at
            break
          }
        }
        const pendingStart = lastBreak + 1
        newBase = text.slice(0, run.start + pendingStart) + text.slice(place)
      }
      base = newBase
    }
    options?.onStep?.({ key, text, caret: place })
  }
  if (options?.final === true) {
    const run = shushaTypedRun(text, base, place)
    if (run.ok === true) {
      const step = shushaCommit(text, base, place, { final: true })
      text = step.text
      place = Math.min(Math.max(Number.isInteger(step.caret) ? step.caret : text.length, 0), text.length)
    }
  }
  return { text, caret: place }
}

// The six rows of the app's own Shusha chart, plus words fixed by the existing Shusha tests.
const CHART_WORDS: readonly (readonly [string, string])[] = [
  ...SHUSHA_HELP_ROWS.filter((row) => row.keys.includes(' ') === false).map(
    (row) => [row.keys, row.result] as const,
  ),
  ['Praqa-naa', 'प्रार्थना'],
  ['p~', 'पत्र'],
  ['yaaicaka', 'याचिका'],
  ['Sapqa', 'शपथ'],
  ['ihndI', 'हिन्दी'],
  ['dRiYT', 'दृष्टि'],
  ['ist', 'स्ति'],
  ['ik', 'कि'],
  ['EaI', 'श्री'],
  ['&ana', 'ज्ञान'],
  ['Eawa', 'श्रद्धा'],
  ['s~I', 'स्त्री'],
  ['d`va', 'द्रव'],
  ['Baart', 'भारत'],
  ['kla', 'कल'],
]

const PLACEMENTS: readonly { readonly name: string; readonly initial: string; readonly at: string }[] = [
  { name: 'the middle of a Hindi paragraph', initial: 'पक्षकार ने अदालत में कहा ', at: 'पक्षकार ने ' },
  { name: 'between two English words', initial: 'Alpha Beta Gamma', at: 'Alpha ' },
  { name: 'before a word', initial: 'Beta Gamma', at: '' },
  { name: 'after a line break', initial: 'Alpha\nGamma', at: 'Alpha\n' },
  { name: 'the start of the field', initial: 'Alpha Beta Gamma', at: '' },
  { name: 'the end of the field', initial: 'Alpha Beta Gamma ', at: 'Alpha Beta Gamma ' },
  { name: 'before an existing space', initial: 'Alpha Beta', at: 'Alpha' },
  { name: 'the start of an existing word', initial: 'AlphaBeta', at: 'Alpha' },
  { name: 'the middle of an existing word', initial: 'Alphabet', at: 'Alp' },
  { name: 'an empty line with text below', initial: 'Alpha\n\nBeta', at: 'Alpha\n' },
]

describe('Shusha typing a word in the middle of existing text', () => {
  it('types the app chart words and the reviewed words the same way in every position', () => {
    expect(CHART_WORDS.length).toBeGreaterThanOrEqual(12)
    for (const [keys, expected] of CHART_WORDS) {
      const fresh = typeKeys('', 0, `${keys} `)
      expect(fresh.text, `${keys} in an empty field`).toBe(`${expected} `)
      for (const placement of PLACEMENTS) {
        const caret = placement.at.length
        const got = typeKeys(placement.initial, caret, `${keys} `)
        expect(
          got.text,
          `${keys} at ${placement.name}: ${JSON.stringify(got)}`,
        ).toBe(placement.initial.slice(0, caret) + fresh.text + placement.initial.slice(caret))
      }
    }
  })

  it('types every row of the app chart through one key at a time', () => {
    for (const row of SHUSHA_HELP_ROWS) {
      const got = typeKeys('', 0, `${row.keys} `)
      expect(got.text, row.keys).toBe(`${row.result} `)
    }
  })

  it('keeps the keys as typed before an existing space until the word has its own space', () => {
    const initial = 'Alpha Beta'
    const caret = 'Alpha'.length
    const states: string[] = []
    const keys = 'iktaba'
    let typed = ''
    typeKeys(initial, caret, keys, {
      onStep: (step) => {
        typed += step.key
        states.push(step.text)
        expect(step.text, typed).toBe(initial.slice(0, caret) + typed + initial.slice(caret))
        expect(step.text).not.toContain('क')
      },
    })
    expect(states.length).toBe(keys.length)
    const ended = typeKeys(initial, caret, 'iktaba ')
    expect(ended.text).toBe('Alphaकिताब  Beta')
    expect(ended.caret).toBe('Alpha'.length + 'किताब '.length)
  })

  it('keeps the keys as typed on an empty line with text below until its own space or final', () => {
    const initial = 'Alpha\n\nBeta'
    const caret = 'Alpha\n'.length
    let typed = ''
    typeKeys(initial, caret, 'iktaba', {
      onStep: (step) => {
        typed += step.key
        expect(step.text).toBe(initial.slice(0, caret) + typed + initial.slice(caret))
      },
    })
    const ended = typeKeys(initial, caret, 'iktaba ')
    expect(ended.text).toBe('Alpha\nकिताब \nBeta')
    const left = typeKeys(initial, caret, 'iktaba', { final: true })
    expect(left.text).toBe('Alpha\nकिताब\nBeta')
  })

  it('finishes a pending word before an existing space at the end of the edit', () => {
    const step = typeKeys('Alpha Beta', 'Alpha'.length, 'iktaba', { final: true })
    expect(step.text).toBe('Alphaकिताब Beta')
  })

  it('types a space in the middle without touching either side', () => {
    const got = typeKeys('AlphaBeta', 'Alpha'.length, ' ')
    expect(got.text).toBe('Alpha Beta')
    expect(got.caret).toBe('Alpha '.length)
  })

  it('keeps a matra typed beside an existing matra or nasal', () => {
    // a typed between र and the existing ा: the key stays as typed until the word ends, and
    // once converted both the existing ा and the typed ा stay.
    const pending = shushaCommit('रaाम', 'राम', 2)
    expect(pending.text).toBe('रaाम')
    expect(pending.changed).toBe(false)
    const before = shushaCommit('रaाम', 'राम', 2, { final: true })
    expect(before.text).toBe('रााम')
    expect(before.changed).toBe(true)
    expect(before.caret).toBe(2)
    // a typed straight after the existing ा.
    const after = shushaCommit('राaम', 'राम', 3, { final: true })
    expect(after.text).toBe('रााम')
    // A nasal key typed beside an existing nasal.
    const nasal = shushaCommit('रांM ', 'रां ', 4, { final: true })
    expect(nasal.text).toBe('रांं ')
    // A matra typed beside an existing nasal.
    const matraByNasal = shushaCommit('रंa ', 'रं ', 3, { final: true })
    expect(matraByNasal.text).toBe('रंा ')
    // The same through the key-by-key typing path: the key is never silently dropped.
    expect(typeKeys('राम', 1, 'a').text).toBe('रaाम')
    expect(typeKeys('राम', 1, 'a', { final: true }).text).toBe('रााम')
  })

  it('matches shushaToUnicode for the reviewed words', () => {
    for (const [keys, expected] of CHART_WORDS) expect(shushaToUnicode(keys), keys).toBe(expected)
  })
})
