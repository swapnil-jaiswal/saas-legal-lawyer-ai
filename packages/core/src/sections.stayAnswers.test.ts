// The filed-under answer typed on the stay application's questions panel reaches the drafting request of a
// version 1 stay section, as it already does for every later document type.
import { describe, expect, it } from 'vitest'
import { buildSectionRequest } from './sections'
import { emptyMatter } from './matterOps'

describe('buildSectionRequest for a stay application', () => {
  it('carries the filed-under answer from docAnswers', () => {
    const m = { ...emptyMatter(), docTypeId: 'stay', docAnswers: { filed_under: 'Section 151 of the Code of Civil Procedure' } }
    const request = buildSectionRequest({ m, matterId: 'mat-1', sectionId: 'stay_application', instruction: null,
      requestId: 'req-1', passageText: () => null })
    expect(request.matter.answers).toEqual([
      { question: 'Filed under (section, order or rule, and the Act)', answer: 'Section 151 of the Code of Civil Procedure' },
    ])
  })
})
