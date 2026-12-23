import { describe, expect, it } from 'vitest'
import { counterAffidavitVerificationWarnings } from './counterAffidavitCheck'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { SectionDraft, SectionId } from './matter'

const sec = (sectionId: SectionId, text: string): SectionDraft => ({ sectionId, status: 'approved', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: '2099-01-01T00:00:00.000Z', instruction: null, model: null,
    promptVersion: null, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }] }] })
const warnings = (verification: string): string[] => counterAffidavitVerificationWarnings({ ...emptyMatter(),
  docTypeId: 'writ_rejoinder_affidavit', sections: { rejoinder_para_wise: sec('rejoinder_para_wise', 'Invented reply.'),
    verification: sec('verification', verification) } }, 'writ_rejoinder_affidavit',
structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1)

describe('the counter affidavit named in other ways', () => {
  it('is another document', () => {
    for (const text of ['I verify paragraph 9 of the said counter affidavit.', 'I verify paragraph 9 of the aforesaid counter affidavit.',
      'मैं प्रतिशपथपत्र के पैरा 9 का सत्यापन करता हूँ।', 'मैं प्रति-शपथपत्र के पैरा 9 का सत्यापन करता हूँ।',
      'मैं प्रति शपथ पत्र के पैरा 9 का सत्यापन करता हूँ।', 'पैरा 9 जवाबी शपथ-पत्र का']) {
      expect(warnings(text), text).toEqual([])
    }
  })
})
