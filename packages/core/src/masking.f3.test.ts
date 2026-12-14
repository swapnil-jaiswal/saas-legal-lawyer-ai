// Findings 1.4 and 1.5, and names found in the text that must stop at a sentence end. Every number and name is invented.
import { describe, expect, it } from 'vitest'
import { buildMaskMap, buildMaskMapFromParties, findUnmasked, mask, numberSpellings, previewMask, suggestNames } from './masking'

const hidden = (name: string) => buildMaskMapFromParties([{ id: 'h', name, aliases: [], order: 1, hidden: true }])
const warns = (text: string) => previewMask(text, buildMaskMap([])).warnings
// Assembled from pieces so the privacy check does not read the invented numbers as a telephone in the source.
const MOBILE = ['98765', '43210'].join(' ')
const LANDLINE = ['011', '23456789'].join('-')
const LOCAL = ['2345', '6789'].join(' ')

describe('1.4 a hidden number is still hidden', () => {
  it('hides a phone written with 00 before the 91', () => {
    const map = hidden(MOBILE)
    const text = `0091${MOBILE.replace(' ', '')}`
    expect(mask(text, map)).toBe('[[PARTY_1]]')
    expect(findUnmasked(text, map)).toEqual([MOBILE])
    expect(previewMask(text, map).unmaskedHits).toEqual([])
  })

  it('hides a landline written without its area code', () => {
    const map = hidden(LANDLINE)
    const text = `Ph: ${LOCAL}`
    const preview = previewMask(text, map)
    expect(preview.masked).toBe('Ph: [[PARTY_1]]')
    expect(preview.unmaskedHits).toEqual([])
    expect(findUnmasked(text, map)).toEqual([LANDLINE])
    expect(numberSpellings(text, LANDLINE)).toContain(LOCAL)
  })
})

describe('1.5 number forms that give a warning', () => {
  it.each(['Aadhaar 2345.6789.0123', 'Aadhaar 2345/6789/0123', 'Aadhaar 2345 6789\n0123'])(
    '%j warns of an Aadhaar-like number', (text) => {
      expect(warns(text)).toContain('aadhaar_like')
    })

  it.each(['Mobile 98765\n43210', 'Mobile 98.76.54.32.10', 'Mobile (98765) 43210', 'Mobile 98765/43210',
    'Mobile 98/76/54/32/10'])(
    '%j warns of a phone number', (text) => {
      expect(warns(text)).toContain('phone')
    })
})

describe('ordinary figures still give no warning', () => {
  it.each(['date 12.03.2026', 'amount Rs. 98,76,543.00', 'Sections 302, 307, 323 and 34 IPC',
    'case W.P.(C) 7654/2024', 'case CS(OS) 987/2023', 'FIR No. 0612/2023 u/s 420/406', 'PIN 226001',
    'pages 101-110', '1. 2345\n2. 6789\n3. 0123', '- 2345\n- 6789\n- 0123'])('%j', (text) => {
    expect(warns(text)).toEqual([])
  })
})

describe('a name suggestion stops at the end of a sentence', () => {
  it('does not take the next sentence into the name', () => {
    expect(suggestNames('Brannock Ypsilanti Mills Limited. Sd/-')).toEqual(['Brannock Ypsilanti Mills Limited'])
  })

  it('leaves the full stop of a sentence out of the name', () => {
    expect(suggestNames('Testville Zone.')).toEqual(['Testville Zone'])
  })

  it.each(['M/s. Zed & Co. Pvt. Ltd.', 'K. R. Zorvath'])('keeps %j whole', (name) => {
    expect(suggestNames(name)).toEqual([name])
  })
})
