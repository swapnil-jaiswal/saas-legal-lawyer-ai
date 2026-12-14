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
