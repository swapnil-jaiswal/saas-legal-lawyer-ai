// FM4 (matterOps.ts, printedTexts.ts and the Entry form): the new details a draft carries are kept on every round
// trip, and the download gate reads exactly the new texts the file prints: the stay application's own number, the
// deponent's particulars and the parties in the stay title, and no annexure in the stay file.
import { describe, expect, it } from 'vitest'
import { parseMatterBody } from './matterOps'
import { printedTexts } from './printedTexts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' },
  parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar'),
    party('d1', 'deponent', 1, 'Rovan Selk', { age: 'Zq-age-41', parentage: 'Zq-parentage', address: 'Zq-address' })],
  facts: [], chronology: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
  annexures: [{ id: 'a1', label: 'Annexure No. 1', description: 'Zq-annexure-description', date: null, attached: true, scanned: false }],
  caseDetails: { deponent: 'Rovan Selk', applicationNumber: 'Zq-app-number', earlierPetition: 'none_filed' },
  ...over,
})
const asBody = (m: MatterBodyV1): Record<string, unknown> => JSON.parse(JSON.stringify(m)) as Record<string, unknown>

describe('FM4: a draft keeps the new details', () => {
  it('keeps the application number, the earlier-petition choice and the party particulars on a round trip', () => {
    const parsed = parseMatterBody(asBody(matter()))
    if (!parsed.ok) throw new Error(parsed.errors.join('; '))
    expect(parsed.matter.caseDetails).toMatchObject({ applicationNumber: 'Zq-app-number', earlierPetition: 'none_filed' })
    expect(parsed.matter.parties.find((p) => p.id === 'd1')).toMatchObject({ age: 'Zq-age-41', parentage: 'Zq-parentage', address: 'Zq-address' })
  })

  it('opens a draft saved before these fields exactly as before, with no particulars added', () => {
    const old = asBody(matter({ caseDetails: {}, parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather')] }))
    const parsed = parseMatterBody(old)
    if (!parsed.ok) throw new Error(parsed.errors.join('; '))
    expect(Object.keys(parsed.matter.parties[0] ?? {}).sort()).toEqual(['aliases', 'description', 'id', 'name', 'order', 'role'])
  })

  it('refuses a particular that is not text, and names the field without its value', () => {
    const body = asBody(matter())
    ;(body.parties as Record<string, unknown>[])[2]!.age = 41
    const parsed = parseMatterBody(body)
    expect(parsed.ok).toBe(false)
    if (!parsed.ok) expect(parsed.errors.join(' ')).toMatch(/age/)
  })
})

describe('FM4: the gate reads exactly what the file prints', () => {
  const texts = (m: MatterBodyV1, document: 'petition' | 'stay', t: CourtTemplateV1 | null = tpl()) =>
    printedTexts(m, document, t).map((p) => p.text)

  it('reads the application number in the stay file, and not in the petition', () => {
    expect(texts(matter(), 'stay')).toContain('Zq-app-number')
    expect(texts(matter(), 'petition')).not.toContain('Zq-app-number')
  })

  it('reads the deponent\'s particulars where the affidavit line prints them, and not when the template has no such line', () => {
    for (const document of ['petition', 'stay'] as const) {
      expect(texts(matter(), document)).toEqual(expect.arrayContaining(['Zq-age-41', 'Zq-parentage', 'Zq-address']))
    }
    const t = tpl(); delete t.parts.affidavitOpening
    expect(texts(matter(), 'petition', t)).not.toContain('Zq-age-41')
  })

  it('never reads the particulars of a party who is not the deponent printed', () => {
    const m = matter({ caseDetails: { deponent: 'Zorvan Quillfeather' } })
    expect(texts(m, 'petition')).not.toContain('Zq-age-41')
  })

  it('reads the parties\' names in the stay title that prints them through {{parties}}', () => {
    expect(texts(matter(), 'stay')).toEqual(expect.arrayContaining(['Zorvan Quillfeather', 'Mirel Tandakar']))
  })

  it('reads no annexure in the stay file, whose index lists none', () => {
    expect(texts(matter(), 'stay')).not.toContain('Zq-annexure-description')
    expect(texts(matter(), 'petition')).toContain('Zq-annexure-description')
  })
})
