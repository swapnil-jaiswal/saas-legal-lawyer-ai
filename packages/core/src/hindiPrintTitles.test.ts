// Five Hindi papers print their own title heading in Devanagari: the injunction application, the impleadment
// application, the stay-vacation application, the bail application and the writ rejoinder affidavit. Invented only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { hindiDocumentTitle } from './hindiPrint'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument } from './document'
import type { MatterBodyV1 } from './matter'

const TITLES: Readonly<Record<string, string>> = {
  injunction_application: 'अस्थायी निषेधाज्ञा आवेदन',
  other_party_application: 'पक्षकार बनाए जाने हेतु आवेदन',
  interim_order_application: 'अंतरिम आदेश निरस्त करने हेतु आवेदन',
  criminal_application: 'ज़मानत आवेदन',
  writ_rejoinder_affidavit: 'प्रत्युत्तर शपथपत्र',
}
const headings = (docTypeId: string, draftLanguage: 'en' | 'hi'): string[] => {
  const m = { ...emptyMatter(), docTypeId, draftLanguage } as unknown as MatterBodyV1
  let n = 0
  const doc: CaseDocument = buildCaseDocument({
    matter: m, document: docTypeId as never,
    template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(),
    values: { advocateName: 'काल्पनिक', advocateEnrolment: 'नामांकन-१', place: 'काल्पनिक नगर',
      date: '2030-01-10', caseNumber: 'काल्पनिक १', deponent: 'ज़ोरवन क्विलफ़ेदर' },
    now: '2030-01-10T10:00:00.000Z', newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return doc.sections.flatMap((s) => s.blocks.flatMap((b) =>
    (b.kind === 'heading' ? [b.runs.map((r) => r.text).join('')] : [])))
}

describe('the five Hindi paper titles print in Devanagari', () => {
  it('holds the Devanagari title for each of the five in the print table', () => {
    for (const [id, title] of Object.entries(TITLES)) expect(hindiDocumentTitle(id), id).toBe(title)
  })

  it('prints the Devanagari title heading on the Hindi paper', () => {
    for (const [id, title] of Object.entries(TITLES)) expect(headings(id, 'hi'), id).toContain(title)
  })

  it('keeps the English title heading on an English paper', () => {
    expect(headings('injunction_application', 'en')).toContain('Application for temporary injunction')
    expect(headings('criminal_application', 'en')).toContain('Bail application')
  })
})
