// Which case details each document type needs in its file: every one of the 20 shipped types, the one type whose
// cause-title questions answer the court and suit number, and an unknown type. Invented values only.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { DETAIL_LABELS } from './printedTexts'
import { CAUSE_TITLE_DETAIL_FIELDS, neededCaseDetailsFor } from './neededCaseDetails'

const ALL_FIELDS = DETAIL_LABELS.map(({ field }) => field)

describe('neededCaseDetailsFor', () => {
  it('covers all 22 document types', () => {
    expect(ALL_DEFINITIONS).toHaveLength(22)
  })

  it('asks for every detail except court, bench and case number only when the type asks them as cause-title questions', () => {
    for (const definition of ALL_DEFINITIONS) {
      const replaced = definition.causeTitleQuestions !== undefined
      const expected = replaced ? ALL_FIELDS.filter((field) => !CAUSE_TITLE_DETAIL_FIELDS.includes(field)) : ALL_FIELDS
      expect(neededCaseDetailsFor(definition.id).map(({ field }) => field), definition.id).toEqual(expected)
      // Labels travel with their fields, in the order the Entry form asks them.
      expect(neededCaseDetailsFor(definition.id)).toEqual(
        DETAIL_LABELS.filter(({ field }) => expected.includes(field)),
      )
    }
  })

  it('drops the three fields only for the temporary injunction application', () => {
    const replaced = ALL_DEFINITIONS.filter((d) => d.causeTitleQuestions !== undefined).map((d) => d.id)
    expect(replaced).toEqual(['injunction_application'])
    expect(neededCaseDetailsFor('injunction_application').map(({ field }) => field))
      .toEqual(['advocateName', 'advocateEnrolment', 'counselFor', 'deponent', 'place', 'date'])
  })

  it('keeps every field for the replication and the evidence affidavit', () => {
    for (const id of ['replication', 'evidence_affidavit', 'petition', 'stay']) {
      expect(neededCaseDetailsFor(id).map(({ field }) => field), id).toEqual(ALL_FIELDS)
    }
  })

  it('keeps every field for an unknown or absent type', () => {
    expect(neededCaseDetailsFor('not_a_shipped_type').map(({ field }) => field)).toEqual(ALL_FIELDS)
    expect(neededCaseDetailsFor(undefined).map(({ field }) => field)).toEqual(ALL_FIELDS)
  })
})
