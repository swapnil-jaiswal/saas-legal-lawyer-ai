// The "said application" on an application paper is this paper only where the sentence does not point elsewhere; an
// appeal's decision counts as dated only with a real calendar date, and an order numbered elsewhere is not that decision.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'
import type { DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'

const AT = '2099-01-01T00:00:00Z'
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [para(`${sectionId}-1`, text)], instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: MatterBodyV1['parties'][number]['role'], order: number, name: string) => ({
  id, role, order, name, aliases: [], description: 'Invented description', address: '1 Invented Lane, Invented Town',
})
const paper = (document: DocumentId, sections: Record<string, SectionDraft>,
  extra: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: document, draftLanguage: 'en',
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  sections: sections as MatterBodyV1['sections'],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Invented Side',
    deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '1 June 2030' },
  ...extra,
})
const refs = (m: MatterBodyV1): string[] => notesBeforeDownload({ matter: m, document: m.docTypeId ?? 'petition',
  template: null, left: [] }).filter((one) => one.kind === 'reference_undefined').map((one) => one.detail)

describe('notesBeforeDownload: a reference that points elsewhere', () => {
  it('notes the said application on an application paper when the sentence points to another one', () => {
    expect(refs(paper('misc_application', {
      application: sec('application', 'The said application was allowed by the trial court.'),
    }))).toEqual(['application'])
    expect(refs(paper('misc_application', {
      application: sec('application', 'The said application was rejected by the trial court.'),
    }))).toEqual(['application'])
    expect(refs(paper('misc_application', {
      application: sec('application', 'The said application was dismissed.'),
    }))).toEqual(['application'])
  })

  it('notes the order under appeal when the sentence begins with The order', () => {
    expect(refs(paper('first_appeal', {
      grounds_of_appeal: sec('grounds_of_appeal', 'The order under appeal is bad.'),
    }))).toEqual(['order'])
  })

  it('notes the judgment under appeal when the impugned order date is not a date', () => {
    expect(refs(paper('first_appeal', {
      grounds_of_appeal: sec('grounds_of_appeal', 'The judgment under appeal is bad.'),
    }, { impugnedOrder: { text: 'The impugned order was passed.', date: 'pending', authority: 'Invented Court', reference: '' } })))
      .toEqual(['judgment'])
  })

  it('gives no note for a judgment when the facts date an order', () => {
    expect(refs(paper('first_appeal', {
      facts: sec('facts', 'The trial court passed an interim order on 5 March 2030.'),
      grounds_of_appeal: sec('grounds_of_appeal', 'The judgment under appeal is bad.'),
    }))).toEqual([])
  })

  it('gives no note for a judgment when the facts date the order under appeal', () => {
    expect(refs(paper('first_appeal', {
      facts: sec('facts', 'The impugned order dated 5 March 2030 was passed by the trial court.'),
      grounds_of_appeal: sec('grounds_of_appeal', 'The judgment under appeal is bad.'),
    }, { impugnedOrder: { text: 'The impugned order was passed.', date: '', authority: 'Invented Court', reference: '' } })))
      .toEqual([])
  })
})
