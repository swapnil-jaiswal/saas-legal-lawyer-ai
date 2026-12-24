// An affidavit's opening names the deponent the file knows: the detail typed in the case details, else the party
// registered as the deponent. A detail cleared to an empty string is no detail. Invented words only.
import { describe, expect, it } from 'vitest'
import { BLANK_DETAIL, buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'
import type { PartContext, PartValues, StandardPartId } from './export'
import type { DocBlock } from './document'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' }
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
    party('r1', 'respondent', 1, 'Mirel Tandakar'),
    party('d1', 'deponent', 2, 'Zorvan Quillfeather', { age: '40', parentage: 'son of Invented Father',
      address: 'Invented Lane' }),
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
})
const run = (id: StandardPartId, m: MatterBodyV1, values: Partial<PartValues>) => {
  let n = 0
  const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: { ...VALUES, ...values } }
  return buildPart(id, ctx, () => `id-${++n}`)
}
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})

describe('the affidavit opening names the registered deponent when no detail is typed', () => {
  const OPENING = 'I, Zorvan Quillfeather, aged about 40 years, son of Invented Father, resident of Invented Lane, '
    + 'the deponent, do hereby solemnly affirm and state as under:'

  it('uses the register deponent when the typed detail is an empty string', () => {
    const m = matter({ caseDetails: { deponent: '' } })
    expect(texts(run('affidavit_opening', m, { deponent: '' }).blocks)).toEqual([OPENING])
  })

  it('uses the register deponent when no detail and no part value were given', () => {
    expect(texts(run('affidavit_opening', matter(), { deponent: null }).blocks)).toEqual([OPENING])
  })

  it('keeps the typed deponent when one is given, over the register', () => {
    const m = matter({ caseDetails: { deponent: 'Mirel Tandakar' },
      parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar',
        { age: '33', parentage: 'daughter of Invented Mother', address: 'Invented Road' }),
      party('d1', 'deponent', 2, 'Zorvan Quillfeather', { age: '40' })] })
    expect(texts(run('affidavit_opening', m, { deponent: 'Mirel Tandakar' }).blocks))
      .toEqual(['I, Mirel Tandakar, aged about 33 years, daughter of Invented Mother, resident of Invented Road, '
        + 'the deponent, do hereby solemnly affirm and state as under:'])
  })

  it('keeps the blank when no deponent is typed and the register holds none', () => {
    const m = matter({ parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather')] })
    expect(texts(run('affidavit_opening', m, { deponent: null }).blocks))
      .toEqual([`I, ${BLANK_DETAIL}, aged about ${BLANK_DETAIL} years, ${BLANK_DETAIL}, resident of ${BLANK_DETAIL}, `
        + 'the deponent, do hereby solemnly affirm and state as under:'])
  })
})
