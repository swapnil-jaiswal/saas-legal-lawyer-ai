// Hidden names: endings written against a hidden word, hidden spellings that differ only in form, and a guard entry
// added beside a visible party's own name. All names are invented.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import { addGuardEntries, addHiddenWord } from './hiddenWords'
import { buildMaskMapFromParties, findUnknownTokens, findUnmasked, mask, previewMask, unmask } from './masking'

const party = (id: string, order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role: 'petitioner', order, name, aliases, description: '' })
const hidden = (id: string, order: number, name: string, extra: Record<string, unknown> = {}): Party =>
  ({ id, role: 'other_person', order, name, aliases: [], description: '', hidden: true, ...extra }) as Party
const mapOf = (parties: readonly Party[]): ReturnType<typeof buildMaskMapFromParties> => buildMaskMapFromParties([...parties])
const tokenOf = (map: ReturnType<typeof buildMaskMapFromParties>, original: string): string | undefined =>
  map.entries.find((entry) => entry.original === original)?.token

describe('an ending joined to a hidden word stays outside the token', () => {
  const map = mapOf([party('p1', 1, 'ज़ोरवन कुमार'), hidden('h1', 2, 'सागर')])
  const endings = ['ने', 'को', 'का', 'के', 'की', 'से', 'में', 'पर', 'तक', 'जी']

  it.each(endings)('keeps %s outside the token and restores the text exactly', (ending) => {
    const text = `सागर${ending} कहा गया।`
    const masked = mask(text, map)
    expect(masked).toBe(`[[PARTY_2]]${ending} कहा गया।`)
    expect(unmask(masked, map)).toBe(text)
    expect(findUnmasked(masked, map)).toEqual([])
    expect(findUnknownTokens(masked, map)).toEqual([])
    expect(previewMask(text, map).masked).toBe(masked)
  })

  it('takes ji written against an English hidden word', () => {
    const english = mapOf([party('p1', 1, 'Mirel Tandakar'), hidden('h1', 2, 'Sarkar')])
    const text = 'Sarkarji said so.'
    expect(mask(text, english)).toBe('[[PARTY_2]]ji said so.')
    expect(unmask(mask(text, english), english)).toBe(text)
    expect(findUnmasked(mask(text, english), english)).toEqual([])
  })

  it('takes one ending of the closed list only, and only before a word edge', () => {
    for (const text of ['सागरनेक कहा', 'सागरनेको कहा', 'सागरद्वारा कहा', 'सागरमेंक कहा', 'सागरजीने कहा']) {
      expect(mask(text, map), text).toBe(text)
    }
    expect(mask('सागरने, कहा', map)).toBe('[[PARTY_2]]ने, कहा')
    expect(mask('सागरने', map)).toBe('[[PARTY_2]]ने')
  })

  it('leaves a hidden word not followed by an ending alone', () => {
    expect(mask('सागर कहा गया।', map)).toBe('[[PARTY_2]] कहा गया।')
    expect(mask('सागर।', map)).toBe('[[PARTY_2]]।')
  })

  it('keeps a visible party exactly as it was: no ending outside its token', () => {
    const visible = mapOf([party('p1', 1, 'सागरवन'), party('p2', 2, 'Sarkar')])
    expect(mask('सागरवनने कहा', visible)).toBe('सागरवनने कहा')
    expect(findUnmasked('सागरवनने कहा', visible)).toContain('सागरवन')
    expect(mask('सागरवन ने कहा', visible)).toBe('[[PARTY_1]] ने कहा')
    expect(mask('Sarkarji said', visible)).toBe('Sarkarji said')
    expect(findUnmasked('Sarkarji said', visible)).toContain('Sarkar')
  })
})

describe('hidden spellings that differ only in form all stay', () => {
  it('keeps case and spacing variants, each with its own token, and the exact text comes back', () => {
    const matter = addGuardEntries({ parties: [] as Party[] }, ['KAMAL SARKAR', 'Kamal Sarkar', 'Kamal  Sarkar'])
    const map = buildMaskMapFromParties(matter.parties)
    const variants = ['KAMAL SARKAR', 'Kamal Sarkar', 'Kamal  Sarkar']
    for (const variant of variants) expect(tokenOf(map, variant), variant).toBeDefined()
    expect(new Set(variants.map((variant) => tokenOf(map, variant))).size).toBe(3)
    const text = 'KAMAL SARKAR met Kamal Sarkar and Kamal  Sarkar.'
    const masked = mask(text, map)
    expect(masked).toBe(`${tokenOf(map, variants[0]!) as string} met ${tokenOf(map, variants[1]!) as string} and ${tokenOf(map, variants[2]!) as string}.`)
    expect(unmask(masked, map)).toBe(text)
    for (const variant of variants) {
      const one = `See ${variant} here.`
      expect(unmask(mask(one, map), map)).toBe(one)
      expect(mask(one, map)).toBe(`See ${tokenOf(map, variant) as string} here.`)
    }
  })

  it('keeps dots, joiners, line breaks and spaces as separate entries', () => {
    const pieces = ['K. Veyra', 'K Veyra', 'Kes\u200char Veyra', 'Keshar Veyra', 'Keshar\nVeyra', 'Keshar  Veyra']
    const map = buildMaskMapFromParties(addGuardEntries({ parties: [] as Party[] }, pieces).parties)
    for (const piece of pieces) expect(tokenOf(map, piece), JSON.stringify(piece)).toBeDefined()
    expect(new Set(pieces.map((piece) => tokenOf(map, piece))).size).toBe(pieces.length)
    for (const piece of pieces) {
      const text = `Notice to ${piece}, please.`
      const masked = mask(text, map)
      expect(masked, JSON.stringify(piece)).toBe(`Notice to ${tokenOf(map, piece) as string}, please.`)
      expect(unmask(masked, map)).toBe(text)
    }
  })

  it('keeps nukta spellings, precomposed and decomposed, each restoring as typed', () => {
    const pre = '\u095bोरवन'
    const decomposed = '\u091c\u093cोरवन'
    const soft = 'जोरवन'
    expect(pre).not.toBe(decomposed)
    const map = buildMaskMapFromParties(addGuardEntries({ parties: [] as Party[] }, [pre, decomposed, soft]).parties)
    expect(map.entries).toHaveLength(3)
    expect(new Set(map.entries.map((entry) => entry.token)).size).toBe(3)
    for (const variant of [pre, decomposed, soft]) {
      expect(tokenOf(map, variant), JSON.stringify(variant)).toBeDefined()
      const text = `नाम ${variant} है।`
      const masked = mask(text, map)
      expect(masked).toBe(`नाम ${tokenOf(map, variant) as string} है।`)
      expect(unmask(masked, map)).toBe(text)
    }
  })

  it('keeps every spelling of a hidden entry built straight from parties too', () => {
    const map = mapOf([party('p1', 1, 'Zorvan Quillfeather'),
      hidden('h1', 2, 'KAMAL SARKAR'), hidden('h2', 3, 'Kamal Sarkar'), hidden('h3', 4, 'Kamal  Sarkar')])
    expect(tokenOf(map, 'KAMAL SARKAR')).toBe('[[PARTY_2]]')
    expect(tokenOf(map, 'Kamal Sarkar')).toBe('[[PARTY_3]]')
    expect(tokenOf(map, 'Kamal  Sarkar')).toBe('[[PARTY_4]]')
    const text = 'KAMAL SARKAR, Kamal Sarkar, Kamal  Sarkar.'
    expect(unmask(mask(text, map), map)).toBe(text)
  })
})

describe('a guard entry equal in key to a visible party name or alias', () => {
  const visible = [party('p1', 1, 'Mohan Das', ['Das'])]

  it('wins at its exact spelling and restores the words typed', () => {
    const matter = addGuardEntries({ parties: visible.map((one) => ({ ...one })) }, ['Das'])
    const map = buildMaskMapFromParties(matter.parties)
    const guardToken = map.entries.find((entry) => entry.original === 'Das' && entry.hidden === true)?.token
    expect(guardToken).toBeDefined()
    const text = 'The accused Das ran.'
    const masked = mask(text, map)
    expect(masked).toBe(`The accused ${guardToken as string} ran.`)
    expect(unmask(masked, map)).toBe(text)
    // The longer visible name still keeps its own token and restores whole.
    const whole = 'I met Mohan Das there.'
    expect(mask(whole, map)).toBe('I met [[PARTY_1]] there.')
    expect(unmask(mask(whole, map), map)).toBe(whole)
  })

  it('wins at the exact spelling of a visible party name added explicitly', () => {
    const matter = addGuardEntries({ parties: [{ ...visible[0]!, aliases: [] }] }, ['Mohan Das'])
    const map = buildMaskMapFromParties(matter.parties)
    const guardToken = map.entries.find((entry) => entry.original === 'Mohan Das' && entry.hidden === true)?.token
    expect(guardToken).toBeDefined()
    expect(mask('Mohan Das ran.', map)).toBe(`${guardToken as string} ran.`)
    expect(unmask(mask('Mohan Das ran.', map), map)).toBe('Mohan Das ran.')
  })

  it('leaves a hidden word stored without the guard mark behaving as before', () => {
    const map = mapOf([...visible, hidden('h1', 2, 'Das')])
    expect(map.entries.some((entry) => entry.hidden === true)).toBe(false)
    const text = 'The accused Das ran.'
    expect(mask(text, map)).toBe('The accused [[PARTY_1]] ran.')
    expect(unmask(mask(text, map), map)).toBe('The accused Mohan Das ran.')
  })

  it('addGuardEntries adds ordinary words and already-held phrases, and the old function is unchanged', () => {
    const base = { parties: [{ ...visible[0]! }] }
    const added = addGuardEntries(base, ['April', 'Law', 'Das', '  Mirel  Verin  '])
    expect(base.parties).toHaveLength(1)
    expect(added.parties).toHaveLength(5)
    const names = added.parties.slice(1).map((one) => one.name)
    expect(names).toEqual(['April', 'Law', 'Das', 'Mirel  Verin'])
    for (const one of added.parties.slice(1)) {
      expect(one.hidden).toBe(true)
      expect((one as Party & { guard?: true }).guard).toBe(true)
      expect(one.role).toBe('other_person')
    }
    expect(new Set(added.parties.map((one) => one.id)).size).toBe(added.parties.length)
    expect(added.parties.map((one) => one.order)).toEqual([1, 2, 3, 4, 5])
    // The old function still refuses both a common word and a name the register holds.
    expect(addHiddenWord(base.parties, 'April', () => 'x')).toEqual({ ok: false, problem: 'common_word' })
    expect(addHiddenWord(base.parties, 'Mohan Das', () => 'x')).toEqual({ ok: false, problem: 'already_hidden' })
    const old = addHiddenWord(base.parties, 'Zentapur school', () => 'x')
    expect(old.ok).toBe(true)
    if (old.ok) expect((old.parties[1] as Party & { guard?: true }).guard).toBeUndefined()
  })

  it('skips empty, short and code-like pieces and adds nothing twice', () => {
    const base = { parties: [] as Party[] }
    const once = addGuardEntries(base, [null, undefined, '', '   ', 'z', '[[PARTY_1]]', 'Aparna Veyra'])
    expect(once.parties.map((one) => one.name)).toEqual(['Aparna Veyra'])
    const twice = addGuardEntries(once, ['Aparna Veyra', 'Aparna Veyra'])
    expect(twice.parties.map((one) => one.name)).toEqual(['Aparna Veyra'])
  })
})

describe('5,000 random texts come back exactly', () => {
  it('masks and unmasks every generated text as it was typed', () => {
    const base: Party[] = [party('p1', 1, 'Mirel Tandakar'), party('p2', 2, 'ज़ोरवन कुमार वर्मा'),
      hidden('h1', 3, 'सागर'), hidden('h2', 4, 'Sarkar')]
    const guarded = addGuardEntries({ parties: base },
      ['KAMAL SARKAR', 'Kamal Sarkar', 'Kamal  Sarkar', 'Keshar\nVeyra', 'K. Veyra', 'K Veyra'])
    const map = buildMaskMapFromParties(guarded.parties)
    const endings = ['ने', 'को', 'का', 'के', 'की', 'से', 'में', 'पर', 'तक', 'जी']
    const pieces = ['Mirel Tandakar', 'ज़ोरवन कुमार वर्मा', 'सागर', 'Sarkar', 'Sarkarji',
      ...endings.map((ending) => `सागर${ending}`),
      'KAMAL SARKAR', 'Kamal Sarkar', 'Kamal  Sarkar', 'Keshar\nVeyra', 'K. Veyra', 'K Veyra',
      'the', 'accused', 'said', 'कहा', 'गया', 'order', 'नोटिस', 'met', 'और', '।']
    const separators = [' ', ', ', '. ', '\n', '  ', ' - ', '; ']
    let seed = 20261224
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor(seed / 65536) % n
    }
    for (let round = 0; round < 5000; round += 1) {
      const count = 6 + next(16)
      let text = next(3) === 0 ? '' : (separators[next(separators.length)] ?? ' ')
      for (let word = 0; word < count; word += 1) {
        text += `${pieces[next(pieces.length)] ?? ''}${separators[next(separators.length)] ?? ' '}`
      }
      const masked = mask(text, map)
      expect(unmask(masked, map), text).toBe(text)
    }
  }, 30_000)
})
