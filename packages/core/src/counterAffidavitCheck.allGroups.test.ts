// The clause's number groups are read together: singles, ranges, lists, Hindi digits and words, in the app's own
// words and typed by hand. A correct clause never warns; a clause naming a paragraph that does not print, or a range
// that leaves printed paragraphs out, does.
import { describe, expect, it } from 'vitest'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { closingVerificationClause } from './buildDocument'
import { ALL_DEFINITIONS } from './doctypes/index'
import { paragraphLabels } from './paragraphLabels'
import { affidavitVerificationClause } from './sections'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Basis, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, paras: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null, paragraphs: paras }],
})
const matterOf = (clause: string, bases: readonly Basis[]): MatterBodyV1 => {
  const paras: Paragraph[] = bases.map((basis, at) => ({
    id: `p-${String(at + 1)}`, text: `Invented paragraph ${String(at + 1)}.`, factIds: [], basis,
  }))
  const pre = Math.max(1, Math.floor(paras.length / 3))
  const head = paras.slice(0, pre)
  const tail = paras.slice(pre)
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
    authorities: [], confirmations: [],
    caseDetails: { deponent: 'Mirel Tandakar', court: 'Invented Court', bench: 'Invented Bench',
      caseNumber: 'Zq 1 of 2030', advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1',
      counselFor: 'respondent', place: 'Invented Town', date: '2030-01-10' },
    sections: {
      preliminary_submissions: sec('preliminary_submissions', head),
      para_wise_reply: sec('para_wise_reply', tail),
      verification: sec('verification', [{ id: 'v1', text: clause, factIds: [], basis: null }]),
    },
    docTypeId: 'counter_affidavit',
  }
}
let seed = 20261229
const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor((seed % 100003) / 100003 * n) }
const BASES: readonly Basis[] = ['personal_knowledge', 'records', 'legal_advice']
const HI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९']
const hi = (n: number): string => String(n).split('').map((c) => HI_DIGITS[Number(c)] ?? c).join('')
const HI_BASIS: Record<Basis, string> = {
  personal_knowledge: 'मेरे व्यक्तिगत ज्ञान के अनुसार सही हैं',
  records: 'अभिलेखों के अनुसार सही हैं',
  legal_advice: 'विधिक सलाह पर आधारित हैं',
}
// The app's own runs, in Hindi words and Devanagari digits: same groupings as affidavitVerificationClause.
const hindiClause = (bases: readonly Basis[]): string => {
  const order: Basis[] = []
  const groups = new Map<Basis, string[]>()
  let at = 0
  while (at < bases.length) {
    const basis = bases[at]!
    let end = at
    while (end + 1 < bases.length && bases[end + 1] === basis) end += 1
    if (!order.includes(basis)) order.push(basis)
    const list = groups.get(basis) ?? []
    list.push(at === end ? `अनुच्छेद ${hi(at + 1)}` : `अनुच्छेद ${hi(at + 1)} से ${hi(end + 1)}`)
    groups.set(basis, list)
    at = end + 1
  }
  const clauses = order.map((basis) => {
    const list = groups.get(basis)!
    const joined = list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} तथा ${list[list.length - 1]!}`
    return `कि ${joined} की विषयवस्तु ${HI_BASIS[basis]}`
  })
  const joined = clauses.length <= 1 ? clauses.join('') : `${clauses.slice(0, -1).join(' और ')} और ${clauses[clauses.length - 1]!}`
  return `मैं उपरोक्त शपथकर्ता इसके द्वारा सत्यापित करता हूँ ${joined}।`
}

describe('the clause number groups read together', () => {
  it('passes the quoted correct clauses in the app\'s own words', () => {
    const typed = 'I, the deponent above named, do hereby verify that the contents of paragraphs 1 to 6 are true '
      + 'to my personal knowledge and those of paragraphs 7 to 9 are true as per records.'
    const bases9: Basis[] = [...Array<Basis>(6).fill('personal_knowledge'), ...Array<Basis>(3).fill('records')]
    expect(counterAffidavitVerificationWarnings(matterOf(typed, bases9), 'counter_affidavit', tpl())).toEqual([])
    const bases12: Basis[] = ['personal_knowledge', 'personal_knowledge', 'personal_knowledge', 'personal_knowledge',
      'personal_knowledge', 'personal_knowledge', 'legal_advice', 'personal_knowledge', 'legal_advice', 'legal_advice',
      'legal_advice', 'legal_advice']
    const appClause = affidavitVerificationClause(
      bases12.map((basis, at) => ({ id: `p-${String(at + 1)}`, text: `Invented paragraph ${String(at + 1)}.`, factIds: [], basis })),
      (_p, at) => String(at + 1))!
    expect(appClause).toContain('paragraphs 1 to 6 and paragraph 8')
    expect(appClause).toContain('paragraph 7 and paragraphs 9 to 12')
    expect(counterAffidavitVerificationWarnings(matterOf(appClause, bases12), 'counter_affidavit', tpl())).toEqual([])
  })

  it('raises no warning for 30 random mixes of bases, English and Hindi, in the app\'s own clause', () => {
    const bad: string[] = []
    for (let round = 0; round < 30; round += 1) {
      const n = 2 + rnd(12)
      const bases: Basis[] = Array.from({ length: n }, () => BASES[rnd(BASES.length)] as Basis)
      const paras: Paragraph[] = bases.map((basis, at) => ({
        id: `p-${String(at + 1)}`, text: `Invented paragraph ${String(at + 1)}.`, factIds: [], basis,
      }))
      const clause = round % 2 === 0
        ? affidavitVerificationClause(paras, (_p, at) => String(at + 1))!
        : hindiClause(bases)
      const warnings = counterAffidavitVerificationWarnings(matterOf(clause, bases), 'counter_affidavit', tpl())
      if (warnings.length > 0) bad.push(`${clause} ==> ${JSON.stringify(warnings)}`)
    }
    expect(bad).toEqual([])
  })

  it('passes the app\'s own closing clause of an evidence affidavit, whose closing paragraph is numbered with it', () => {
    const definition = ALL_DEFINITIONS.find((d) => d.id === 'evidence_affidavit')!
    const bad: string[] = []
    for (let round = 0; round < 10; round += 1) {
      const counts: Record<string, number> = {
        deponent_particulars: 1 + rnd(2), statement_of_facts: 1 + rnd(4), documents_relied_on: rnd(3) + 1,
        affidavit_closing: 1,
      }
      const sections: Record<string, SectionDraft> = {}
      for (const [key, count] of Object.entries(counts)) {
        sections[key] = sec(key as SectionId, Array.from({ length: count }, (_, i) => ({
          id: `${key}-${String(i + 1)}`, text: `Invented ${key} ${String(i + 1)}.`, factIds: [],
          basis: BASES[rnd(BASES.length)] as Basis,
        })))
      }
      const base = { ...matterOf('', ['records']), sections: sections as unknown as MatterBodyV1['sections'],
        docTypeId: 'evidence_affidavit' as const }
      const labels = paragraphLabels(base, 'evidence_affidavit', definition.numbering as never)
      const clause = closingVerificationClause(base, definition, 'affidavit_closing', (p) => labels.get(p.id) ?? null)
      if (clause === null) throw new Error('no clause')
      const sworn = { ...base, sections: { ...sections, affidavit_closing: sec('affidavit_closing',
        [{ id: 'v1', text: clause, factIds: [], basis: null }]) } as unknown as MatterBodyV1['sections'] }
      const warnings = counterAffidavitVerificationWarnings(sworn, 'evidence_affidavit', tpl())
      if (warnings.length > 0) bad.push(`${clause} ==> ${JSON.stringify(warnings)}`)
    }
    expect(bad).toEqual([])
  })

  it('warns once for each of 10 really wrong clauses', () => {
    const nines: Basis[] = Array.from({ length: 9 }, () => 'records')
    const wrong = [
      // a paragraph that does not print
      'I verify that the contents of paragraphs 1 to 6 are true to my personal knowledge and those of paragraphs 7 to 10 are true as per records.',
      'I verify that the contents of paragraph 12 are true as per records.',
      'पैरा 1 से 11 सही हैं।',
      // a range whose last number is not printed
      'I verify that the contents of paragraphs 1 to 6 are true to my personal knowledge and those of paragraphs 7 to 12 are true as per records.',
      'I verify that the contents of paragraphs 1 to 6 and paragraph 8 are true to my personal knowledge, and that the contents of paragraphs 7 and 9 to 13 are based on legal advice, which I believe to be true.',
      // a list carrying one number that does not print
      'I verify that the contents of paragraphs 1, 2, 3, 4, 5, 7 and 10 are true.',
      'अनुच्छेद १, २, ४, ५, ६, ७ और १० सही हैं।',
      'I verify paragraphs 1 to 9 and paragraph 10.',
      // a part qualifier naming a number of the other part (preliminary prints 1 to 3, para-wise 4 to 9)
      'I verify that the contents of paragraph 4 of the preliminary submissions are true.',
      'I verify that the contents of paragraphs 1 to 2 of the para-wise reply are true.',
    ]
    expect(wrong).toHaveLength(10)
    for (const clause of wrong) {
      const warnings = counterAffidavitVerificationWarnings(matterOf(clause, nines), 'counter_affidavit', tpl())
      expect(warnings.length, clause).toBeGreaterThan(0)
    }
  })
})
