// Piece S4A-FIN: none of a draft's diary words leave the browser with a drafting, an extraction or a revision request,
// and none of them is printed in the Word file. Both bodies are built by the real builder (drafting/outgoing.ts, whose
// last guard sees the exact bytes that would be sent) and the Word file is written and read back for real.
// Made-up words only.
import { describe, expect, it } from 'vitest'
import { buildSectionRequest } from '@arzi/core/sections'
import { buildMaskMapFromParties } from '@arzi/core/masking'
import { buildCaseDocument } from '@arzi/core/buildDocument'
import { buildPart } from '@arzi/core/parts'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { DiaryEntry } from '@arzi/core/caseDiary'
import type { MatterBodyV1, Party, SectionDraft } from '@arzi/core/matter'
import { buildOutgoing } from './outgoing'
import { buildDocxParts } from '../export/docxXml'
import { writeDocx } from '../export/docxPackage'
import { readZipEntry, writeZipStore } from '../export/zip'

const NOW = '2031-03-01T10:00:00.000Z'
const NAME = ['Zorvan', 'Quillfeather'].join(' ')

// The three words only the diary holds. If one of them reaches a request or a part, this test fails.
const NOTE = 'Invented order, matter adjourned to the next date.'
const TODO = 'Invented next step, bring the counter affidavit.'
const COURT = 'Invented Court room four.'

const entry = (over: Partial<DiaryEntry> = {}): DiaryEntry => ({
  id: 'e1', hearingDate: '2026-04-02', orderNote: NOTE, nextDate: '2026-05-20', courtOrJudge: COURT, toDo: TODO,
  createdAt: NOW, updatedAt: NOW, removedAt: null, ...over,
})

const party = (): Party => ({ id: 'p1', role: 'petitioner', order: 1, name: NAME, aliases: [], description: '' })

const section = (text: string): SectionDraft => ({
  sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, paragraphs: [{ id: 'p1', text, factIds: [], basis: null }],
    instruction: null, model: null, promptVersion: null }],
})

const matter = (diary: DiaryEntry[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null,
  bareFacts: 'Invented facts of an invented matter.', reliefSought: 'An invented relief.',
  stay: { sought: false, interimRelief: '' }, parties: [party()], facts: [],
  chronology: [], annexures: [], interview: [], sections: { facts: section('Invented paragraph of facts.') },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], diary,
})

const maskMap = () => buildMaskMapFromParties([{ id: 'p1', name: NAME, order: 1, aliases: [] }])
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

// The request builders are given the whole matter, diary included, because that is what the screens pass them.
const draftRequest = (m: MatterBodyV1) => buildSectionRequest({ m, sectionId: 'facts', matterId: 'matter-1',
  requestId: 'request-1', instruction: null, passageText: () => null })
const reviseRequest = (m: MatterBodyV1) => buildSectionRequest({ m, sectionId: 'facts', matterId: 'matter-1',
  requestId: 'request-2', instruction: 'Make the invented paragraph shorter.', passageText: () => null })

const noDiaryWords = (text: string, where: string): void => {
  for (const word of [NOTE, TODO, COURT]) expect(text, `${where} carries ${word}`).not.toContain(word)
}

describe('the diary never leaves with a request', () => {
  const m = matter([entry(), entry({ id: 'e2', hearingDate: '2026-06-11' })])

  it('is not in a drafting request', () => {
    const sent = buildOutgoing('model', draftRequest(m), maskMap())
    expect(sent.ok, sent.ok ? '' : sent.message).toBe(true)
    if (sent.ok) {
      noDiaryWords(sent.body.json, 'a drafting request')
      // The matter's own words do go, so this is not a body that carries nothing at all.
      expect(sent.body.json).toContain('An invented relief.')
    }
  })

  it('is not in a revision request', () => {
    const request = reviseRequest(m)
    expect(request.task).toBe('revise_section')
    const sent = buildOutgoing('model', request, maskMap())
    expect(sent.ok, sent.ok ? '' : sent.message).toBe(true)
    if (sent.ok) {
      noDiaryWords(sent.body.json, 'a revision request')
      expect(sent.body.json).toContain('Make the invented paragraph shorter.')
    }
  })

  it('is not in an extraction request', () => {
    const sent = buildOutgoing('model', { task: 'extract', matterId: 'matter-1', requestId: 'request-3',
      maskedText: m.bareFacts }, maskMap())
    expect(sent.ok, sent.ok ? '' : sent.message).toBe(true)
    if (sent.ok) noDiaryWords(sent.body.json, 'an extraction request')
  })

  it('is not printed in the Word file', async () => {
    const t = template()
    const parts = buildDocxParts(buildCaseDocument({ matter: m, document: 'petition', template: t,
      usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented diary matter', labels: new Map(),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null,
        deponent: null }, now: NOW, newId: () => 'b-1' },
    { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }), t)
    const bytes = writeDocx(parts, { zip: writeZipStore })
    let read = 0
    for (const name of ['word/document.xml', 'word/header1.xml', 'word/footer1.xml']) {
      const raw = await readZipEntry(bytes, name, async () => { throw new Error('stored entry needs no inflate') })
      if (raw === null) continue
      read += 1
      noDiaryWords(new TextDecoder().decode(raw), name)
    }
    // The file is a real one, so the silence above is not the silence of an empty package.
    expect(read).toBeGreaterThan(0)
    expect(bytes.length).toBeGreaterThan(1000)
  })
})
