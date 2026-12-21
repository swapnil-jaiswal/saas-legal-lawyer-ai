// R21 join-1 findings: real public bodies stay clear, private names built from a place plus a trust or bank hide.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import { buildMaskMapFromParties, findUnmasked, mask, maskDeep, unmask } from './masking'

const register = (name: string): Party[] => [{ id: 'p1', role: 'respondent', order: 1, name, aliases: [], description: '' }]

const PUBLIC_BODIES = [
  'District Consumer Disputes Redressal Commission',
  'State Consumer Disputes Redressal Commission',
  'National Consumer Disputes Redressal Commission',
  'Securities and Exchange Board of India',
  'Central Pollution Control Board',
  'Delhi Pollution Control Committee',
  'Competition Commission of India',
  'Telecom Regulatory Authority of India',
  'Central Electricity Regulatory Commission',
  'University Grants Commission',
  'Central Vigilance Commission',
  'Employees State Insurance Corporation',
  'State Bank of Saurashtra',
  'State Bank of Travancore',
  'State Bank of Patiala',
  'State Bank of Bikaner and Jaipur',
  'Bharat Sanchar Nigam Limited',
  'Mahanagar Telephone Nigam Limited',
  'Uttar Pradesh Rajya Vidyut Utpadan Nigam Limited',
  'Nagar Nigam',
  'Union of India',
  'State Bank of India',
  'Bank of Baroda',
  'Allahabad Bank',
  'ICICI Ltd',
  'Life Insurance Corporation of India',
]

const PRIVATE_NAMES = [
  'Kota Trust',
  'National Trust',
  'Kanpur Bank',
  'Agra Society',
  'Kota Bank',
  'Puri Trust',
  'Kotak Trust',
  'Ramesh Kelvar Trust',
  'Sunita Dorawat Company',
]

describe('a public body through an office stays in clear', () => {
  it.each(PUBLIC_BODIES)('keeps %s clear', (office) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${office}`))
    expect(mask(`${office} replied.`, map)).toBe(`${office} replied.`)
  })
})

describe('a private name after a place, brand or title word still hides', () => {
  it.each(PRIVATE_NAMES)('hides %s', (org) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${org}`))
    const text = `${org} replied.`
    const masked = mask(text, map)
    expect(masked, masked).not.toBe(text)
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/)
    expect(unmask(masked, map)).toBe(text)
  })
})

describe('the final guard reads only verified id spans', () => {
  it('ignores private digits that sit inside a kept own id', () => {
    const authority = 'bd69b140-1a23-4905-a601-573551ef369d'
    const passage = '4db0648b-aaff-4812-945a-307239908558'
    const digits = '307239908558'
    const map = {
      entries: [{ original: digits, token: '[[PARTY_1]]' as const }],
      keepIds: [authority, passage],
    }
    const sent = `Call [[PARTY_1]]. {{cite:${authority}#${passage}}}`
    expect(findUnmasked(sent, map)).toEqual([])
    expect(findUnmasked(sent.replace('[[PARTY_1]]', digits), map)).toContain(digits)
  })

  it('masks a typed marker id but leaves a known paragraph id whole', () => {
    const known = '4db0648b-aaff-4812-945a-307239908558'
    const typed = '4db0648b-aaff-4812-945a-307239999999'
    const map = { entries: [{ original: typed, token: '[[PARTY_1]]' as const }], keepIds: [known] }
    const request = { current: { paragraphs: [{ id: known, text: `See {{para:${known}}} and {{cite:${typed}#p1}}.` }] } }
    const masked = maskDeep(request, map) as { current: { paragraphs: { text: string }[] } }
    expect(masked.current.paragraphs[0]?.text).toContain(`{{para:${known}}}`)
    expect(masked.current.paragraphs[0]?.text).not.toContain(typed)
  })
})
