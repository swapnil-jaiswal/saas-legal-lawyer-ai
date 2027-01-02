// A client whose age is not certain never signs personally by default: a number that is no human age, an age that
// cannot be read, or the word minor in brackets beside the name. The paper prints the blank for the guardian.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { BLANK_DETAIL, buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { MatterBodyV1, Party } from '../matter'
import type { VakalatnamaFields } from './contract'
import { buildVakalatnama } from './build'
import { readVakalatnamaFields, understoodAgeOf, vakalatnamaGaps } from './fields'

const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const NAME = 'Invented Client'
const matter = (layout: 'new' | 'old', lang: 'en' | 'hi', over: Partial<Party>): MatterBodyV1 => {
  const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'petition', draftLanguage: lang, parties: [{ id: 'p1', role: 'petitioner', order: 1,
    name: NAME, aliases: [], description: '', ...over }], caseDetails: { court: 'Invented High Court', place: 'Invented Town' } }
  if (layout === 'new') m.paperLayout = 2
  else delete m.paperLayout
  return m
}
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' || block.kind === 'table' ? '' : block.runs.map((r) => r.text).join(''))
let n = 0
const read = (m: MatterBodyV1, kinds: VakalatnamaFields['clientKinds'] = {}) => {
  const fields: VakalatnamaFields = { ...readVakalatnamaFields(m), clients: ['p1'], clientKinds: kinds }
  const doc = buildVakalatnama({ matter: m, document: 'petition', template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    newId: () => `id${(n += 1)}` }, fields, buildPart)
  const lines = doc.sections.flatMap((s) => s.blocks.map(textOf))
  const name = m.parties[0]?.name ?? ''
  return { personal: lines.includes(name), blank: lines.some((l) => l.startsWith(name) && l.includes(BLANK_DETAIL)), gaps: vakalatnamaGaps(m, fields) }
}
const LANGS = ['en', 'hi'] as const

describe.each(['new', 'old'] as const)('the age box of a %s draft', (layout) => {
  const asks = layout === 'new' ? 'client_unanswered' : 'age_unknown'
  it.each(['2010', 'Aged 2011', '२०१०', '170', '999', '121', '17 years 6 months', 'seventeen', '16+', 'Minor', '17 yrs approx', '01/01/1890'])(
    '%j is no certain age: the blank prints and the app asks', (age) => {
      for (const lang of LANGS) expect(read(matter(layout, lang, { age })), lang).toMatchObject({ personal: false, blank: true })
      expect(read(matter(layout, 'en', { age })).gaps).toContain(asks)
    })
  it.each(['18', '45 years', '45 साल', '४५ साल', '120', '05/06/1990', ''])('%j signs personally, as before', (age) => {
    for (const lang of LANGS) expect(read(matter(layout, lang, { age })), lang).toMatchObject({ personal: true, blank: false })
    expect(read(matter(layout, 'en', { age })).gaps).not.toContain(asks)
  })
  it.each(['17', '17 साल'])('%s prints through the blank', (age) => {
    expect(read(matter(layout, 'en', { age }))).toMatchObject({ personal: false, blank: true })
    expect(read(matter(layout, 'en', { age })).gaps).toContain('guardian')
  })
})

describe('minor in brackets beside the name, the age box empty', () => {
  const MARKED = [`${NAME} (minor)`, `${NAME} (Minor)`, `${NAME} ( MINOR )`, `${NAME} [minor]`, 'कल्पित नाम (नाबालिग)', 'कल्पित नाम (अवयस्क)']
  it.each(MARKED)('%s: a new draft asks and prints the blank', (name) => {
    for (const lang of LANGS) expect(read(matter('new', lang, { name })), lang).toMatchObject({ personal: false, blank: true })
    expect(read(matter('new', 'en', { name })).gaps).toContain('client_unanswered')
  })
  it('the advocate decides: adult signs personally', () => {
    expect(read(matter('new', 'en', { name: MARKED[0] as string }), { p1: 'adult' })).toMatchObject({ personal: true })
  })
  it('an age that reads as an adult stays an adult', () => {
    expect(read(matter('new', 'en', { name: MARKED[0] as string, age: '45' }))).toMatchObject({ personal: true })
  })
  it.each(['Minor Singh', `${NAME} (Minor Irrigation Dept.)`, `${NAME} (not a minor)`, 'Invented (Miner)'])('%s is not marked: it signs as before', (name) => {
    expect(read(matter('new', 'en', { name }))).toMatchObject({ personal: true })
  })
  it('an old draft keeps its reading of the name', () => {
    expect(read(matter('old', 'en', { name: MARKED[0] as string }))).toMatchObject({ personal: true })
  })
})

describe('a date of birth at the greatest age', () => {
  const age = (written: string) => understoodAgeOf({ id: 'p1', role: 'petitioner', order: 1, name: NAME, aliases: [], description: '', age: written }, '2026-12-23')
  it('the 120th birthday itself is the last day that reads as an age', () => {
    expect(['24/12/1906', '23/12/1906', '22/12/1906', '01/12/1906', '01/01/1906', '23/12/1905'].map(age)).toEqual([119, 120, null, null, null, null])
  })
  it('a day past it prints the blank in new and old drafts', () => {
    for (const layout of ['new', 'old'] as const) {
      for (const lang of LANGS) {
        expect(read(matter(layout, lang, { age: '22/12/1906' }))).toMatchObject({ personal: false, blank: true })
        expect(read(matter(layout, lang, { age: '23/12/1906' }))).toMatchObject({ personal: true, blank: false })
      }
    }
  })
})
