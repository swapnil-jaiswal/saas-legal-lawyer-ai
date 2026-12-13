// FM1 (parts.ts): the numbered cause title and memo of parties, the stay title with its own number and the in re line,
// the deponent's opening line and signature, the prayer's opening line and the advocate's choice on an earlier
// petition. Every word comes from the template data; a value the advocate did not enter prints as the blank.
import { describe, expect, it } from 'vitest'
import { buildPart, BLANK_DETAIL } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'
import type { PartContext, PartValues, StandardPartId } from './export'
import type { DocBlock, DocParagraph } from './document'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: true, interimRelief: '' },
  parties: [   // stored out of register order on purpose
    party('r2', 'respondent', 2, 'Invented Second Respondent'),
    party('p2', 'petitioner', 2, 'Mirel Tandakar'),
    party('x1', 'proforma_respondent', 1, 'Invented Proforma Body'),
    party('r1', 'respondent', 1, 'Invented First Respondent'),
    party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
})
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' }

function run(id: StandardPartId, o: { t?: CourtTemplateV1; m?: MatterBodyV1; values?: Partial<PartValues> } = {}) {
  let n = 0
  const ctx: PartContext = { matter: o.m ?? matter(), template: o.t ?? tpl(), labels: new Map(), values: { ...VALUES, ...o.values } }
  return buildPart(id, ctx, () => `id-${++n}`)
}
const paras = (blocks: readonly DocBlock[]): DocParagraph[] =>
  blocks.filter((b): b is DocParagraph => b.kind === 'paragraph' || b.kind === 'heading')
const texts = (blocks: readonly DocBlock[]): string[] => paras(blocks).map((p) => p.runs.map((r) => r.text).join(''))

const NUMBERED = ['1. Zorvan Quillfeather', '2. Mirel Tandakar', '\u2026Petitioner(s)', 'VERSUS',
  '1. Invented First Respondent', '2. Invented Second Respondent', '\u2026Respondent(s)',
  '3. Invented Proforma Body', '\u2026Proforma Respondent(s)']

describe('FM1 point 4: numbered parties with the side named once at the right', () => {
  it('prints the cause title as numbered parties, the side label after each side and VERSUS between', () => {
    const out = run('cause_title')
    expect(texts(out.blocks)).toEqual(['__________', '__________', 'Invented Case 1', ...NUMBERED])
    expect(out.warnings).toEqual([])
    expect(texts(out.blocks).some((x) => /Petitioner:|Respondent:/.test(x))).toBe(false)
  })

  it('sets the party lines at partyAlign, the side labels at sideAlign and VERSUS at the title alignment', () => {
    const t = tpl()
    const layout = t.causeTitle.partyLayout
    if (layout === undefined) throw new Error('the data carries a party layout')
    t.causeTitle.partyLayout = { ...layout, partyAlign: 'justify', sideAlign: 'right' }
    const ps = paras(run('cause_title', { t }).blocks)
    const at = (text: string) => ps.find((p) => p.runs.map((r) => r.text).join('') === text)?.align
    expect(at('1. Zorvan Quillfeather')).toBe('justify')
    expect(at('\u2026Petitioner(s)')).toBe('right')
    expect(at('VERSUS')).toBe(t.causeTitle.align)
  })

  it('reads the number pattern and the side words from the data, never from code', () => {
    const t = tpl()
    t.causeTitle.partyLayout = { number: '({n})', partyAlign: 'left', sideAlign: 'right', petitionerSide: 'Zq-Pet',
      respondentSide: 'Zq-Res', proformaSide: 'Zq-Pro' }
    t.causeTitle.versus = 'Zq-v'
    expect(texts(run('cause_title', { t }).blocks).slice(3)).toEqual(['(1) Zorvan Quillfeather', '(2) Mirel Tandakar',
      'Zq-Pet', 'Zq-v', '(1) Invented First Respondent', '(2) Invented Second Respondent', 'Zq-Res',
      '(3) Invented Proforma Body', 'Zq-Pro'])
  })

  it('keeps the old "<label>: <name>" lines for a template without a party layout', () => {
    const t = tpl(); delete t.causeTitle.partyLayout
    expect(texts(run('cause_title', { t }).blocks)).toContain(`${t.causeTitle.petitionerLabel}: Zorvan Quillfeather`)
  })

  it('leaves out a side label and VERSUS when the other side is empty, and a party with no name', () => {
    const m = matter({ parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p2', 'petitioner', 2, '  ')] })
    expect(texts(run('cause_title', { m }).blocks).slice(3)).toEqual(['1. Zorvan Quillfeather', '\u2026Petitioner(s)'])
  })

  it('numbers the memo of parties the same way under its heading', () => {
    const out = run('memo_of_parties')
    expect(texts(out.blocks)).toEqual(['MEMO OF PARTIES', ...NUMBERED])
    expect(out.warnings).toEqual([])
  })
})

describe('FM1 point 2: the stay application has its own title', () => {
  it('prints the court, its own number line, the in re line, the writ number and the numbered parties', () => {
    const m = matter({ caseDetails: { court: 'Invented Court', bench: 'Invented Bench', applicationNumber: 'Zq-App-7' } })
    const out = run('stay_title', { m })
    expect(texts(out.blocks)).toEqual(['Invented Court', 'Invented Bench', 'Civil Misc. Stay Application No. Zq-App-7',
      'In re:', 'Invented Case 1', ...NUMBERED])
    expect(out.warnings).toEqual([])
  })

  it('prints the blank for a number the advocate has not entered, never the writ number', () => {
    const lines = texts(run('stay_title').blocks)
    expect(lines).toContain(`Civil Misc. Stay Application No. ${BLANK_DETAIL}`)
    expect(lines.filter((x) => x.includes('Invented Case 1'))).toEqual(['Invented Case 1'])
  })
})

describe('FM1 point 7: the deponent opens and signs the affidavit; Place and Date are labelled', () => {
  const withDeponent = (over: Partial<Party> = {}) => matter({ parties: [...matter().parties,
    party('d1', 'deponent', 1, 'Zorvan Quillfeather', over)] })

  it('names the deponent with age, parentage and address from the register', () => {
    const m = withDeponent({ age: '40', parentage: 'son of Invented Father', address: 'Invented Village, Invented District' })
    const out = run('affidavit_opening', { m })
    expect(texts(out.blocks)).toEqual(['I, Zorvan Quillfeather, aged about 40 years, son of Invented Father, resident of '
      + 'Invented Village, Invented District, the deponent, do hereby solemnly affirm and state as under:'])
    expect(paras(out.blocks)[0]?.label).toBeNull()
    expect(out.warnings).toEqual([])
  })

  it('prints the blank rule for every particular the register does not hold, and invents nothing', () => {
    const out = run('affidavit_opening', { m: withDeponent({ age: '  ' }) })
    expect(texts(out.blocks)).toEqual([`I, Zorvan Quillfeather, aged about ${BLANK_DETAIL} years, ${BLANK_DETAIL}, resident of `
      + `${BLANK_DETAIL}, the deponent, do hereby solemnly affirm and state as under:`])
    expect(out.warnings).toEqual([])
  })

  it('never takes the particulars of a party whose name is not the deponent printed', () => {
    const m = matter({ parties: [party('d1', 'deponent', 1, 'Rovan Selk', { age: '55', parentage: 'Zq-not-this', address: 'Zq-not-here' })] })
    const line = texts(run('affidavit_opening', { m }).blocks).join('')
    expect(line).not.toMatch(/55|Zq-not/)
  })

  it('prints the DEPONENT signature line at the template alignment', () => {
    const ps = paras(run('deponent_signature').blocks)
    expect(ps.map((p) => p.runs.map((r) => r.text).join(''))).toEqual(['DEPONENT'])
    expect(ps[0]?.align).toBe('right')
  })

  it('labels Place and Date in the verification and the advocate block', () => {
    expect(texts(run('verification_block').blocks)).toEqual(['VERIFICATION', 'Place: Invented Town', 'Date: 2030-01-10'])
    expect(texts(run('advocate_block').blocks)).toEqual(['Invented Advocate', 'ENR-0-0', BLANK_DETAIL,
      'Place: Invented Town', 'Date: 2030-01-10'])
  })

  it('prints nothing for a block the template does not carry', () => {
    const t = tpl()
    delete t.parts.affidavitOpening; delete t.parts.deponentSignature; delete t.parts.prayerLead
    for (const id of ['affidavit_opening', 'deponent_signature', 'prayer_lead'] as const) {
      expect(run(id, { t })).toEqual({ blocks: [], warnings: [] })
    }
  })
})

describe('FM1 point 6: the prayer opens with an unnumbered line', () => {
  it('prints the lead line from the data without a label', () => {
    const ps = paras(run('prayer_lead').blocks)
    expect(ps.map((p) => p.runs.map((r) => r.text).join(''))).toEqual(
      ["It is, therefore, most respectfully prayed that this Hon'ble Court may be pleased to:"])
    expect(ps[0]?.label).toBeNull()
  })
})

describe('FM1 point 10: the declaration on an earlier petition follows the advocate\'s choice', () => {
  it('prints the statement only when the advocate chose none_filed', () => {
    const m = matter({ caseDetails: { earlierPetition: 'none_filed' } })
    expect(texts(run('earlier_proceedings', { m }).blocks)).toEqual([
      "No earlier petition on this cause has been filed by the petitioners in this Hon'ble Court or in any other court."])
  })

  it('prints the recorded cases, not the statement, when the advocate chose filed', () => {
    const m = matter({ caseDetails: { earlierPetition: 'filed' }, earlierProceedingRefs: ['Zq earlier case 1'] })
    const lines = texts(run('earlier_proceedings', { m }).blocks)
    expect(lines).toEqual(['Zq earlier case 1'])
  })

  it('prints nothing while the choice is unset or holds any other text', () => {
    for (const earlierPetition of [undefined, '', 'yes', 'NONE_FILED']) {
      const m = matter({ caseDetails: earlierPetition === undefined ? {} : { earlierPetition }, earlierProceedingRefs: ['Zq earlier case 1'] })
      expect(run('earlier_proceedings', { m }).blocks).toEqual([])
    }
  })
})
