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

describe('R21 re-review: shared public-body anchors, vikas/mahindra, Power Company and verified id spans', () => {
  const EXTRA_PUBLIC = [
    'Indian Overseas Bank', 'Uttar Pradesh Cooperative Bank', 'Prathama UP Gramin Bank',
    'Bharat Heavy Electricals Limited', 'Coal India Limited', 'Government of Rajasthan', 'Government of Maharashtra',
    'Indian Institute of Technology', 'BSNL', 'SBI', 'UPRVUNL', 'Lok Adalat', 'District Lok Adalat',
    'NTPC Limited', 'Employees Provident Fund Organisation', 'Haryana Vidyut Prasaran Nigam Limited',
    'Dakshin Haryana Bijli Vitran Nigam', 'Kendriya Vidyalaya Sangathan', 'Awas Evam Vikas Parishad',
    'Ghaziabad Vikas Pradhikaran', 'Kotak Mahindra Bank', 'Uttar Pradesh Awas Evam Vikas Parishad',
  ]
  it.each(EXTRA_PUBLIC)('keeps %s clear', (office) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${office}`))
    expect(mask(`${office} replied.`, map)).toBe(`${office} replied.`)
  })

  const EXTRA_PRIVATE = ['Vikas Board', 'Vikas Authority', 'Vikas National Bank', 'Vikas Mahindra Bank',
    'Vijaya Puri Telecom Board', 'Vijaya Puri Grants Commission', 'Kota Assurance Company', 'Power Company']
  it.each(EXTRA_PRIVATE)('hides %s', (org) => {
    const map = buildMaskMapFromParties(register(`M/s Zorvan Traders through ${org}`))
    const text = `${org} replied.`
    const masked = mask(text, map)
    expect(masked, masked).not.toBe(text)
    expect(masked).toMatch(/\[\[PARTY_\d+\]\]/)
    expect(unmask(masked, map)).toBe(text)
  })

  it('keeps ids only in verified spans, not free prose', () => {
    const authority = 'bd69b140-1a23-4905-a601-573551ef369d'
    const passage = '4db0648b-aaff-4812-945a-307239908558'
    const digits = '307239908558'
    const map = {
      entries: [{ original: digits, token: '[[PARTY_1]]' as const }],
      keepIds: [authority, passage],
    }
    const marker = `{{cite:${authority}#${passage}}}`
    const sent = `Call ${digits}. ${marker}`
    const masked = mask(sent, map)
    expect(masked).toContain(marker)
    expect(masked).toContain('[[PARTY_1]]')
    expect(findUnmasked(masked, map)).toEqual([])
    const prose = `See ${passage} now. ${marker}`
    const maskedProse = mask(prose, map)
    expect(maskedProse).toContain(marker)
    expect(maskedProse).toContain('See 4db0648b-aaff-4812-945a-[[PARTY_1]] now.')
  })

  it('refuses a free-text value equal to a kept id in the guard', () => {
    const passage = '4db0648b-aaff-4812-945a-307239908558'
    const digits = '307239908558'
    const map = {
      entries: [{ original: digits, token: '[[PARTY_1]]' as const }],
      keepIds: [passage],
    }
    expect(findUnmasked(`See ${passage} now.`, map)).toContain(digits)
    expect(findUnmasked(`See [[PARTY_1]] now. {{cite:x#${passage}}}`, map)).toEqual([])
  })

  it('does not trust a non-UUID string in keepIds', () => {
    const map = {
      entries: [{ original: '307239908558', token: '[[PARTY_1]]' as const }],
      keepIds: ['307239908558'],
    }
    expect(findUnmasked('Call 307239908558 now', map)).toContain('307239908558')
  })
})
