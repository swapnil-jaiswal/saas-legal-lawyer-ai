import { describe, expect, it } from 'vitest'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { InterviewKey, MatterBodyV1, Party } from './matter'
import type { PartContext, PartValues, StandardPartId } from './export'
import type { DocBlock } from './document'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const party = (id: string, role: Party['role'], order: number, name: string): Party => ({ id, role, order, name, aliases: [], description: '' })

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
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
const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
})
const all = (blocks: readonly DocBlock[]) => texts(blocks).join('\n')

describe('buildPart', () => {
  it('lists petitioners, respondents and proforma in register order with the template labels', () => {
    const t = tpl()
    t.causeTitle = { ...t.causeTitle, courtLines: ['Zq Invented Court Line'], petitionerLabel: 'Zq-PetLabel',
      respondentLabel: 'Zq-ResLabel', proformaLabel: 'Zq-ProLabel', versus: 'Zq-Versus' }
    delete t.causeTitle.partyLayout   // this test is about the old labelled layout, not the numbered one
    const s = all(run('cause_title', { t }).blocks)
    const at = (x: string) => { const i = s.indexOf(x); expect(i, x).toBeGreaterThanOrEqual(0); return i }
    expect(at('Zorvan Quillfeather')).toBeLessThan(at('Mirel Tandakar'))
    expect(at('Mirel Tandakar')).toBeLessThan(at('Zq-Versus'))
    expect(at('Zq-Versus')).toBeLessThan(at('Invented First Respondent'))
    expect(at('Invented First Respondent')).toBeLessThan(at('Invented Second Respondent'))
    expect(at('Invented Second Respondent')).toBeLessThan(at('Invented Proforma Body'))
    for (const l of ['Zq-PetLabel', 'Zq-ResLabel', 'Zq-ProLabel', 'Zq Invented Court Line']) at(l)
  })

  it('fills the case number line in the cause title', () => {
    const t = tpl(); t.causeTitle = { ...t.causeTitle, caseNumberLine: 'Zq No. {{case_number}}' }
    expect(all(run('cause_title', { t }).blocks)).toContain('Zq No. Invented Case 1')
  })

  it('takes its wording from the template: changing the fixture changes the output', () => {
    const t = tpl(); t.parts = { ...t.parts, advocateBlock: { heading: 'Zq Adv Heading', lines: ['Zq Counsel {{advocate_name}}'], align: 'right' } }
    const s = all(run('advocate_block', { t }).blocks)
    expect(s).toContain('Zq Adv Heading')
    expect(s).toContain('Zq Counsel Invented Advocate')
    const t2 = tpl(); t2.parts = { ...t2.parts, advocateBlock: { heading: null, lines: ['Yy Other {{advocate_name}}'], align: 'right' } }
    const s2 = all(run('advocate_block', { t: t2 }).blocks)
    expect(s2).toContain('Yy Other Invented Advocate')
    expect(s2).not.toContain('Zq')
  })

  it('prints an empty detail as a blank to fill in by hand, never as a token', () => {
    const t = tpl(); t.parts = { ...t.parts, verification: { heading: null, lines: ['Zq Verified at {{place}} by {{deponent}}'], align: 'left' } }
    const r = run('verification_block', { t, values: { place: null } })
    expect(all(r.blocks)).toContain('Zq Verified at __________ by Zorvan Quillfeather')
    expect(all(r.blocks)).not.toContain('{{')
    expect(r.warnings.filter((x) => x.code === 'placeholder_missing')).toHaveLength(0)
  })

  it('reports a token it does not know once and still prints the blank, never the token', () => {
    const t = tpl(); t.parts = { ...t.parts, verification: { heading: null, lines: ['{{unknown_detail}} {{deponent}}'], align: 'left' } }
    const r = run('verification_block', { t })
    const text = all(r.blocks)
    expect(text).toContain('__________ Zorvan Quillfeather')
    expect(text).not.toContain('{{')
    const w = r.warnings.filter((x) => x.code === 'placeholder_missing')
    expect(w).toHaveLength(1)
    expect(w[0]?.detail?.replace(/[{}]/g, '')).toBe('unknown_detail')
    for (const warning of r.warnings) expect(warning.detail ?? '').not.toMatch(/Zorvan|Mirel|Invented/)
  })

  it('prints the case details the advocate typed, in the template lines that ask for them', () => {
    const t = tpl()
    t.parts = { ...t.parts, advocateBlock: { heading: null,
      lines: ['{{advocate_name}}', '{{advocate_enrolment}}', '{{counsel_for}}', '{{place}}', '{{date}}'], align: 'right' } }
    const m = matter({ caseDetails: { advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9',
      counselFor: 'Zq Invented Side', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030' } })
    const s = all(run('advocate_block', { t, m }).blocks)
    for (const value of ['Zq Invented Advocate', 'ENR-9-9', 'Zq Invented Side', 'Zq Invented Town', 'Zq 1 of Month, 2030']) {
      expect(s).toContain(value)
    }
    expect(s).not.toContain('{{')
    expect(run('advocate_block', { t, m }).warnings).toEqual([])
  })

  it('prints the court and the bench in the cause title and the stay title', () => {
    const m = matter({ caseDetails: { court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 42' } })
    const cause = all(run('cause_title', { m }).blocks)
    expect(cause).toContain('Zq Invented Court')
    expect(cause).toContain('Zq Invented Bench')
    expect(cause).toContain('Zq No. 42')
    const stay = all(run('stay_title', { m }).blocks)
    for (const value of ['Zq Invented Court', 'Zq Invented Bench', 'Zq No. 42']) expect(stay).toContain(value)
    expect(cause + stay).not.toContain('{{')
  })

  it('prints a blank for every detail a matter without case details leaves out', () => {
    const s = all(run('cause_title').blocks)
    expect(s).toContain('__________')   // court, bench and case number, none typed
    expect(s).not.toContain('{{')
  })

  it('skips a part whose template lines and matter data are both empty', () => {
    const t = tpl()
    t.parts = { ...t.parts, alternativeRemedy: { heading: 'Zq Alt Heading', lines: [], align: 'left' },
      earlierProceedings: { heading: 'Zq Earlier Heading', lines: [], align: 'left' } }
    expect(run('alternative_remedy', { t }).blocks).toEqual([])
    expect(run('earlier_proceedings', { t }).blocks).toEqual([])
  })

  it('renders an earlier-proceedings part when the matter has an answer for it', () => {
    const t = tpl(); t.parts = { ...t.parts, earlierProceedings: { heading: 'Zq Earlier Heading', lines: [], align: 'left' } }
    const earlier = 'earlier_proceedings' satisfies InterviewKey
    const m = matter({ caseDetails: { earlierPetition: 'filed' },   // the declaration prints only on the advocate's choice
      interview: [{ key: earlier, answer: 'Invented earlier writ was withdrawn.', notApplicable: false, answeredAt: NOW }] })
    const s = all(run('earlier_proceedings', { t, m }).blocks)
    expect(s).toContain('Zq Earlier Heading')
    expect(s).toContain('Invented earlier writ was withdrawn.')
  })

  it('prints the template heading and none when the heading is null', () => {
    const t = tpl(); t.parts = { ...t.parts, verification: { heading: 'Zq Verify Heading', lines: ['{{place}}'], align: 'left' } }
    const r = run('verification_block', { t })
    expect(r.blocks.some((b) => b.kind === 'heading' && b.runs.map((x) => x.text).join('') === 'Zq Verify Heading')).toBe(true)
    const t2 = tpl(); t2.parts = { ...t2.parts, verification: { heading: null, lines: ['{{place}}'], align: 'left' } }
    expect(run('verification_block', { t: t2 }).blocks.some((b) => b.kind === 'heading')).toBe(false)
  })

  it('uses the template alignment for the block lines', () => {
    for (const align of ['left', 'right', 'center'] as const) {
      const t = tpl(); t.parts = { ...t.parts, advocateBlock: { heading: null, lines: ['Zq {{advocate_name}}'], align } }
      const ps = run('advocate_block', { t }).blocks.filter((b) => b.kind === 'paragraph')
      expect(ps.length).toBeGreaterThan(0)
      for (const p of ps) expect(p.kind === 'paragraph' && p.align).toBe(align)
    }
  })

  it('fills the memo of parties with party names in register order', () => {
    const t = tpl(); t.parts = { ...t.parts, memoOfParties: { heading: 'Zq Memo', lines: ['{{petitioners}}', '{{respondents}}'], align: 'left' } }
    const s = all(run('memo_of_parties', { t }).blocks)
    expect(s).toContain('Zq Memo')
    expect(s.indexOf('Zorvan Quillfeather')).toBeGreaterThanOrEqual(0)
    expect(s.indexOf('Zorvan Quillfeather')).toBeLessThan(s.indexOf('Mirel Tandakar'))
    expect(s.indexOf('Invented First Respondent')).toBeLessThan(s.indexOf('Invented Second Respondent'))
  })

  it('builds the stay title from template.parts.stayTitle', () => {
    const t = tpl(); t.parts = { ...t.parts, stayTitle: { heading: 'Zq Stay Heading', lines: ['Zq In {{case_number}}'], align: 'center' } }
    const s = all(run('stay_title', { t }).blocks)
    expect(s).toContain('Zq Stay Heading')
    expect(s).toContain('Zq In Invented Case 1')
  })

  it('builds the index shell with the template title and column labels', () => {
    const t = tpl()
    t.index = { ...t.index, title: 'Zq Index Title', columns: t.index.columns.map((c, i) => ({ ...c, label: `Zq Col ${i}` })) }
    const blocks = run('index', { t }).blocks
    expect(all(blocks)).toContain('Zq Index Title')
    const table = blocks.find((b) => b.kind === 'table')
    expect(table?.kind === 'table' && table.columns.map((c) => c.label)).toEqual(t.index.columns.map((c) => c.label))
  })

  it('gives every block a unique id from newId', () => {
    const t = tpl()
    for (const id of ['cause_title', 'memo_of_parties', 'advocate_block', 'verification_block', 'stay_title'] as const) {
      const ids = run(id, { t }).blocks.map((b) => b.id)
      expect(new Set(ids).size, id).toBe(ids.length)
      for (const x of ids) expect(x).toMatch(/^id-\d+$/)
    }
  })

  it('does not mutate the matter or the template', () => {
    const m = matter(); const t = tpl()
    const before = JSON.stringify([m, t])
    run('cause_title', { m, t }); run('memo_of_parties', { m, t })
    expect(JSON.stringify([m, t])).toBe(before)
  })
})
