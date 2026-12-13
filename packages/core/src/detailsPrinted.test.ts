// A case detail the checks do not read must be one the file does not print. Each document type is built for real with a
// telling word in every detail, and the words found in the file are compared with the ones the checks read.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes/index'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { loadCatalogue, resolveTemplate } from './courtTemplate'
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from './templateData'
import { emptyMatter } from './matterOps'
import { printedTexts } from './printedTexts'
import type { CaseDetails, DocumentId, MatterBodyV1 } from './matter'

const TEMPLATE = resolveTemplate(undefined, loadCatalogue(COURT_TEMPLATE_DATA), DEFAULT_COURT_TEMPLATE_ID)!.template
const details = { court: 'Courtzent Zentapur', bench: 'Benchzent', caseNumber: 'Casezent 701', advocateName: 'Advozent Selk',
  advocateEnrolment: 'Enrolzent 12', counselFor: 'petitioner', deponent: 'Deponzent Morvek', place: 'Placezent', date: '2026-10-13' }
const WORDS: readonly (readonly [keyof typeof details, string])[] = [['court', 'Courtzent'], ['bench', 'Benchzent'], ['caseNumber', 'Casezent'],
  ['advocateName', 'Advozent'], ['advocateEnrolment', 'Enrolzent'], ['deponent', 'Deponzent'], ['place', 'Placezent'], ['date', '13.10.2026']]

describe('the case details the checks read', () => {
  it.each(ALL_DEFINITIONS.map((definition) => definition.id))('are all the ones a %s prints', (id) => {
    const matter: MatterBodyV1 = { ...emptyMatter(), docTypeId: id, caseDetails: details as unknown as CaseDetails,
      parties: [{ id: 'p', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }] }
    let n = 0
    const file = JSON.stringify(buildCaseDocument({ matter, document: id as DocumentId, template: TEMPLATE, usedFallback: false,
      unconfirmed: [], paperSize: 'A4', title: 'Invented draft', labels: new Map(), now: '2030-01-10T10:00:00.000Z', newId: () => `id-${++n}`,
      values: { advocateName: details.advocateName, advocateEnrolment: details.advocateEnrolment, place: details.place,
        date: details.date, caseNumber: details.caseNumber, deponent: details.deponent },
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }))
    const read = new Set(printedTexts(matter, id as DocumentId, TEMPLATE).map((text) => text.itemId))
    // Every file prints something of the details, so a file built empty by mistake does not pass here.
    expect(WORDS.some(([, word]) => file.includes(word))).toBe(true)
    for (const [field, word] of WORDS) {
      if (file.includes(word)) expect(read.has(field), `${id} prints ${field}`).toBe(true)
    }
  })

  it('are read when a template names them in a block of its own', () => {
    const template = structuredClone(TEMPLATE)
    template.parts.advocateBlock.lines = [...template.parts.advocateBlock.lines, 'Related proceeding: {{case_number}}']
    const matter: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'notice_ni_138', caseDetails: details as unknown as CaseDetails }
    const read = (t: typeof TEMPLATE) => printedTexts(matter, 'notice_ni_138' as DocumentId, t).map((text) => text.itemId)
    expect(read(TEMPLATE)).not.toContain('caseNumber')
    expect(read(template)).toContain('caseNumber')
  })
})
