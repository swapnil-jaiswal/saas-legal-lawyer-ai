// The inputs of the two reviews of the shared surname repair. Every name and number is invented.
import { describe, expect, it } from 'vitest'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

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
