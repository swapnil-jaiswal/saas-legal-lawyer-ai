// The proforma side word of a Hindi paper follows the word the same paper prints for its respondent side:
// प्रपत्र प्रत्यर्थी in petitions and appeals, प्रपत्र विपक्षी in criminal papers. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { buildVakalatnama } from './vakalatnama/build'
import { readVakalatnamaFields } from './vakalatnama/fields'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party } from './matter'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const PARTIES = [
  party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
  party('r1', 'respondent', 1, 'Mirel Tandakar'),
  party('pr1', 'proforma_respondent', 1, 'Selwyn Vorne'),
]
const build = (docTypeId: string, hindiLines?: boolean): string[] => {
  const m = { ...emptyMatter(), docTypeId, draftLanguage: 'hi', parties: PARTIES } as unknown as MatterBodyV1
  let n = 0
  const doc: CaseDocument = buildCaseDocument({
    matter: m, document: docTypeId as never,
    template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(),
    values: { advocateName: 'काल्पनिक', advocateEnrolment: 'नामांकन-१', place: 'काल्पनिक नगर',
      date: '2030-01-10', caseNumber: 'काल्पनिक १', deponent: 'ज़ोरवन क्विलफ़ेदर' },
    now: '2030-01-10T10:00:00.000Z', newId: () => `id-${++n}`,
    ...(hindiLines === undefined ? {} : { hindiLines }),
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const texts = (blocks: readonly DocBlock[]): string[] => blocks.flatMap((b) => {
    if (b.kind === 'pageBreak') return []
    if (b.kind === 'table') return b.rows.flatMap((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')))
    return [b.runs.map((r) => r.text).join('')]
  })
  return doc.sections.flatMap((s) => texts(s.blocks))
}

describe('proforma side word of a Hindi paper with the switch on', () => {
  it('prints प्रपत्र प्रत्यर्थी in a petition and an appeal', () => {
    for (const id of ['petition', 'first_appeal']) {
      const all = build(id, true)
      expect(all, id).toContain('…प्रपत्र प्रत्यर्थी(गण)')
      expect(all, id).not.toContain('…प्रपत्र प्रतिवादी(गण)')
    }
  })

  it('prints प्रपत्र विपक्षी in a criminal application', () => {
    const all = build('criminal_application', true)
    expect(all).toContain('…विपक्षी')
    expect(all).toContain('…प्रपत्र विपक्षी(गण)')
    expect(all).not.toContain('…प्रपत्र प्रतिवादी(गण)')
  })

  it('keeps the catalogue word with the switch off', () => {
    expect(build('petition', false)).toContain('…प्रपत्र प्रतिवादी(गण)')
  })

  it('names the proforma side one way in a vakalatnama: प्रपत्र प्रत्यर्थी in its cause title and its sentence', () => {
    const m = { ...emptyMatter(), docTypeId: 'petition', draftLanguage: 'hi', parties: PARTIES } as unknown as MatterBodyV1
    let n = 0
    const doc = buildVakalatnama({
      matter: m, document: 'petition' as never,
      template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
      usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(),
      values: { advocateName: 'काल्पनिक', advocateEnrolment: 'नामांकन-१', place: 'काल्पनिक नगर',
        date: '2030-01-10', caseNumber: 'काल्पनिक १', deponent: 'ज़ोरवन क्विलफ़ेदर' },
      now: '2030-01-10T10:00:00.000Z', newId: () => `id-${++n}`, hindiLines: true,
    }, { ...readVakalatnamaFields(m), clients: ['p1', 'r1', 'pr1'] }, buildPart)
    const lines = doc.sections.flatMap((s) => s.blocks.flatMap((b) => (b.kind === 'paragraph' || b.kind === 'heading'
      ? [b.runs.map((r) => r.text).join('')] : [])))
    expect(lines).toContain('…प्रपत्र प्रत्यर्थी(गण)')
    const sentence = lines.find((line) => line.includes('अपना अधिवक्ता नियुक्त'))
    expect(sentence, 'appointing sentence').toBeDefined()
    expect(sentence).toContain('प्रपत्र प्रत्यर्थी')
    expect(sentence).not.toContain('प्रतिवादी')
  })
})
