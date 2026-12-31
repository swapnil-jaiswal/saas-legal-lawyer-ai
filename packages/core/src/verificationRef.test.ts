// A link to a verification paragraph: a verification paragraph prints without a number in a new draft, so the link
// prints the blank on the paper and the hearing sheet, the reference check stops the download naming the paragraph,
// and a note before the download says the verification is one clause without numbers so the sentence should be
// reworded. An old draft keeps 50aecd18's gate: the link only warns as a reference of its section.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument, verificationRefIdsFor } from './buildDocument'
import { exportGate } from './exportGate'
import { resolveCrossRefLabels } from './numbering'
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
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, impugnedOrder: null, bareFacts: '', reliefSought: '',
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
const oldDraft = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const old = matter('', over)
  delete old.paperLayout
  return old
}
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
const PLACE = 'Para-wise reply to the writ petition, paragraph 2'

describe('a reference to the verification paragraph', () => {
  it('prints the blank on the paper, on the hearing sheet and on the screen, never a rewrite', () => {
    for (const reply of ['As sworn in paragraph {{para:v1}} of the verification.',
      'As sworn in para {{para:v1}} of the verification.',
      'शपथपत्र में सत्यापन के अनुच्छेद {{para:v1}} के अनुसार कहा गया है।']) {
      const m = matter(reply)
      const doc = build(m, 'counter_affidavit')
      const text = textsOf(doc, 'para_wise_reply').join('\n')
      expect(text, reply).toContain(BLANK_DETAIL)
      expect(text, reply).not.toContain('{{para:')
      // The hearing sheet prints the words the paper prints.
      const labels = paragraphLabels(m, 'counter_affidavit', tpl().numbering)
      expect(resolveExportRefs(reply, labels, []).text, reply).toContain(BLANK_DETAIL)
      // And the screen shows the same blank, never its unresolved mark.
      const screen = resolveCrossRefLabels(reply, labels, verificationRefIdsFor(m, 'counter_affidavit', labels)).text
      expect(screen, reply).toContain(BLANK_DETAIL)
      expect(screen, reply).not.toContain('[?]')
    }
  })

  it('keeps the screen mark for a link to a paragraph that is not in the document', () => {
    const m = matter('See {{para:gone}} and paragraph {{para:v1}} of the verification.')
    const labels = paragraphLabels(m, 'counter_affidavit', tpl().numbering)
    const screen = resolveCrossRefLabels('See {{para:gone}} and {{para:v1}}.', labels,
      verificationRefIdsFor(m, 'counter_affidavit', labels)).text
    expect(screen).toBe(`See [?] and ${BLANK_DETAIL}.`)
  })

  it('blocks the download, names the paragraph and gives the note before the download', () => {
    for (const reply of ['As sworn in paragraph {{para:v1}} of the verification.',
      'As sworn in paragraph {{para:v1}} above.',
      'See {{para:v1}} of the verification.',
      'सत्यापन के अनुच्छेद {{para:v1}} के अनुसार।']) {
      const m = matter(reply)
      const g = gate(m)
      const item = g.items.find((one) => one.id === 'refs_missing')
      expect(item?.status, reply).toBe('block')
      expect(g.blockedBy, reply).toContain('refs_missing')
      expect(item?.detail, reply).toContain(PLACE)
      const notes = notesBeforeDownload({ matter: m, document: 'counter_affidavit', template: tpl() })
      const note = notes.find((one) => one.kind === 'verification_reference')
      expect(note?.place, reply).toBe(PLACE)
    }
  })

  it('blocks in the rejoinder affidavit too', () => {
    const rejoinder = matter('As sworn in paragraph {{para:v1}} of the verification.', {
      sections: {
        rejoinder_preliminary: sec('rejoinder_preliminary', [['rp0', 'Invented preliminary.']]),
        rejoinder_para_wise: sec('rejoinder_para_wise', [['rp2', 'As sworn in paragraph {{para:v1}} of the verification.']]),
        verification: sec('verification', [['v1', 'I verify.']]),
      },
    })
    const text = textsOf(build(rejoinder, 'writ_rejoinder_affidavit'), 'rejoinder_para_wise').join('\n')
    expect(text).toContain(BLANK_DETAIL)
    const g = gate(rejoinder, 'writ_rejoinder_affidavit')
    expect(g.blockedBy).toContain('refs_missing')
  })

  it('keeps a numbered reference beside it working as before', () => {
    const m = matter('As sworn in paragraph {{para:v1}} of this verification and paragraph {{para:ps1}} of the petition.')
    const built = textsOf(build(m, 'counter_affidavit'), 'para_wise_reply').join('\n')
    expect(built).toContain(BLANK_DETAIL)
    expect(built).toContain('paragraph 1 of the petition')
    expect(built).not.toContain('{{para:')
  })

  it('only warns about a reference to the verification paragraph in an old draft, as on 50aecd18', () => {
    const m = oldDraft({
      sections: {
        synopsis: sec('synopsis', [['sy1', 'Invented synopsis.']]),
        facts: sec('facts', [['f1', 'Invented fact.']]),
        grounds: sec('grounds', [['g1', 'Invented ground.']]),
        prayer: sec('prayer', [['pr1', 'Invented prayer.']]),
        affidavit: sec('affidavit', [['a1', 'Invented affidavit.']]),
        verification: sec('verification', [['v1', 'Invented verification.'],
          ['v2', 'I verify that the statement at paragraph {{para:v1}} is true.']]),
      },
    })
    const text = textsOf(build(m, 'petition'), 'verification').join('\n')
    expect(text).toContain(BLANK_DETAIL)
    // The screen shows the blank the old paper prints, and the note before the download says the same.
    const labels = paragraphLabels(m, 'petition', tpl().numbering)
    const link = 'I verify that the statement at {{para:v1}} is true.'
    const screen = resolveCrossRefLabels(link, labels, verificationRefIdsFor(m, 'petition', labels)).text
    expect(screen).toContain(BLANK_DETAIL)
    expect(screen).not.toContain('[?]')
    const notes = notesBeforeDownload({ matter: m, document: 'petition', template: tpl() })
    expect(notes.find((one) => one.kind === 'verification_reference')?.place).toBe('Verification, paragraph 2')
    const g = gate(m, 'petition')
    const item = g.items.find((one) => one.id === 'refs_missing')
    expect(item?.status).toBe('warn')
    expect(item?.detail).toEqual(['Verification: 1 reference'])
    expect(g.blockedBy).not.toContain('refs_missing')
  })
})
