// The built Hindi paper prints the fixed index labels and the template's fixed lines in Hindi, not only the part
// builder when it is called on its own.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter } from './matterOps'
import { hindiFixedLine } from './hindiFixedLines'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const section = (sectionId: string): SectionDraft => {
  const paragraphs: Paragraph[] = [{ id: `${sectionId}-p1`, text: `काल्पनिक ${sectionId}`, factIds: [], basis: 'records' }]
  return { sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }] }
}
const hindiPetition = (): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const s of ['synopsis', 'facts', 'grounds', 'prayer', 'affidavit']) sections[s] = section(s)
  return {
    ...emptyMatter(), docTypeId: 'petition', draftLanguage: 'hi', sections,
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'ज़ोरवन क्विलफ़ेदर', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'मिरेल तंडाकर', aliases: [], description: '' },
    ],
    caseDetails: { earlierPetition: 'none_filed' },
  } as unknown as MatterBodyV1
}
const linesOf = (m: MatterBodyV1): string[] => {
  const t = template()
  const labels = paragraphLabels(m, 'petition', t.numbering)
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'petition', template: t, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'काल्पनिक फ़ाइल', labels,
    values: { advocateName: 'काल्पनिक अधिवक्ता', advocateEnrolment: 'नामांकन-१', place: 'काल्पनिक नगर', date: '2030-01-10', caseNumber: 'काल्पनिक वाद १', deponent: 'ज़ोरवन क्विलफ़ेदर' },
    now: NOW, newId: () => `id-${++n}`, hindiLines: true,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const out: string[] = []
  for (const sd of doc.sections) for (const b of sd.blocks) {
    if (b.kind === 'paragraph' || b.kind === 'heading') out.push(b.runs.map((r) => r.text).join(''))
    else if (b.kind === 'table') for (const row of b.rows) for (const cell of row.cells) if ('text' in cell.value) out.push(cell.value.text)
  }
  return out
}

describe('Hindi fixed lines in the built paper', () => {
  it('prints the index header labels and the no-earlier-petition line in Hindi', () => {
    const lines = linesOf(hindiPetition())
    expect(lines).toContain('क्रम संख्या')
    expect(lines).toContain('विवरण')
    expect(lines).toContain('पृष्ठ संख्या')
    expect(lines).not.toContain('Sl. No.')
    expect(lines).not.toContain('No earlier petition on this cause has been filed by the petitioners in this Hon\'ble Court or in any other court.')
    expect(lines.some((line) => /पूर्व याचिका/.test(line))).toBe(true)
  })

  it('has a Hindi word for the Annexure column', () => {
    expect(hindiFixedLine('Annexure', { language: 'hi', hindiLines: true })).toBe('अनुलग्नक')
  })
})
