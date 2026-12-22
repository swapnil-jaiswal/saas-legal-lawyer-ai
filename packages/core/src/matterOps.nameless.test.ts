// A party row with no name must not lock a draft: a body already saved with a nameless row opens again, and every
// reader skips the empty row instead of crashing or printing a stray separator.
import { describe, expect, it } from 'vitest'
import { causeTitle, emptyMatter, parseMatterBody } from './matterOps'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'
import type { PartContext, PartValues, StandardPartId } from './export'
import type { DocBlock } from './document'

const nameless = (id: string, role: Party['role'], order: number, name = ''): Party =>
  ({ id, role, order, name, aliases: [], description: '', roleChosen: false })
const named = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' }
function run(id: StandardPartId, m: MatterBodyV1, t: CourtTemplateV1 = tpl()) {
  let n = 0
  const ctx: PartContext = { matter: m, template: t, labels: new Map(), values: VALUES }
  return buildPart(id, ctx, () => `id-${++n}`)
}
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})

describe('parseMatterBody with a nameless party', () => {
  it('opens a stored body that holds a nameless party, and reads it back the same after a save', () => {
    const stored = { ...emptyMatter(), parties: [nameless('p0', 'petitioner', 1), named('p1', 'petitioner', 2, 'Zorvan Quillfeather')] }
    const read = parseMatterBody(stored as unknown as Record<string, unknown>)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.parties[0]).toMatchObject({ id: 'p0', name: '', roleChosen: false })
    const again = parseMatterBody(JSON.parse(JSON.stringify(read.matter)) as Record<string, unknown>)
    expect(again).toEqual(read)
  })

  it('accepts an empty or whitespace-only name', () => {
    for (const name of ['', ' ', '   ', '\n\t']) {
      const body = { ...emptyMatter(), parties: [nameless('p0', 'other_person', 1, name)] }
      const read = parseMatterBody(body as unknown as Record<string, unknown>)
      expect(read.ok, JSON.stringify(name)).toBe(true)
    }
  })

  it('keeps every other party check as strict as it was', () => {
    const cases: readonly { party: unknown; error: string }[] = [
      { party: { role: 'petitioner', order: 1, name: '', aliases: [], description: '' }, error: 'parties[0].id is required' },
      { party: { id: 'p0', role: 'owner', order: 1, name: '', aliases: [], description: '' }, error: 'parties[0].role is not one of petitioner, respondent, proforma_respondent, deponent, other_person' },
      { party: { id: 'p0', role: 'petitioner', order: 1, name: 7, aliases: [], description: '' }, error: 'parties[0].name is not text' },
      { party: 'not an object', error: 'parties[0] is not an object' },
    ]
    for (const c of cases) {
      const read = parseMatterBody({ ...emptyMatter(), parties: [c.party] } as unknown as Record<string, unknown>)
      expect(read.ok).toBe(false)
      if (!read.ok) expect(read.errors).toContain(c.error)
    }
  })
})

describe('cause title and export with a nameless party', () => {
  it('leaves an empty row out of the cause title sides', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), parties: [
      nameless('p0', 'petitioner', 1), named('p1', 'petitioner', 2, 'Zorvan Quillfeather'),
      nameless('p2', 'respondent', 3),
    ] }
    const title = causeTitle(m)
    expect(title.petitioners.map((p) => p.name)).toEqual(['Zorvan Quillfeather'])
    expect(title.respondents).toEqual([])
    expect(title.proforma).toEqual([])
  })

  it('prints no stray versus or blank party line in the flat cause title layout', () => {
    const t = tpl()
    t.causeTitle = { ...t.causeTitle, courtLines: ['Zq Invented Court Line'], petitionerLabel: 'Zq-PetLabel',
      respondentLabel: 'Zq-ResLabel', proformaLabel: 'Zq-ProLabel', versus: 'Zq-Versus' }
    delete t.causeTitle.partyLayout
    const m: MatterBodyV1 = { ...emptyMatter(), parties: [
      nameless('p0', 'petitioner', 1), named('r1', 'respondent', 2, 'Invented First Respondent'),
    ] }
    const lines = texts(run('cause_title', m, t).blocks)
    expect(lines.join('\n')).toContain('Invented First Respondent')
    expect(lines).not.toContain('Zq-Versus')
    expect(lines.some((line) => line.trim() === 'Zq-PetLabel' || line.trim() === 'Zq-PetLabel:')).toBe(false)
  })

  it('prints no stray versus or blank party line in the numbered cause title layout', () => {
    const t = tpl()
    const layout = t.causeTitle.partyLayout
    expect(layout).toBeDefined()
    const m: MatterBodyV1 = { ...emptyMatter(), parties: [
      nameless('p0', 'respondent', 1), named('p1', 'petitioner', 2, 'Zorvan Quillfeather'),
    ] }
    const lines = texts(run('cause_title', m, t).blocks)
    expect(lines.join('\n')).toContain('Zorvan Quillfeather')
    expect(lines.join('\n')).not.toContain((t.causeTitle.versus ?? '').trim() === '' ? '\u0000' : t.causeTitle.versus)
    expect(lines.every((line) => line.trim() !== '')).toBe(true)
  })
})
