// The writ rejoinder's and the counter affidavit's affidavit openings name the deponent from the register, as an
// application's does. Invented words only.
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { buildCaseDocument } from '../buildDocument'
import { buildPart } from '../parts'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { emptyMatter } from '../matterOps'
import { deponentOnRegisterFor } from '../filingChoices'
import { definitionFor } from '../buildDocument'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument } from '../document'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from '../matter'
import type { PartValues } from '../export'

const NOW = '2031-04-05T09:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [para(`${sectionId}-p1`, text)] }],
})

function build(m: MatterBodyV1, document: string): CaseDocument {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: new Map(), values, now: NOW, newId: () => `id-${++n}`, hindiLines: true,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const textsOf = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks.flatMap((b) => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
  return [b.runs.map((r) => r.text).join('')]
}))

const rejoinder = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'writ_rejoinder_affidavit', paperLayout: 2,
  docAnswers: { reply_being_answered: 'Invented counter affidavit.' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    { id: 'd1', role: 'deponent', order: 2, name: 'Zorvan Quillfeather', aliases: [], description: '',
      age: '41', parentage: 'son of Invented Father', address: '12 Invented Lane' },
  ],
  caseDetails: { deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2031-04-05' },
  sections: {
    rejoinder_preliminary: sec('rejoinder_preliminary', 'Invented preliminary paragraph.'),
    rejoinder_para_wise: sec('rejoinder_para_wise', 'Invented para-wise reply.'),
    verification: sec('verification', 'Invented verification.'),
  },
})

const counterAffidavit = (): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'counter_affidavit',
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { deponent: 'Mirel Tandakar', place: 'Invented Town', date: '2031-04-05' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', 'Invented preliminary submission.'),
    para_wise_reply: sec('para_wise_reply', 'Invented para-wise reply.'),
    verification: sec('verification', 'Invented verification.'),
  },
})

describe('the rejoinder affidavit opening', () => {
  it('takes the sole petitioner as the deponent when the register names no deponent role party', () => {
    const m = rejoinder()
    m.parties = m.parties.filter((party) => party.role !== 'deponent')
    m.caseDetails = { place: 'Invented Town', date: '2031-04-05' }
    const texts = textsOf(build(m, 'writ_rejoinder_affidavit'))
    expect(texts.some((text) => text.startsWith('I, Zorvan Quillfeather, aged about '))).toBe(true)
    expect(deponentOnRegisterFor(m, definitionFor('writ_rejoinder_affidavit'))?.name).toBe('Zorvan Quillfeather')
  })

  // An old draft (no paperLayout mark) keeps the live rule: the sole petitioner is not taken as the deponent.
  it('leaves an old draft blank when the register names no deponent role party', () => {
    const m = rejoinder()
    delete (m as { paperLayout?: unknown }).paperLayout
    m.parties = m.parties.filter((party) => party.role !== 'deponent')
    m.caseDetails = { place: 'Invented Town', date: '2031-04-05' }
    expect(textsOf(build(m, 'writ_rejoinder_affidavit')).some((text) => text.startsWith('I, Zorvan Quillfeather, aged about ')))
      .toBe(false)
  })

  it('names the deponent and the particulars held in the register, before the para-wise reply', () => {
    const texts = textsOf(build(rejoinder(), 'writ_rejoinder_affidavit'))
    const opening = 'I, Zorvan Quillfeather, aged about 41 years, son of Invented Father, resident of 12 Invented Lane, '
      + 'the deponent, do hereby solemnly affirm and state as under:'
    expect(texts).toContain(opening)
    expect(texts.indexOf(opening)).toBeLessThan(texts.indexOf('Invented para-wise reply.'))
  })
})

describe('the rejoinder oath stands above the first section that prints', () => {
  const OATH = 'I, Zorvan Quillfeather, aged about 41 years, son of Invented Father, resident of 12 Invented Lane, '
    + 'the deponent, do hereby solemnly affirm and state as under:'
  const OATH_HI = 'मेरा, Zorvan Quillfeather, आयु लगभग 41 वर्ष, son of Invented Father, निवासी 12 Invented Lane, '
    + 'शपथकर्ता, का शपथपूर्वक कथन है कि निम्नलिखित है:'
  const headings = {
    en: { preliminary: 'Reply to the preliminary submissions', paraWise: 'Para-wise reply to the counter affidavit' },
    hi: { preliminary: 'प्रारंभिक प्रस्तुतियों का उत्तर', paraWise: 'प्रति शपथपत्र का पैरा-वार उत्तर' },
  } as const
  const variants = ['both', 'onlyFirst', 'onlySecond', 'neither'] as const
  const langCases = ['en', 'hi'] as const

  for (const lang of langCases) {
    for (const variant of variants) {
      it(`${variant} sections, ${lang}: the oath appears once above the first printed heading`, () => {
        const m = rejoinder()
        if (lang === 'hi') {
          m.draftLanguage = 'hi'
          m.draftNumerals = 'devanagari'
        }
        if (variant === 'onlyFirst' || variant === 'neither') delete m.sections.rejoinder_para_wise
        if (variant === 'onlySecond' || variant === 'neither') delete m.sections.rejoinder_preliminary
        const texts = textsOf(build(m, 'writ_rejoinder_affidavit'))
        const oathAt = texts.flatMap((text, at) => (text === (lang === 'hi' ? OATH_HI : OATH) ? [at] : []))
        if (variant === 'neither') {
          expect(oathAt).toEqual([])
          expect(texts).not.toContain(headings[lang].preliminary)
          expect(texts).not.toContain(headings[lang].paraWise)
          return
        }
        expect(oathAt).toHaveLength(1)
        // The heading the oath must stand above: the preliminary reply whenever it has text, else the para-wise reply.
        const expectedHeading = variant === 'onlySecond' ? headings[lang].paraWise : headings[lang].preliminary
        const headingAt = texts.indexOf(expectedHeading)
        expect(headingAt).toBeGreaterThanOrEqual(0)
        expect(oathAt[0]).toBeLessThan(headingAt)
      })
    }
  }
})

describe('the counter affidavit opening', () => {
  it('prints the opening above the first reply section of an old draft, byte for byte, as at 1.57.0', () => {
    const hash = createHash('sha256').update(JSON.stringify(build(counterAffidavit(), 'counter_affidavit'))).digest('hex')
    expect(hash).toBe('ae6c1bcb1465cfe17e03af2021eb383c920ca7d1cee4e620e2dc8100781bd0e8')
  })

  it('prints the opening line above the preliminary submissions of an old draft', () => {
    expect(textsOf(build(counterAffidavit(), 'counter_affidavit'))).toEqual([
      '__________', '__________', '__________', '1. Zorvan Quillfeather', '…Petitioner(s)', 'VERSUS',
      '1. Mirel Tandakar', '…Respondent(s)',
      'COUNTER AFFIDAVIT ON BEHALF OF RESPONDENT NO. 1',
      'I, Mirel Tandakar, aged about __________ years, __________, resident of __________, the deponent, do hereby '
      + 'solemnly affirm and state as under:',
      'Preliminary submissions', 'Invented preliminary submission.',
      'Para-wise reply to the writ petition', 'Invented para-wise reply.', 'VERIFICATION', 'Invented verification.',
      'Place: Invented Town', 'Date: 2031-04-05', 'DEPONENT', '__________', '__________', '__________',
      'Place: Invented Town', 'Date: 2031-04-05',
    ])
  })

  it('prints the opening above the first reply section of a new draft, byte for byte', () => {
    const m = { ...counterAffidavit(), paperLayout: 2 }
    const hash = createHash('sha256').update(JSON.stringify(build(m, 'counter_affidavit'))).digest('hex')
    expect(hash).toBe('57b006c77a9fafc1eeb9540e754b3a783db94b0cf3255ffe86894b3d937a465d')
  })

  it('prints the labelled court heading and dotted numbers for a new draft', () => {
    expect(textsOf(build({ ...counterAffidavit(), paperLayout: 2 }, 'counter_affidavit'))).toEqual([
      'Court: __________', 'Case number: __________', '1. Zorvan Quillfeather', '…Petitioner(s)', 'VERSUS',
      '1. Mirel Tandakar', '…Respondent(s)',
      'COUNTER AFFIDAVIT ON BEHALF OF RESPONDENT NO. 1',
      'I, Mirel Tandakar, aged about __________ years, __________, resident of __________, the deponent, do hereby '
      + 'solemnly affirm and state as under:',
      'Preliminary submissions', 'Invented preliminary submission.',
      'Para-wise reply to the writ petition', 'Invented para-wise reply.', 'VERIFICATION', 'Invented verification.',
      'Place: Invented Town', 'Date: 5 April 2031', 'DEPONENT', '__________', '__________', '__________',
      'Place: Invented Town', 'Date: 5 April 2031',
    ])
  })
})
