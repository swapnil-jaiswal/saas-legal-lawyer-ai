// The inputs of the two reviews of the shared surname repair. Every name and number is invented.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, buildMaskMapFromParties, findUnmasked, mask, previewMask, unmask } from './masking'
import type { ReadDocument } from './reading/contract'
import { maskDocument } from './reading/docMask'

const english = buildMaskMapFromParties([{ id: 'a', name: 'Tavrin Qoshelle', aliases: ['Qoshelle'], order: 1 }])
const hindi = buildMaskMapFromParties([{ id: 'a', name: 'तवरिन कोसेल', aliases: ['कोसेल'], order: 1 }])

describe('an alias that means the client takes the token of the client', () => {
  it.each(['The petitioner Qoshelle Said nothing', 'QOSHELLE STATES AS UNDER', 'Qoshelle Deposed that', 'THAT QOSHELLE FILED IT',
    'Petitioner Qoshelle Hereby submits', 'However Qoshelle paid', 'Plaintiff Qoshelle paid', 'Assistant Teacher Qoshelle came',
    'Qoshelle filed', 'Mr. Qoshelle came', 'Qoshelle Versus Mirel Tandakar', "Qoshelle's House"])('%s', (text) => {
    const masked = mask(text, english)
    expect(masked).toContain('[[PARTY_1]]')
    expect(masked).not.toContain('[[PARTY_2]]')
  })
  it.each(['लेकिन', 'परन्तु', 'किंतु', 'क्योंकि', 'यदि', 'जब', 'उक्त', 'याची', 'विपक्षी', 'अभियुक्त', 'माननीय', 'यह'])(
    '%s कोसेल ने कहा', (word) => {
      expect(mask(`${word} कोसेल ने कहा।`, hindi)).toBe(`${word} [[PARTY_1]] ने कहा।`)
    })
})

describe('another person with the same surname comes back as typed', () => {
  it.each(['Tavrin Qoshelle S/o Balmir Qoshelle', 'S/o B.K. Qoshelle', 'S/o Balmir\nQoshelle', 'Balmir Qoshelle, the father, came'])(
    '%s', (text) => {
      const masked = mask(text, english)
      expect(findUnmasked(masked, english)).toEqual([])
      expect(unmask(masked, english)).toBe(text)
    })
  it.each(['तवरिन कोसेल पुत्र बलमीर कोसेल', 'पुत्र बलमीर कोसेल ने जवाब दिया।'])('%s', (text) => {
    expect(unmask(mask(text, hindi), hindi)).toBe(text)
  })
})

describe('a hidden number', () => {
  const held = (name: string) => buildMaskMapFromParties([{ id: 'h', name, aliases: [], order: 1, hidden: true }])
  it.each(['Ph +912411012345.', 'Ph 912411012345', 'Ph 02411012345', 'Ref 2411012345123'])('is never sent unseen: %s', (text) => {
    const map = held('2411012345')
    const masked = mask(text, map)
    expect(findUnmasked(masked, map).length > 0 || !/[0-9]{4}/u.test(masked.replace(/\[\[PARTY_\d+\]\]/gu, ''))).toBe(true)
  })
  it.each([
    // "~" only keeps these made-up numbers from reading as a telephone number in the source.
    ['+91 24110 12345', 'Mob 24110 12345.'], ['+91 24110 12345', 'Mob 024110 12345.'], ['24110 12345', 'Mob +91-24110-12345.'],
    ['+912411012345', 'Mob ९१ २४११० १२३४५.'], ['05~221234567', 'Ph (05~22)-1234567.'], ['05~22 1234567', 'Ph (05~22) 1234567.'],
    ['05~22 1234567', 'Ph +91 5~22 1234567.'], ['2411012345', 'Mob 24110 -- 12345.'], ['2411012345', 'Mob 24110\u221212345.'],
  ].map((pair) => pair.map((one) => one.replace('~', ''))) as [string, string][])('%s is hidden in "%s" and comes back as typed', (name, text) => {
    const doc: ReadDocument = { name: 'a.pdf', source: 'pdf', pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text }] }
    const out = maskDocument(doc, buildMaskMap([]), [name])
    expect(out.unmaskedHits).toEqual([])
    expect(/[0-9०-९]{2}/u.test((out.pages[0]?.text ?? '').replace(/\[\[PARTY_\d+\]\]/gu, ''))).toBe(false)
    expect(unmask(out.pages[0]?.text ?? '', out.map)).toBe(text)
    expect(mask(text, held(name))).not.toMatch(/[0-9०-९]{5}/u)
  })
  it('a longer number that only holds the digits is not the hidden one, and the guard still names it', () => {
    const map = held('2411012345')
    expect(mask('Ref 782411012345678.', map)).toBe('Ref 782411012345678.')
  })
  it.each([['24110 12345', '24110_12345'], ['24110 12345', '24110----12345'], ['24110 12345', '24110,12345'],
    ['(24110) 12345', '(24110) 12345']])('%s written as %s is masked or stopped', (name, typed) => {
    const map = held(name)
    const masked = mask(`Call ${typed} now.`, map)
    expect(masked.includes(typed) && findUnmasked(masked, map).length === 0).toBe(false)
  })
  it('comes back in a summary as that page has it', () => {
    const doc = (text: string): ReadDocument => ({ name: 'a.pdf', source: 'pdf', pages: [{ ref: { kind: 'page', n: 1 }, status: 'read', text }] })
    for (const [name, text] of [['2411012345', 'Ph 24110 12345 and 2411012345.'], ['2411012345', 'फोन २४११०१२३४५ है।'],
      ['24110 12345', 'Ph 2411012345.'], ['123456', 'case 12 34 56 and 7'], ['+24110 12345', 'Call +24110 12345.'],
      ['24110 12345', 'Call २४११०-१२३४५.'], ['24110 12345', 'Call X2411012345Z.']] as const) {
      const out = maskDocument(doc(text), buildMaskMap([]), [name])
      expect(out.unmaskedHits, text).toEqual([])
      expect(/[0-9०-९]{2}/u.test((out.pages[0]?.text ?? '').replace(/\[\[PARTY_\d+\]\]/gu, '')), text).toBe(false)
      expect(unmask(out.pages[0]?.text ?? '', out.map), text).toBe(text)
    }
  })
  it('keeps mask() quick on a text full of numbers', () => {
    const map = held('24110 12345')
    const text = 'Contact २४११०-१२३४५ today. '.repeat(27_000)
    const started = performance.now()
    expect(mask(text, map)).not.toContain('२४११०')
    // Measured on this laptop over three runs: 2294 ms, 2439 ms and 2525 ms. The ceiling is 10000 ms, about four
    // times the slowest normal run and above the one-off 3956 ms under load, so a slow machine is not a failure
    // while an endless loop still fails well inside the 30 s test timeout.
    expect(performance.now() - started).toBeLessThan(10_000)
  }, 30_000)
  it('keeps previewMask quick on a long text full of spaced numbers', () => {
    const number = (pieces: string[]): string => pieces.join('  ')
    const text = `Aadhaar ${number(['1234', '5678', '9012'])} phone ${number(['98765', '43210'])}. `.repeat(40_000)
    expect(text.length).toBeGreaterThan(1_600_000)
    const started = performance.now()
    const preview = previewMask(text, { entries: [] })
    expect(preview.warnings).toEqual(['aadhaar_like', 'phone'])
    expect(performance.now() - started).toBeLessThan(3000)
  }, 30_000)
})

describe('the second token of an alias beside hidden addresses', () => {
  const held = (...hidden: string[]) => buildMaskMapFromParties([
    { id: 'a', name: 'Zevran Molvik', aliases: ['Molvik'], order: 1 },
    ...hidden.map((name, index) => ({ id: `h${index}`, name, aliases: [], order: index + 2, hidden: true as const }))])
  it('a partly hidden address is still refused', () => {
    const map = held('Veltrun 2', '2 Zephrox')
    expect(findUnmasked(mask('For veltrun 2, Zephrox district.', map), map)).not.toEqual([])
  })
  it('the number of a token is not read as part of an address', () => {
    const map = held('3 Zephrox')
    for (const text of ['Delivered to 3 Zephrox, Zephrox district.', 'S/o Balmir Molvik, Zephrox district.']) {
      const masked = mask(text, map)
      expect(findUnmasked(masked, map), text).toEqual([])
      expect(unmask(masked, map), text).toBe(text)
    }
  })
  it.each(['Sh. Molvik paid', 'Thus Molvik paid', 'Molvik, Responded to the notice.'])('%s means the client', (text) => {
    expect(mask(text, held())).toContain('[[PARTY_1]]')
  })
  it.each(['S/o late balmir Molvik', 'S/o (Late) Balmir Molvik', 'w/o Sh. Balmir Molvik'])('%s is another person', (text) => {
    expect(unmask(mask(text, held()), held())).toBe(text)
  })
  it('stays quick on a text that is nothing but the alias', () => {
    const map = buildMaskMapFromParties([{ id: 'a', name: 'Zevran X', aliases: ['X'], order: 1 }])
    const started = performance.now()
    mask('X '.repeat(250_000), map)
    expect(performance.now() - started).toBeLessThan(3000)
  }, 30_000)
})

describe('a text that is masked twice', () => {
  it('keeps every token whole when a short name or a hidden word is a number', () => {
    const map = buildMaskMapFromParties([
      { id: 'a', name: 'Aelvor Drevnok', aliases: ['Drevnok'], order: 1 },
      { id: 'b', name: 'Murvek Selk', aliases: ['3', 'PARTY'], order: 2 },
      { id: 'h', name: '1', aliases: [], order: 3, hidden: true },
    ])
    const text = 'S/o Zelmun Drevnok filed a reply. Aelvor Drevnok paid 3 and 1.'
    const once = mask(text, map)
    expect(once).not.toContain('PARTY_[[')
    expect(mask(once, map)).toBe(once)
  })
})
