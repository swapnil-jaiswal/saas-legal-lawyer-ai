// FM1 (parts.ts): the numbered cause title and memo of parties, the stay title with its own number and the in re line,
// the deponent's opening line and signature, the prayer's opening line and the advocate's choice on an earlier
// petition. Every word comes from the template data; a value the advocate did not enter prints as the blank.
import { describe, expect, it } from 'vitest'
import { buildPart, BLANK_DETAIL } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import { TEMPLATE_PLACEHOLDERS } from './courtFormat'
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

  it('prints a labelled hand-fill blank for the court and bench of a new draft', () => {
    const out = run('cause_title', { m: matter({ paperLayout: 2 }) })
    expect(texts(out.blocks)).toEqual(['Court: __________', 'Bench: __________', 'Invented Case 1', ...NUMBERED])
    expect(out.warnings).toEqual([])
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

  it('says "the petitioner" for a single petitioner, in English and in a Hindi draft, and keeps "the petitioners" for two', () => {
    const single = matter({
      paperLayout: 2,
      parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p2', 'petitioner', 2, '   '),
        party('r1', 'respondent', 1, 'Invented First Respondent')],
      caseDetails: { earlierPetition: 'none_filed' },
    })
    expect(texts(run('earlier_proceedings', { m: single }).blocks)).toEqual([
      "No earlier petition on this cause has been filed by the petitioner in this Hon'ble Court or in any other court."])
    const two = matter({ caseDetails: { earlierPetition: 'none_filed' } })
    expect(texts(run('earlier_proceedings', { m: two }).blocks)).toEqual([
      "No earlier petition on this cause has been filed by the petitioners in this Hon'ble Court or in any other court."])
    const hindi = matter({
      paperLayout: 2,
      parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Invented First Respondent')],
      caseDetails: { earlierPetition: 'none_filed' }, draftLanguage: 'hi',
    })
    expect(texts(run('earlier_proceedings', { m: hindi }).blocks)).toEqual([
      "No earlier petition on this cause has been filed by the petitioner in this Hon'ble Court or in any other court."])
  })

  it('counts one row that names several petitioners as several, but not a firm or a ministry with "and"', () => {
    const single = (name: string) => matter({
      paperLayout: 2,
      parties: [party('p1', 'petitioner', 1, name), party('r1', 'respondent', 1, 'Invented First Respondent')],
      caseDetails: { earlierPetition: 'none_filed' },
    })
    const several = ['Zorvan Quillfeather and others', 'Zorvan Quillfeather & Ors.',
      'Zorvan Quillfeather and Ors.', 'Zorvan Quillfeather and another',
      'Zorvan Quillfeather and Mirel Tandakar', 'ज़ोरवन क्विलफ़ेदर व अन्य', 'ज़ोरवन क्विलफ़ेदर एवं अन्य']
    for (const name of several)
      expect(texts(run('earlier_proceedings', { m: single(name) }).blocks), name).toEqual([
        "No earlier petition on this cause has been filed by the petitioners in this Hon'ble Court or in any other court."])
    for (const name of ['Quill and Sons', 'Ministry of Health and Family Welfare'])
      expect(texts(run('earlier_proceedings', { m: single(name) }).blocks), name).toEqual([
        "No earlier petition on this cause has been filed by the petitioner in this Hon'ble Court or in any other court."])
  })
})

// ---------------------------------------------------------------------------------------------------------------
// Added with the fix: what the tests above do not cover, in both directions — what must change and what must not.
const AT = '2030-01-10T10:00:00.000Z'

describe('FM1: the party block numbers what prints, and nothing else', () => {
  it('passes over a party the advocate has not named without spending a number', () => {
    const m = matter({ parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p2', 'petitioner', 2, '   '),
      party('p3', 'petitioner', 3, 'Mirel Tandakar'), party('r1', 'respondent', 1, 'Invented First Respondent')] })
    expect(texts(run('cause_title', { m }).blocks).slice(3)).toEqual(['1. Zorvan Quillfeather', '2. Mirel Tandakar',
      '\u2026Petitioner(s)', 'VERSUS', '1. Invented First Respondent', '\u2026Respondent(s)'])
  })

  it('prints a name without the spaces the register kept around it', () => {
    const m = matter({ parties: [party('p1', 'petitioner', 1, '  Zorvan Quillfeather  ')] })
    expect(texts(run('cause_title', { m }).blocks).slice(3)).toEqual(['1. Zorvan Quillfeather', '\u2026Petitioner(s)'])
  })

  it('breaks a tie in the register order by id, as every other reader does', () => {
    const m = matter({ parties: [party('z', 'petitioner', 1, 'Invented Tie One'), party('a', 'petitioner', 1, 'Invented Tie Two')] })
    expect(texts(run('cause_title', { m }).blocks).slice(3)).toEqual(['1. Invented Tie Two', '2. Invented Tie One',
      '\u2026Petitioner(s)'])
  })

  it('prints a number pattern that holds no {n} as the data writes it', () => {
    const t = tpl()
    t.causeTitle.partyLayout = { number: '(i)', partyAlign: 'left', sideAlign: 'right', petitionerSide: 'Zq-Pet',
      respondentSide: 'Zq-Res', proformaSide: 'Zq-Pro' }
    expect(texts(run('cause_title', { t }).blocks).slice(3)).toEqual(['(i) Zorvan Quillfeather', '(i) Mirel Tandakar',
      'Zq-Pet', 'VERSUS', '(i) Invented First Respondent', '(i) Invented Second Respondent', 'Zq-Res',
      '(i) Invented Proforma Body', 'Zq-Pro'])
  })

  it('replaces every {n} in the number pattern', () => {
    const t = tpl()
    t.causeTitle.partyLayout = { number: '{n}) {n}.', partyAlign: 'left', sideAlign: 'right', petitionerSide: 'Zq-Pet',
      respondentSide: 'Zq-Res', proformaSide: 'Zq-Pro' }
    expect(texts(run('cause_title', { t }).blocks)).toContain('1) 1. Zorvan Quillfeather')
    expect(texts(run('cause_title', { t }).blocks)).toContain('2) 2. Mirel Tandakar')
  })

  it('prints no side label and no VERSUS for a matter with no party at all', () => {
    expect(texts(run('cause_title', { m: matter({ parties: [] }) }).blocks))
      .toEqual(['__________', '__________', 'Invented Case 1'])
    expect(texts(run('cause_title', { m: matter({ parties: [], paperLayout: 2 }) }).blocks))
      .toEqual(['Court: __________', 'Bench: __________', 'Invented Case 1'])
  })

  it('prints no VERSUS when the data has no word for it, and no petitioner label without a petitioner', () => {
    const t = tpl(); t.causeTitle.versus = '   '
    expect(texts(run('cause_title', { t }).blocks).slice(3)).toEqual(['1. Zorvan Quillfeather', '2. Mirel Tandakar',
      '\u2026Petitioner(s)', '1. Invented First Respondent', '2. Invented Second Respondent', '\u2026Respondent(s)',
      '3. Invented Proforma Body', '\u2026Proforma Respondent(s)'])
    const noPetitioner = matter({ parties: [party('r1', 'respondent', 1, 'Invented First Respondent')] })
    expect(texts(run('cause_title', { m: noPetitioner }).blocks).slice(3))
      .toEqual(['1. Invented First Respondent', '\u2026Respondent(s)'])
  })

  it('numbers the proforma respondents from 1 and labels only them when no respondent is named', () => {
    const m = matter({ parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('x1', 'proforma_respondent', 1, 'Invented Proforma Body')] })
    expect(texts(run('cause_title', { m }).blocks).slice(3)).toEqual(['1. Zorvan Quillfeather', '\u2026Petitioner(s)',
      'VERSUS', '1. Invented Proforma Body', '\u2026Proforma Respondent(s)'])
  })

  it('sets the party block as paragraphs with no label, not as headings', () => {
    const out = run('cause_title')
    const body = out.blocks.filter((b) => b.kind !== 'heading')
    expect(body.length).toBe(out.blocks.length)
    for (const p of paras(out.blocks).slice(3)) {
      expect(p.kind).toBe('paragraph')
      expect(p.label).toBeNull()
      expect(p.bookmark).toBeNull()
    }
  })

  it('prints one side alone on a {{petitioners}} line and both sides on a {{respondents}} line', () => {
    const t = tpl()
    t.parts = { ...t.parts, memoOfParties: { heading: null, lines: ['{{petitioners}}', '{{respondents}}'], align: 'left' } }
    expect(texts(run('memo_of_parties', { t }).blocks)).toEqual(['1. Zorvan Quillfeather', '2. Mirel Tandakar',
      '\u2026Petitioner(s)', '1. Invented First Respondent', '2. Invented Second Respondent', '\u2026Respondent(s)',
      '3. Invented Proforma Body', '\u2026Proforma Respondent(s)'])
  })

  it('prints the same party-list blocks when the known placeholders carry spaces inside their braces', () => {
    const plain = tpl();
    plain.parts = { ...plain.parts, memoOfParties: { heading: null,
      lines: ['{{parties}}', '{{petitioners}}', '{{respondents}}'], align: 'left' } };
    const spaced = tpl();
    spaced.parts = { ...spaced.parts, memoOfParties: { heading: null,
      lines: ['{{ parties }}', '{{ petitioners }}', '{{ respondents }}'], align: 'left' },
      stayTitle: { ...spaced.parts.stayTitle, lines: ['{{ parties }}'] } };
    const stayPlain = tpl();
    stayPlain.parts = { ...stayPlain.parts, stayTitle: { ...stayPlain.parts.stayTitle, lines: ['{{parties}}'] } };
    expect(texts(run('memo_of_parties', { t: spaced }).blocks))
      .toEqual(texts(run('memo_of_parties', { t: plain }).blocks));
    expect(texts(run('stay_title', { t: spaced }).blocks))
      .toEqual(texts(run('stay_title', { t: stayPlain }).blocks));
  });

  it('prints the flat lists, both sides, for a template that carries no party layout', () => {
    const t = tpl(); delete t.causeTitle.partyLayout
    t.parts = { ...t.parts, memoOfParties: { heading: null, lines: ['{{parties}}', '{{petitioners}}'], align: 'left' } }
    expect(texts(run('memo_of_parties', { t }).blocks)).toEqual(['Zorvan Quillfeather', 'Mirel Tandakar',
      'Invented First Respondent', 'Invented Second Respondent', 'Invented Proforma Body', 'Zorvan Quillfeather',
      'Mirel Tandakar'])
  })

  it('prints the numbered block in the stay title under the in re line', () => {
    expect(texts(run('stay_title').blocks).slice(5)).toEqual(NUMBERED)
  })

  it('builds the same block twice, with nothing kept from the call before', () => {
    const first = texts(run('cause_title').blocks)
    run('memo_of_parties'); run('cause_title', { m: matter({ parties: [] }) })
    expect(texts(run('cause_title').blocks)).toEqual(first)
  })

  it('prints a name exactly as the register holds it, even one that looks like the data', () => {
    const m = matter({ parties: [party('p1', 'petitioner', 1, 'Invented {n} {{place}} Body')] })
    expect(texts(run('cause_title', { m }).blocks).slice(3))
      .toEqual(['1. Invented {n} {{place}} Body', '\u2026Petitioner(s)'])
  })
})

describe("FM1: no placeholder a template may hold is left as the blank or reported missing", () => {
  const all = TEMPLATE_PLACEHOLDERS.join(' \u00b7 ')
  const everyLine = (): CourtTemplateV1 => {
    const t = tpl()
    const spec = { heading: null, lines: [all], align: 'left' as const }
    t.parts = { ...t.parts, memoOfParties: spec, earlierProceedings: spec, alternativeRemedy: spec, advocateBlock: spec,
      verification: spec, stayTitle: spec, affidavitOpening: spec, deponentSignature: spec, prayerLead: spec,
      noEarlierPetition: spec }
    t.causeTitle = { ...t.causeTitle, courtLines: [all], caseNumberLine: all }
    return t
  }

  it('fills every placeholder in a line and reports none, in every part that prints lines', () => {
    const t = everyLine()
    const m = matter({ caseDetails: { earlierPetition: 'filed' } })
    const ids = ['cause_title', 'memo_of_parties', 'earlier_proceedings', 'alternative_remedy', 'advocate_block',
      'verification_block', 'stay_title', 'affidavit_opening', 'deponent_signature', 'prayer_lead'] as const
    for (const id of ids) {
      const out = run(id, { t, m })
      expect(out.warnings, id).toEqual([])
      const printed = texts(out.blocks).join('\n')
      expect(printed, id).not.toContain('{{')
      expect(printed, id).not.toContain('[object Object]')
    }
  })

  it('fills every placeholder for a draft with no case details, and still reports none missing', () => {
    const t = everyLine()
    for (const id of ['memo_of_parties', 'alternative_remedy', 'advocate_block', 'verification_block',
      'affidavit_opening', 'deponent_signature', 'prayer_lead'] as const) {
      const out = run(id, { t })
      expect(out.warnings, id).toEqual([])
      expect(texts(out.blocks).join('\n'), id).not.toContain('{{')
    }
  })
})

describe('FM1: the deponent is the name the file prints', () => {
  it('takes its particulars from the name the case details print, over the part values', () => {
    const m = matter({ caseDetails: { deponent: 'Mirel Tandakar' }, parties: [
      party('p1', 'petitioner', 1, 'Zorvan Quillfeather', { age: '40', parentage: 'Zq-not-this', address: 'Zq-not-here' }),
      party('p2', 'petitioner', 2, 'Mirel Tandakar', { age: '33', parentage: 'daughter of Invented Mother',
        address: 'Invented Lane' })] })
    expect(texts(run('affidavit_opening', { m }).blocks)).toEqual(['I, Mirel Tandakar, aged about 33 years, daughter of '
      + 'Invented Mother, resident of Invented Lane, the deponent, do hereby solemnly affirm and state as under:'])
  })

  it('prefers the party registered as the deponent when two share the printed name', () => {
    const m = matter({ parties: [
      party('p1', 'petitioner', 1, 'Zorvan Quillfeather', { age: '40' }),
      party('d1', 'deponent', 2, 'Zorvan Quillfeather', { age: '41' })] })
    expect(texts(run('affidavit_opening', { m }).blocks).join('')).toContain('aged about 41 years')
  })

  it('prints the blank for a particular that is not text, never a number from somewhere else', () => {
    const m = matter({ parties: [party('d1', 'deponent', 1, 'Zorvan Quillfeather', { age: '   ', parentage: 'son of Zq' })] })
    expect(texts(run('affidavit_opening', { m }).blocks).join(''))
      .toBe(`I, Zorvan Quillfeather, aged about ${BLANK_DETAIL} years, son of Zq, resident of ${BLANK_DETAIL}, the `
        + 'deponent, do hereby solemnly affirm and state as under:')
  })

  it("prints the data's opening line unchanged, whatever it says", () => {
    const t = tpl()
    t.parts = { ...t.parts, affidavitOpening: { heading: null, lines: ['Zq opening for {{deponent}}'], align: 'left' } }
    expect(texts(run('affidavit_opening', { t }).blocks)).toEqual(['Zq opening for Zorvan Quillfeather'])
  })

  it('prints no signature line and no prayer lead when the data carries the block empty', () => {
    const t = tpl()
    t.parts = { ...t.parts, deponentSignature: { heading: null, lines: [], align: 'right' },
      prayerLead: { heading: null, lines: ['   '], align: 'justify' } }
    expect(run('deponent_signature', { t })).toEqual({ blocks: [], warnings: [] })
    expect(run('prayer_lead', { t })).toEqual({ blocks: [], warnings: [] })
  })
})

describe('FM1: the stay application number is a detail of its own', () => {
  it('prints the number the advocate typed and never the writ number for it', () => {
    const m = matter({ caseDetails: { applicationNumber: 'Zq-App-7', caseNumber: 'Zq Writ 9' } })
    const lines = texts(run('stay_title', { m }).blocks)
    expect(lines).toContain('Civil Misc. Stay Application No. Zq-App-7')
    expect(lines).toContain('Zq Writ 9')
  })

  it('prints the blank for a number typed as spaces', () => {
    const m = matter({ caseDetails: { applicationNumber: '   ' } })
    expect(texts(run('stay_title', { m }).blocks)).toContain(`Civil Misc. Stay Application No. ${BLANK_DETAIL}`)
  });

  it('does not print the stay application label twice when the box already carries it', () => {
    const typed = ['Stay Application No. 12', 'Civil Misc. Stay Application No. 12', 'stay application number 12']
    for (const value of typed) {
      const m = matter({ caseDetails: { applicationNumber: value } })
      const lines = texts(run('stay_title', { m }).blocks)
      expect(lines).toContain('Civil Misc. Stay Application No. 12')
      expect(lines.join('\n')).not.toMatch(/Stay Application No\..*Stay Application No\./i)
    }
  })

  it('keeps the in re line and the parties of the stay title in the data order', () => {
    const lines = texts(run('stay_title').blocks)
    expect(lines.indexOf('In re:')).toBeLessThan(lines.indexOf('Invented Case 1'))
    expect(lines.indexOf('Invented Case 1')).toBeLessThan(lines.indexOf('1. Zorvan Quillfeather'))
  })
})

describe('FM1: the declaration on an earlier petition follows the choice alone', () => {
  it('prints the template lines before the cases recorded and the answer written', () => {
    const t = tpl()
    t.parts = { ...t.parts, earlierProceedings: { heading: null, lines: ['Zq lead'], align: 'left' } }
    const m = matter({ caseDetails: { earlierPetition: 'filed' }, earlierProceedingRefs: ['Zq case 1', '   '],
      interview: [{ key: 'earlier_proceedings', answer: 'Invented answer', notApplicable: false, answeredAt: AT }] })
    expect(texts(run('earlier_proceedings', { t, m }).blocks)).toEqual(['Zq lead', 'Zq case 1', 'Invented answer'])
  })

  it('prints nothing at all without a choice, even when the template carries lines for it', () => {
    const t = tpl()
    t.parts = { ...t.parts, earlierProceedings: { heading: 'Zq Earlier', lines: ['Zq lead'], align: 'left' } }
    expect(run('earlier_proceedings', { t }).blocks).toEqual([])
    expect(texts(run('earlier_proceedings', { t, m: matter({ caseDetails: { earlierPetition: 'filed ' } }) }).blocks))
      .toEqual([])   // a choice written with a space is no choice at all
  })

  it('never prints the cases recorded or the answer written when the advocate chose none_filed on an old draft', () => {
    const m = matter({ caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Zq case 1'],
      interview: [{ key: 'earlier_proceedings', answer: 'Zq answer', notApplicable: false, answeredAt: AT }] })
    const printed = texts(run('earlier_proceedings', { m }).blocks).join('\n')
    expect(printed).not.toMatch(/Zq case 1|Zq answer/)
    // A new draft keeps the answer written beside the template's none_filed statement.
    const fresh = texts(run('earlier_proceedings', { m: { ...m, paperLayout: 2 } }).blocks).join('\n')
    expect(fresh).not.toMatch(/Zq case 1/)
    expect(fresh).toContain('Zq answer')
  })

  it('prints the template lines alone when the template carries no statement for none_filed', () => {
    const t = tpl(); delete t.parts.noEarlierPetition
    t.parts = { ...t.parts, earlierProceedings: { heading: null, lines: ['Zq lead'], align: 'left' } }
    expect(texts(run('earlier_proceedings', { t, m: matter({ caseDetails: { earlierPetition: 'none_filed' } }) }).blocks))
      .toEqual(['Zq lead'])
  })

  it('fills the placeholders of the statement and of the template lines', () => {
    const none = tpl()
    none.parts = { ...none.parts, noEarlierPetition: { heading: null, lines: ['Zq none, at {{place}}'], align: 'left' } }
    const m = matter({ caseDetails: { earlierPetition: 'none_filed', place: 'Invented Town' } })
    expect(texts(run('earlier_proceedings', { t: none, m }).blocks)).toEqual(['Zq none, at Invented Town'])
    const filed = tpl()
    filed.parts = { ...filed.parts, earlierProceedings: { heading: null, lines: ['Filed at {{court}}'], align: 'left' } }
    const f = matter({ caseDetails: { earlierPetition: 'filed', court: 'Invented Court' } })
    expect(texts(run('earlier_proceedings', { t: filed, m: f }).blocks)).toEqual(['Filed at Invented Court'])
  })
})
