// F1, privacy: the branches that keep a name of the old case covered in the new paper. Invented names only.
import { describe, expect, it } from 'vitest'
import { HIDDEN_WORD_DESCRIPTION } from './hiddenWords'
import { buildMaskMapFromParties, compareForm, findUnmasked, mask } from './masking'
import type { ChronologyEntry, Fact, MatterBodyV1, Party } from './matter'
import { emptyMatter } from './matterOps'
import { buildPaperFromCase } from './newPaper'
import { CARRY_KEYS, OFFER_KEYS } from './newPaperTypes'
import type { CarryPicks } from './newPaperTypes'

const AT = '2031-03-01T10:00:00.000Z'
const KEYS = [...CARRY_KEYS, ...OFFER_KEYS]
const picks = (over: Partial<CarryPicks> = {}): CarryPicks =>
  ({ ...(Object.fromEntries(KEYS.map((key) => [key, false])) as unknown as CarryPicks), ...over })
const matter = (over: Partial<MatterBodyV1>): MatterBodyV1 => ({ ...emptyMatter(), ...over })
const build = (source: MatterBodyV1, over: Partial<CarryPicks> = {}): MatterBodyV1 =>
  buildPaperFromCase({ source, sourceId: 'case-source-1', picks: picks(over), roles: {} })
const party = (over: Partial<Party> & Pick<Party, 'id' | 'name' | 'order'>): Party =>
  ({ role: 'petitioner', aliases: [], description: '', ...over })
const fact = (text: string): Fact => ({ id: 'f1', text, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT })
const row = (event: string): ChronologyEntry => ({ id: 'c1', date: '2031-01-09', dateText: '9 January 2031', event,
  factIds: ['f1'], annexureId: null, quote: null, status: 'confirmed' })

/** Every text the new paper carries, party details included. */
const carriedTexts = (body: MatterBodyV1): string[] => [
  ...Object.values(body.caseDetails ?? {}),
  ...Object.values(body.impugnedOrder ?? {}),
  body.bareFacts,
  ...body.facts.flatMap((one) => [one.text, one.quote]),
  ...body.chronology.flatMap((one) => [one.date, one.dateText, one.event, one.quote]),
  ...body.parties.flatMap((one) => [one.description, one.age, one.parentage, one.address]),
].filter((text): text is string => typeof text === 'string' && text !== '')

describe('privacy of buildPaperFromCase', () => {
  it('brings a party named only through a guard spelling mask() misses, and the new paper masks that spelling', () => {
    const text = 'Zorvan,\nQuillfeather appeared.'
    const source = matter({ parties: [party({ id: 'a', name: 'Zorvan Quillfeather', order: 1 })], bareFacts: text })
    const before = buildMaskMapFromParties(source.parties)
    expect(mask(text, before)).toBe(text)
    expect(findUnmasked(text, before)).toContain('Zorvan Quillfeather')

    const out = build(source, { bare_facts: true })
    expect(out.parties.find((one) => one.id === 'a')).toMatchObject({ hidden: true, name: 'Zorvan Quillfeather',
      description: HIDDEN_WORD_DESCRIPTION })

    const map = buildMaskMapFromParties(out.parties)
    const masked = mask(text, map)
    expect(masked).not.toMatch(/zorvan|quillfeather/i)
    expect(findUnmasked(masked, map)).toEqual([])
  })

  it.each([
    ['w/o', 'Zorvan Quillfeather w/o Orlin Bhai', 'Orlin Bhai came.', 'Orlin Bhai', /orlin|bhai/i],
    ['through', 'M/s Ottowell Traders through its proprietor Ferrin Wolcott', 'Ferrin Wolcott signed.',
      'Ferrin Wolcott', /ferrin|wolcott/i],
  ])('carries the masking-derived alias of a %s relative named in a carried text', (_kind, name, text, relative, names) => {
    const source = matter({ parties: [party({ id: 'a', name, order: 1 })], bareFacts: text })
    const out = build(source, { bare_facts: true })
    const held = out.parties.find((one) => one.id === 'a')
    expect(held).toMatchObject({ hidden: true, name, description: HIDDEN_WORD_DESCRIPTION })
    expect(held?.aliases.map(compareForm) ?? []).toContain(compareForm(relative))

    const map = buildMaskMapFromParties(out.parties)
    const masked = mask(text, map)
    expect(masked).not.toMatch(names)
    expect(findUnmasked(masked, map)).toEqual([])
  })

  it.each([
    ['description', { description: 'Beside Zorvan Quillfeather shop.' }],
    ['address', { address: 'Near Zorvan Quillfeather house.' }],
    ['parentage', { parentage: 'Son of Zorvan Quillfeather' }],
  ])('hides a party named only in a hidden word\'s %s', (_field, extra) => {
    const source = matter({
      parties: [
        party({ id: 'a', name: 'Zorvan Quillfeather', order: 1 }),
        party({ id: 'h', name: 'Zentapur School', order: 2, role: 'other_person', description: 'Fixed.', hidden: true, ...extra }),
      ],
    })
    const out = build(source)
    expect(out.parties.find((one) => one.id === 'a')).toMatchObject({ hidden: true, name: 'Zorvan Quillfeather',
      description: HIDDEN_WORD_DESCRIPTION })
  })

  it('leaves no carried text readable after masking with the result register, whatever is ticked', () => {
    const source = matter({
      parties: [
        party({ id: 'a', name: 'Zorvan Quillfeather w/o Orlin Bhai', order: 1 }),
        party({ id: 'b', name: 'M/s Ottowell Traders through its proprietor Ferrin Wolcott', order: 2, role: 'respondent' }),
        party({ id: 'h', name: 'Zentapur School', order: 3, role: 'other_person', hidden: true,
          description: 'Beside Zorvan Quillfeather shop.' }),
      ],
      caseDetails: { court: 'Invented High Court', bench: 'Bench Two', caseNumber: 'Writ C 17 of 2031',
        advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031' },
      impugnedOrder: { text: 'Orlin Bhai shall pay Zentapur School.', date: '2031-01-05', authority: 'Tehsildar',
        reference: 'R-1' },
      bareFacts: 'Zorvan,\nQuillfeather met Ferrin Wolcott.',
      facts: [fact('Orlin Bhai visited Zentapur School.')],
      chronology: [row('Zorvan,\nQuillfeather came.')],
    })
    const all = Object.fromEntries(KEYS.map((key) => [key, true])) as unknown as Partial<CarryPicks>
    for (const over of [{ ...all, parties: false }, {}]) {
      const out = build(source, over)
      const map = buildMaskMapFromParties(out.parties)
      const texts = carriedTexts(out)
      expect(texts.length, JSON.stringify(over)).toBeGreaterThan(0)
      for (const text of texts) {
        const masked = mask(text, map)
        expect(findUnmasked(masked, map), `${JSON.stringify(over)}: ${text}`).toEqual([])
        expect(masked, `${JSON.stringify(over)}: ${text}`).not.toMatch(/zorvan|quillfeather|orlin|bhai|ferrin|wolcott|zentapur/i)
      }
    }
  })

  it('never copies a key that is in no allow list at any level', () => {
    const extra = { futureKey: 'FUTURE' }
    const hidden = party({ id: 'h', name: 'Zentapur School', order: 2, role: 'other_person', hidden: true })
    const source = {
      ...matter({
        parties: [{ ...party({ id: 'a', name: 'Zorvan Quillfeather', order: 1 }), ...extra },
          { ...hidden, ...extra }],
        facts: [{ ...fact('Zorvan Quillfeather came.'), ...extra }],
        chronology: [{ ...row('Zorvan Quillfeather came.'), ...extra }],
        caseDetails: { court: 'Invented High Court', ...extra },
        impugnedOrder: { text: 'Zorvan Quillfeather shall leave.', date: null, authority: '', reference: '', ...extra },
      }),
      ...extra,
    } as unknown as MatterBodyV1
    const all = Object.fromEntries(KEYS.map((key) => [key, true])) as unknown as Partial<CarryPicks>
    for (const parties of [true, false]) {
      const out = build(source, { ...all, parties })
      expect(JSON.stringify(out)).not.toContain('FUTURE')
      expect(out).not.toHaveProperty('futureKey')
      expect(out.parties.some((one) => 'futureKey' in one)).toBe(false)
      expect(out.facts.some((one) => 'futureKey' in one)).toBe(false)
      expect(out.chronology.some((one) => 'futureKey' in one)).toBe(false)
      expect(out.caseDetails).not.toHaveProperty('futureKey')
      expect(out.impugnedOrder).not.toHaveProperty('futureKey')
    }
  })
})
