import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { BLANK_DETAIL, buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { DocumentId, MatterBodyV1, Party } from '../matter'
import { translate } from '../i18n'
import type { VakalatnamaFields } from './contract'
import { clientKindOf, readVakalatnamaFields, vakalatnamaGaps, writeVakalatnamaField } from './fields'
import { buildVakalatnama } from './build'

const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const P1 = party('p1', 'petitioner', 1, 'Invented Petitioner One')
const P2 = party('p2', 'petitioner', 2, 'Invented Petitioner Two')
const R1 = party('r1', 'respondent', 1, 'Invented Respondent One')
const R2 = party('r2', 'respondent', 2, 'Invented Respondent Two')
const R3 = party('r3', 'respondent', 3, 'Invented Respondent Three')
const CASE = { court: 'Invented High Court', bench: 'Invented Bench', caseNumber: 'Writ 12 of 2026',
  advocateName: 'Invented Advocate Mira', advocateEnrolment: 'UP 0000/2020', place: 'Lucknow' }
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), paperLayout: 2, parties: [P1, P2, R1, R2, R3],
  docTypeId: 'petition', caseDetails: CASE, ...over })
const oldMatter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const m: MatterBodyV1 = { ...emptyMatter(), parties: [P1, P2, R1, R2, R3], docTypeId: 'petition', caseDetails: CASE, ...over }
  delete m.paperLayout
  return m
}
const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
let n = 0
const build = (m: MatterBodyV1, fields: Partial<VakalatnamaFields> = {}, document: DocumentId = 'petition') =>
  buildVakalatnama({ matter: m, document, template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), ...fields }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
const completeFields = { advocates: 'Invented Advocate Mira', address: 'Invented Chambers', mobile: '0000000000',
  place: 'Lucknow', date: '2026-12-23' }

describe('counsel for: a new draft ticks only a whole phrase', () => {
  const ticked = (counselFor: string, m = matter()): readonly string[] =>
    readVakalatnamaFields(matterOf(m, { caseDetails: { ...CASE, counselFor } })).clients
  const matterOf = (m: MatterBodyV1, over: Partial<MatterBodyV1>): MatterBodyV1 => ({ ...m, ...over })

  it('ticks nobody for an incomplete tail', () => {
    const m = matter({ caseDetails: { ...CASE, counselFor: 'Respondent No. 1 and Respondent' } })
    const fields = readVakalatnamaFields(m)
    expect(fields.clients).toEqual([])
    expect(vakalatnamaGaps(m, { ...fields, ...completeFields })).toContain('clients')
  })

  it('reads a Hindi side with संख्या and a Devanagari number', () => {
    expect(ticked('प्रतिवादी संख्या 2')).toEqual(['r2'])
    expect(ticked('Respondent No. २')).toEqual(['r2'])
  })

  it('ticks nobody for the words of the five S5 inputs', () => {
    for (const words of ['Counsel for the 2nd respondent', 'Respondent Nos. 1 to 3 except 2',
      'Counsel for Respondents except No. 2', 'all respondents other than Respondent No. 1', 'Counsel opposing the petitioner']) {
      expect(ticked(words), words).toEqual([])
    }
  })

  it('still ticks a whole phrase, a list, a range, and two numbered items', () => {
    expect(ticked('Counsel for the Respondents')).toEqual(['r1', 'r2', 'r3'])
    expect(ticked('Counsel for the Petitioners')).toEqual(['p1', 'p2'])
    expect(ticked('Respondent Nos. 2-3')).toEqual(['r2', 'r3'])
    expect(ticked('Respondent Nos.1 and 3.')).toEqual(['r1', 'r3'])
    expect(ticked('Respondent No. 1 and Respondent No. 2')).toEqual(['r1', 'r2'])
  })

  it('an old draft keeps the reading it was written with', () => {
    expect(ticked('Respondent No. 1 and Respondent', oldMatter())).toEqual(['r1'])
    expect(ticked('प्रतिवादी संख्या 2', oldMatter())).toEqual([])
  })
})

describe('the client choice', () => {
  const ageMatter = (age: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
    matter({ parties: [party('p1', 'petitioner', 1, 'Invented Client', { age })], ...over })
  const fieldOf = (m: MatterBodyV1, over: Partial<VakalatnamaFields> = {}): VakalatnamaFields =>
    ({ ...readVakalatnamaFields(m), ...completeFields, clients: ['p1'], ...over })

  it('an understood age sets the starting choice only: 45 is adult, 17 is a minor', () => {
    expect(clientKindOf(ageMatter('45'), ageMatter('45').parties[0] as Party, fieldOf(ageMatter('45')))).toBe('adult')
    expect(clientKindOf(ageMatter('17'), ageMatter('17').parties[0] as Party, fieldOf(ageMatter('17')))).toBe('minor')
  })

  it('age 45 prints the client personally, at the appointment and at the signature', () => {
    const m = ageMatter('45')
    const all = lines(build(m, fieldOf(m)))
    expect(all.join('\n')).not.toContain('through')
    expect(all).toContain('Invented Client')
  })

  it('age 17 prints through a blank guardian at the appointment and at the signature, and the guardian gap asks', () => {
    const m = ageMatter('17')
    const fields = fieldOf(m)
    const doc = build(m, fieldOf(m))
    const through = `Invented Client, through ${BLANK_DETAIL}`
    expect(lines(doc)).toContain(through)
    expect(lines(doc).join('\n')).toContain(`I, ${through},`)
    expect(vakalatnamaGaps(m, fields)).toContain('guardian')
    expect(vakalatnamaGaps(m, fields)).not.toContain('client_unanswered')
  })

  it('an age that cannot be read is not answered: the gap asks and the paper prints the through blank twice', () => {
    for (const age of ['17 yrs approx', 'She turns 18 next month']) {
      const m = ageMatter(age)
      const fields = fieldOf(m)
      const gaps = vakalatnamaGaps(m, fields)
      expect(gaps, age).toContain('client_unanswered')
      expect(gaps, age).not.toContain('age_unknown')
      const all = lines(build(m, fields))
      const through = `Invented Client, through ${BLANK_DETAIL}`
      expect(all, age).toContain(through)
      expect(all.join('\n'), age).toContain(`I, ${through},`)
    }
  })

  it('an empty age box keeps the older reading: personal signature and no gap for the choice', () => {
    const m = ageMatter('')
    const fields = fieldOf(m)
    const gaps = vakalatnamaGaps(m, fields)
    expect(gaps).not.toContain('client_unanswered')
    expect(gaps).not.toContain('age_unknown')
    expect(lines(build(m, fields)).join('\n')).not.toContain('through')
  })

  it('a stored adult choice with age 17 names the contradiction in a gap and prints the through blank at both places', () => {
    const m = ageMatter('17')
    const fields = fieldOf(m, { clientKinds: { p1: 'adult' } })
    const gaps = vakalatnamaGaps(m, fields)
    expect(gaps).toContain('client_age_conflict')
    expect(gaps).not.toContain('client_unanswered')
    const doc = lines(build(m, fields))
    const through = `Invented Client, through ${BLANK_DETAIL}`
    expect(doc).toContain(through)
    expect(doc.join('\n')).toContain(`I, ${through},`)
    const hindi = lines(build(ageMatter('17', { draftLanguage: 'hi' }), fields))
    expect(hindi.filter((line) => line.includes(`Invented Client, द्वारा ${BLANK_DETAIL}`))).toHaveLength(2)
    expect(hindi.join('\n')).toContain(`मैं, Invented Client, द्वारा ${BLANK_DETAIL},`)
  })

  it('a stored choice governs over the age: minor with age 45, and not answered with age 45', () => {
    const m = ageMatter('45')
    const minorFields = fieldOf(m, { clientKinds: { p1: 'minor' } })
    expect(vakalatnamaGaps(m, minorFields)).toContain('guardian')
    expect(lines(build(m, minorFields)).join('\n')).toContain(`Invented Client, through ${BLANK_DETAIL}`)
    const openFields = fieldOf(m, { clientKinds: { p1: 'not_answered' } })
    expect(vakalatnamaGaps(m, openFields)).toContain('client_unanswered')
    const doc = lines(build(m, openFields))
    expect(doc).toContain(`Invented Client, through ${BLANK_DETAIL}`)
    expect(doc.join('\n')).toContain(`I, Invented Client, through ${BLANK_DETAIL},`)
  })

  it('stores the choice with the vakalatnama fields and reads it back', () => {
    const m = ageMatter('45')
    const stored = writeVakalatnamaField(m, 'clientKinds', { p1: 'minor' })
    expect(stored['vakalatnama.clientKinds']).toBe('p1=minor')
    const back = readVakalatnamaFields({ ...m, fieldValues: stored })
    expect(back.clientKinds).toEqual({ p1: 'minor' })
    const bad = readVakalatnamaFields({ ...m, fieldValues: { 'vakalatnama.clientKinds': 'p1=other\n=minor' } })
    expect(bad.clientKinds).toEqual({})
  })

  it('an old draft ignores a stored choice: age 45 signs personally, age 17 prints through, English and Hindi', () => {
    for (const draftLanguage of ['en', 'hi'] as const) {
      const old45 = oldMatter({ draftLanguage, parties: [party('p1', 'petitioner', 1, 'Invented Client', { age: '45' })] })
      const minorChoice: VakalatnamaFields = { ...readVakalatnamaFields(old45), ...completeFields, clients: ['p1'],
        clientKinds: { p1: 'minor' } }
      const blank = draftLanguage === 'hi'
        ? `Invented Client, द्वारा ${BLANK_DETAIL}` : `Invented Client, through ${BLANK_DETAIL}`
      expect(lines(build(old45, minorChoice)).join('\n'), draftLanguage).not.toContain(blank)
      const old17 = oldMatter({ draftLanguage, parties: [party('p1', 'petitioner', 1, 'Invented Client', { age: '17' })] })
      const adultChoice: VakalatnamaFields = { ...readVakalatnamaFields(old17), ...completeFields, clients: ['p1'],
        clientKinds: { p1: 'adult' } }
      const doc = lines(build(old17, adultChoice))
      expect(doc, draftLanguage).toContain(blank)
      expect(vakalatnamaGaps(old17, adultChoice), draftLanguage).not.toContain('client_age_conflict')
    }
  })

  it('a Hindi paper prints the through blank in Hindi', () => {
    const m = ageMatter('17 yrs approx', { draftLanguage: 'hi' })
    const all = lines(build(m, { clients: ['p1'] })).join('\n')
    expect(all).toContain(`द्वारा ${BLANK_DETAIL}`)
  })

  it('an old draft warns about an unreadable age as before, and prints the blank instead of a personal signature', () => {
    const m = oldMatter({ parties: [party('p1', 'petitioner', 1, 'Invented Client', { age: '17 yrs approx' })] })
    const fields: VakalatnamaFields = { ...readVakalatnamaFields(m), ...completeFields, clients: ['p1'] }
    const gaps = vakalatnamaGaps(m, fields)
    expect(gaps).toContain('age_unknown')
    expect(gaps).not.toContain('client_unanswered')
    expect(lines(build(m, fields)).join('\n')).toContain(`through ${BLANK_DETAIL}`)
  })

  it('the new gap sentences are in English and Hindi', () => {
    const en = translate('en', 'vakalatnama.client_unanswered_gap', { name: 'Invented Client' })
    const hi = translate('hi', 'vakalatnama.client_unanswered_gap', { name: 'Invented Client' })
    expect(en).toContain('through __________')
    expect(hi).toContain('द्वारा __________')
    expect(translate('hi', 'vakalatnama.client_age_conflict_gap', { name: 'Invented Client' })).toContain('Invented Client')
  })
})
