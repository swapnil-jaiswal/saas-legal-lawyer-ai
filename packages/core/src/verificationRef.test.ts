// An old draft links to the verification paragraph, which now prints without a number. The usual sentence around
// the link prints "the verification" in its place; any other sentence stops the download and names the paragraph
// to reword. Never a blank.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { exportGate } from './exportGate'
import { paragraphLabels } from './paragraphLabels'
import { buildPart, BLANK_DETAIL } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { notesBeforeDownload } from './notesBeforeDownload'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { CaseDocument, DocParagraph } from './document'

const NOW = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const sec = (sectionId: SectionId, paras: [string, string][]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]): Paragraph => ({ id, text, factIds: [], basis: null })) }],
})
const matter = (reply: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [],
  caseDetails: { deponent: 'Mirel Tandakar', place: 'Invented Town', date: '2030-01-10' },
  sections: {
    preliminary_submissions: sec('preliminary_submissions', [['ps1', 'Invented preliminary one.']]),
    para_wise_reply: sec('para_wise_reply', [['pr1', reply]]),
    verification: sec('verification', [['v1', 'I, the deponent above named, verify the contents.']]),
  },
  ...over,
})
const build = (m: MatterBodyV1, document: DocumentId): CaseDocument => {
  const labels = paragraphLabels(m, document, tpl().numbering)
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels, values: { advocateName: null, advocateEnrolment: null, place: null, date: null,
      caseNumber: null, deponent: null }, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textsOf = (doc: CaseDocument, sectionId: SectionId): string[] =>
  (doc.sections.find((s) => s.sectionId === sectionId)?.blocks ?? [])
    .filter((b): b is DocParagraph => b.kind === 'paragraph' || b.kind === 'heading')
    .map((b) => b.runs.map((r) => r.text).join(''))
const gate = (m: MatterBodyV1, document: DocumentId = 'counter_affidavit') => exportGate({
  matter: m, template: tpl(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [], documentId: document,
} as ExportGateInput)

describe('a reference to the verification paragraph of an old draft', () => {
  it('prints "the verification" in the usual English sentences, never a blank, and does not block', () => {
    for (const reply of ['As sworn in paragraph {{para:v1}} of the verification.',
      'As sworn in para {{para:v1}} of the verification.']) {
      const m = matter(reply)
      const text = textsOf(build(m, 'counter_affidavit'), 'para_wise_reply').join('\n')
      expect(text, reply).toContain('As sworn in the verification.')
      expect(text, reply).not.toContain(BLANK_DETAIL)
      const g = gate(m)
      expect(g.items.find((one) => one.id === 'refs_missing')?.status, reply).toBe('pass')
    }
  })

  it('prints the Hindi form and in the rejoinder affidavit too', () => {
    const hindi = matter('शपथपत्र में सत्यापन के अनुच्छेद {{para:v1}} के अनुसार कहा गया है।')
    const text = textsOf(build(hindi, 'counter_affidavit'), 'para_wise_reply').join('\n')
    expect(text).toContain('सत्यापन के अनुसार कहा गया है।')
    expect(text).not.toContain(BLANK_DETAIL)
    const rejoinder = matter('As sworn in paragraph {{para:v1}} of the verification.', {
      sections: {
        rejoinder_preliminary: sec('rejoinder_preliminary', [['rp0', 'Invented preliminary.']]),
        rejoinder_para_wise: sec('rejoinder_para_wise', [['rp1', 'As sworn in paragraph {{para:v1}} of the verification.']]),
        verification: sec('verification', [['v1', 'I verify.']]),
      },
    })
    expect(textsOf(build(rejoinder, 'writ_rejoinder_affidavit'), 'rejoinder_para_wise').join('\n'))
      .toContain('As sworn in the verification.')
  })

  it('replaces the whole phrase only in the one exact pattern, never doubling a determiner', () => {
    const cases: readonly (readonly [string, string])[] = [
      ['As sworn in sub-paragraph {{para:v1}} of the verification.', 'As sworn in the verification.'],
      ['As sworn in paragraph {{para:v1}} of the verification.', 'As sworn in the verification.'],
      ['As sworn in the paragraph {{para:v1}} of the verification.', 'As sworn in the verification.'],
      ['As sworn in the said paragraph {{para:v1}} of the verification.', 'As sworn in the verification.'],
      ['As sworn in paragraphs {{para:v1}} of the verification.', 'As sworn in the verification.'],
      ['As sworn in paragraph {{para:v1}} of this verification.', 'As sworn in the verification.'],
      ['As sworn in paragraph {{para:v1}} of the said verification.', 'As sworn in the verification.'],
      ['As sworn in paragraph {{para:v1}} of the above verification.', 'As sworn in the verification.'],
      ['As sworn in paragraph {{para:v1}} of the same verification.', 'As sworn in the verification.'],
      ['As sworn in subparagraph {{para:v1}} of the above verification.', 'As sworn in the verification.'],
      ['As sworn in a counter-paragraph {{para:v1}} of the verification.', 'As sworn in the verification.'],
      ['सत्यापन अनुच्छेद {{para:v1}} के अनुसार कहा गया है।', 'सत्यापन के अनुसार कहा गया है।'],
    ]
    for (const [reply, expected] of cases) {
      const m = matter(reply)
      const text = textsOf(build(m, 'counter_affidavit'), 'para_wise_reply').join('\n')
      expect(text, reply).toContain(expected)
      expect(text, reply).not.toContain('the the')
      expect(text, reply).not.toContain('the verification the verification')
      expect(gate(m).items.find((one) => one.id === 'refs_missing')?.status, reply).toBe('pass')
    }
  })

  it('every sentence outside the closed list stays as typed, prints the blank and blocks', () => {
    const withV = (reply: string): MatterBodyV1 => matter(reply, {
      sections: {
        preliminary_submissions: sec('preliminary_submissions', [['ps1', 'Invented preliminary one.']]),
        para_wise_reply: sec('para_wise_reply', [['pr1', reply]]),
        verification: sec('verification', [['v1', 'I verify.'], ['v2', 'I also verify.']]),
      },
    })
    const replies: readonly string[] = [
      'As sworn in paragraph {{para:v1}} above.',
      'The paragraph {{para:v1}} says so.',
      'See para.{{para:v1}} above.',
      'As sworn in paragraph {{para:v1}} above, the deponent राम said.',
      'See {{para:v1}} of the verification.',
      'The facts are as stated in para. {{para:v1}} above.',
      'As sworn in paragraph {{para:v1}} and in paragraph {{para:v2}} of the verification.',
      'As sworn in paragraph {{para:v1}} as well as paragraph {{para:v2}} of the verification.',
      'As sworn in paragraph {{para:v1}} or in paragraph {{para:v2}} of the verification.',
      'As sworn in paragraph {{para:v1}} and also paragraph {{para:v2}} of the verification.',
      'As sworn in paragraphs {{para:v1}} or {{para:v2}} of the verification.',
      'As sworn in paragraphs {{para:v1}} read with {{para:v2}} of the verification.',
      'As sworn in paragraph {{para:v1}} & {{para:v2}} of the verification.',
      'As sworn in paragraphs {{para:v1}} and {{para:ps1}} of the petition.',
      'See paragraph {{para:v1}} of the verification and {{para:v2}} of the same.',
      'See paragraph {{para:v1}} of the verification of the same.',
      'As sworn in paragraph {{para:v1}} of the verification and paragraph {{para:v2}} of the verification.',
      'The verification states what paragraph {{para:v1}} of the verification states.',
      'सत्यापन में अनुच्छेद {{para:v1}} के अनुसार।',
      'सत्यापन के अनुसार अनुच्छेद {{para:v1}} देखें।',
      'सत्यापन के अनुच्छेद {{para:v1}} के अनुसार सत्यापन देखें।',
      'अनुच्छेद {{para:v1}} और {{para:v2}} देखें।',
      'Zorvan Quillfeather Limited का {{para:v1}} देखें।',
    ]
    for (const reply of replies) {
      const m = withV(reply)
      const text = textsOf(build(m, 'counter_affidavit'), 'para_wise_reply').join('\n')
      expect(text, reply).toContain(BLANK_DETAIL)
      const g = gate(m)
      expect(g.items.find((one) => one.id === 'refs_missing')?.status, reply).toBe('block')
      expect(g.blockedBy, reply).toContain('refs_missing')
      const notes = notesBeforeDownload({ matter: m, document: 'counter_affidavit', template: tpl() })
      expect(notes.some((one) => one.kind === 'verification_reference'), reply).toBe(true)
    }
  })

  it('a sentence the rule cannot put right is left as typed and the reference check blocks the download', () => {
    for (const reply of ['See {{para:v1}} above.', 'Zorvan Quillfeather Limited का {{para:v1}} देखें।']) {
      const m = matter(reply)
      const g = gate(m)
      expect(g.blockedBy, reply).toContain('refs_missing')
      const item = g.items.find((one) => one.id === 'refs_missing')
      expect(item?.status, reply).toBe('block')
      const text = textsOf(build(m, 'counter_affidavit'), 'para_wise_reply').join('\n')
      expect(text, reply).not.toContain('the verification above')
    }
  })

  it('starts the sentence with a capital when the whole phrase opens it', () => {
    for (const reply of ['Paragraph {{para:v1}} of the verification says so.',
      'Para {{para:v1}} of the verification says so.']) {
      const m = matter(reply)
      const text = textsOf(build(m, 'counter_affidavit'), 'para_wise_reply').join('\n')
      expect(text, reply).toContain('The verification says so.')
      expect(text, reply).not.toContain('the verification says so.')
    }
    const middle = matter('As sworn in paragraph {{para:v1}} of the verification says so.')
    expect(textsOf(build(middle, 'counter_affidavit'), 'para_wise_reply').join('\n'))
      .toContain('As sworn in the verification says so.')
  })

  it('replaces a joined list of verification paragraphs as one grammatical phrase', () => {
    for (const reply of ['As sworn in paragraphs {{para:v1}} and {{para:v2}} of the verification.',
      'As sworn in paragraph {{para:v1}} and paragraph {{para:v2}} of the verification.',
      'As sworn in paragraphs {{para:v1}} to {{para:v2}} of the verification.',
      'As sworn in paragraphs {{para:v1}}, {{para:v2}} and {{para:v3}} of the verification.',
      'सत्यापन के अनुच्छेद {{para:v1}} और {{para:v2}} के अनुसार कहा गया है।',
      'सत्यापन अनुच्छेद {{para:v1}} से {{para:v2}} तक।']) {
      const m = matter(reply, {
        sections: {
          preliminary_submissions: sec('preliminary_submissions', [['ps1', 'Invented preliminary one.']]),
          para_wise_reply: sec('para_wise_reply', [['pr1', reply]]),
          verification: sec('verification', [['v1', 'I verify.'], ['v2', 'I also verify.'], ['v3', 'I verify too.']]),
        },
      })
      const text = textsOf(build(m, 'counter_affidavit'), 'para_wise_reply').join('\n')
      const hindi = /[\u0900-\u097F]/u.test(reply)
      expect(text, reply).toContain(hindi ? 'सत्यापन' : 'the verification')
      expect(text, reply).not.toContain('{{para:')
      expect(text, reply).not.toContain(BLANK_DETAIL)
      expect(text, reply).not.toContain('सत्यापन सत्यापन')
      const g = gate(m)
      expect(g.items.find((one) => one.id === 'refs_missing')?.status, reply).toBe('pass')
    }
  })

  it('keeps a listed link in place beside a link to a numbered paragraph', () => {
    const m = matter('As sworn in paragraph {{para:v1}} of this verification and paragraph {{para:ps1}} of the petition.')
    const built = textsOf(build(m, 'counter_affidavit'), 'para_wise_reply').join('\n')
    expect(built).toContain('As sworn in the verification and paragraph')
    expect(built).not.toContain('{{para:')
    expect(built).not.toContain(BLANK_DETAIL)
  })
})