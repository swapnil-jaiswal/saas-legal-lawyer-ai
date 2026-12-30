// The stay title prints its own label once, whatever form of the stay application's label the advocate typed in the
// number box. Invented words only.
import { describe, expect, it } from 'vitest'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'
import type { PartContext, PartValues } from './export'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
// A new draft (paperLayout 2): the wider stay-label rule drops the short C.M. / CMA labels in a new paper alone.
const matter = (applicationNumber: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  caseDetails: { applicationNumber },
})
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' }
const lines = (applicationNumber: string): string[] => {
  let n = 0
  const ctx: PartContext = { matter: matter(applicationNumber), template: tpl(), labels: new Map(), values: VALUES }
  return buildPart('stay_title', ctx, () => `id-${++n}`).blocks.flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading'
    ? [b.runs.map((r) => r.text).join('')] : []))
}

describe('the stay title prints the application label once', () => {
  it('keeps the typed number when it carries the label without No.', () => {
    expect(lines('Stay Application 12')).toContain('Civil Misc. Stay Application No. 12')
    expect(lines('Civil Misc. Stay Application 12')).toContain('Civil Misc. Stay Application No. 12')
  })

  it('strips the whole label word or nothing', () => {
    expect(lines('Stay Applications 4 and 5')).toContain('Civil Misc. Stay Application No. 4 and 5')
    expect(lines('Stay Application Nos. 4-5')).toContain('Civil Misc. Stay Application No. 4-5')
    expect(lines('Stay Application Not Filed')).toContain('Civil Misc. Stay Application No. Not Filed')
  })

  it('strips the short C.M. and Civil Misc. Application labels typed in the number box', () => {
    for (const input of ['C.M. Application No. 12', 'Civil Misc. Application No. 12',
      'C.M. Stay Application No. 12', 'C.M.A. No. 12', 'CMA 12']) {
      expect(lines(input), input).toContain('Civil Misc. Stay Application No. 12')
    }
    const delhi = structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1
    for (const input of ['C.M. Application No. 12', 'Civil Misc. Application No. 12',
      'C.M. Stay Application No. 12', 'C.M.A. No. 12', 'CMA 12']) {
      let n = 0
      const ctx: PartContext = { matter: matter(input), template: delhi, labels: new Map(), values: VALUES }
      const out = buildPart('stay_title', ctx, () => `id-${++n}`).blocks.flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading'
        ? [b.runs.map((r) => r.text).join('')] : []))
      expect(out, input).toContain('C.M. Application No. 12')
    }
  })

  it('strips a label whose No. has no space after it', () => {
    for (const input of ['C.M. Application No.12', 'C.M.A. No.12', 'CMA No.12']) {
      expect(lines(input), input).toContain('Civil Misc. Stay Application No. 12')
    }
    const delhi = structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1
    for (const input of ['C.M. Application No.12', 'C.M.A. No.12', 'CMA No.12']) {
      let n = 0
      const ctx: PartContext = { matter: matter(input), template: delhi, labels: new Map(), values: VALUES }
      const out = buildPart('stay_title', ctx, () => `id-${++n}`).blocks.flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading'
        ? [b.runs.map((r) => r.text).join('')] : []))
      expect(out, input).toContain('C.M. Application No. 12')
    }
  })

  it('keeps the prefix of a number that is not the stay application label', () => {
    for (const input of ['Civil Misc. Writ Petition No. 1234 of 2024', 'C.M. Appeal No. 12',
      'C.M. Petition No. 12', 'CMA/12/2026']) {
      expect(lines(input), input).toContain(`Civil Misc. Stay Application No. ${input}`)
    }
    const delhi = structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1
    for (const input of ['Civil Misc. Writ Petition No. 1234 of 2024', 'C.M. Appeal No. 12',
      'C.M. Petition No. 12', 'CMA/12/2026']) {
      let n = 0
      const ctx: PartContext = { matter: matter(input), template: delhi, labels: new Map(), values: VALUES }
      const out = buildPart('stay_title', ctx, () => `id-${++n}`).blocks.flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading'
        ? [b.runs.map((r) => r.text).join('')] : []))
      expect(out, input).toContain(`C.M. Application No. ${input}`)
    }
  })

  it('keeps the number alone and the forms already handled', () => {
    for (const input of ['12', 'Stay Application No. 12', 'Civil Misc. Stay Application No. 12',
      'stay application number 12']) {
      expect(lines(input), input).toContain('Civil Misc. Stay Application No. 12')
    }
  })
})
