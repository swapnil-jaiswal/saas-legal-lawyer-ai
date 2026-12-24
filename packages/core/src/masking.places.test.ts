// The place of a refused word: the field it stands in and, where the field's own text holds it, the exact piece.
// All names are invented.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import { buildMaskMapFromParties, findUnmasked, findUnmaskedPlaces, mask, maskDeep, unmaskDeep } from './masking'

const party = (id: string, order: number, name: string): Party =>
  ({ id, role: 'petitioner', order, name, aliases: [], description: '' })
const hidden = (id: string, order: number, name: string): Party =>
  ({ id, role: 'other_person', order, name, aliases: [], description: '', hidden: true })
const mapOf = (parties: readonly Party[]): ReturnType<typeof buildMaskMapFromParties> => buildMaskMapFromParties([...parties])

describe('findUnmaskedPlaces', () => {
  const map = mapOf([party('p1', 1, 'Mirel Tandakar'), party('p2', 2, 'Zorvan Quillfeather')])

  it('gives the field path and the original piece for every field the check refuses', () => {
    const source = {
      id: 'req-1',
      matter: {
        facts: [{ id: 'f1', text: 'The accused Mirel. Tandakar ran.' }],
        sections: { facts: { revisions: [{ paragraphs: [{ text: 'Mirel. Tandakar met Zorvan Quillfeather.' }] }] } },
      },
    }
    const masked = maskDeep(source, map)
    expect(findUnmaskedPlaces(masked, map)).toEqual([
      { name: 'Mirel Tandakar', path: 'matter.facts[0].text', piece: 'Mirel. Tandakar' },
      { name: 'Mirel Tandakar', path: 'matter.sections.facts.revisions[0].paragraphs[0].text', piece: 'Mirel. Tandakar' },
    ])
    expect(unmaskDeep(masked, map)).toEqual(source)
  })

  it('reads a bare text as one field with an empty path', () => {
    const text = 'See Mirel. Tandakar now.'
    expect(findUnmaskedPlaces(text, map)).toEqual([{ name: 'Mirel Tandakar', path: '', piece: 'Mirel. Tandakar' }])
  })

  it.each([
    ['See Mirel&nbsp;Tandakar here.', 'Mirel&nbsp;Tandakar'],
    ['See Mirel%20Tandakar here.', 'Mirel%20Tandakar'],
    ['See Mirel Tanda-\nkar here.', 'Mirel Tanda-\nkar'],
    ['See M I R E L  T A N D A K A R here.', 'M I R E L  T A N D A K A R'],
    ['See Mirel <b>Tandakar</b> here.', 'Mirel <b>Tandakar'],
  ])('gives the piece as the field stands in %j', (text, piece) => {
    expect(findUnmasked(text, map)).toContain('Mirel Tandakar')
    expect(findUnmaskedPlaces({ t: text }, map)).toEqual([{ name: 'Mirel Tandakar', path: 't', piece }])
  })

  it('gives the original Hindi piece where the field holds it', () => {
    const hindi = mapOf([party('p1', 1, 'ज़ोरवन कुमार वर्मा')])
    const text = 'श्री ज़ोरवन. कुमार वर्मा ने कहा।'
    expect(findUnmasked(text, hindi)).toContain('ज़ोरवन कुमार वर्मा')
    expect(findUnmaskedPlaces({ paragraph: text }, hindi))
      .toEqual([{ name: 'ज़ोरवन कुमार वर्मा', path: 'paragraph', piece: 'ज़ोरवन. कुमार वर्मा' }])
  })

  it('gives piece null when the name cannot be found in the field, and still gives the field', () => {
    const overlap = mapOf([party('p1', 1, 'Zorvan Quillfeather'), hidden('h1', 2, 'Zentapur Zorvan')])
    const text = 'On Monday Zentapur Zorvan Quillfeather met.'
    const masked = mask(text, overlap)
    expect(findUnmasked(masked, overlap)).toEqual(['Zentapur Zorvan'])
    expect(findUnmaskedPlaces({ body: masked }, overlap))
      .toEqual([{ name: 'Zentapur Zorvan', path: 'body', piece: null }])
  })

  it('leaves the answers findUnmasked gives exactly as they were', () => {
    const texts = ['See Mirel. Tandakar now.', 'See Mirel&nbsp;Tandakar now.', 'Nothing here at all.',
      'Mirel Tandakar and Zorvan Quillfeather met.']
    for (const text of texts) {
      const names = findUnmasked(text, map)
      const places = findUnmaskedPlaces(text, map)
      expect(places.map((hit) => hit.name)).toEqual(names)
      expect(names).toEqual(findUnmasked(text, map))
    }
    const value = { a: 'Mirel. Tandakar', b: ['Zorvan Quillfeather', { c: 'Mirel. Tandakar' }] }
    expect([...new Set(findUnmaskedPlaces(value, map).map((hit) => hit.name))].sort())
      .toEqual([...findUnmasked(JSON.stringify(value), map)].sort())
  })

  it('walks arrays, objects and plain values without touching them', () => {
    const value = { list: [{ note: 'Mirel. Tandakar' }, null, 7, true, ['Zorvan Quillfeather']] }
    const before = JSON.stringify(value)
    const found = findUnmaskedPlaces(value, map)
    expect(found).toEqual([
      { name: 'Mirel Tandakar', path: 'list[0].note', piece: 'Mirel. Tandakar' },
      { name: 'Zorvan Quillfeather', path: 'list[4][0]', piece: 'Zorvan Quillfeather' },
    ])
    expect(JSON.stringify(value)).toBe(before)
  })
})
