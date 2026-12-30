// Which case details each document type needs in its file: every one of the 20 shipped types, the one type whose
// cause-title questions answer the court and suit number, and an unknown type. Invented values only.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { DETAIL_LABELS } from './printedTexts'
import { CAUSE_TITLE_DETAIL_FIELDS, neededCaseDetailsFor, unprintedCaseDetailsFor } from './neededCaseDetails'

const ALL_FIELDS = DETAIL_LABELS.map(({ field }) => field)

describe('neededCaseDetailsFor', () => {
  it('covers all 23 document types', () => {
    expect(ALL_DEFINITIONS).toHaveLength(23)
  })

  // Notices carry no cause title and no oath; appeals print no name of a deponent. A replication prints the deponent's
  // name above DEPONENT (its plaintiff, or the typed detail).
  const NOTICES = ['notice_tpa_106', 'notice_ni_138']
  const NO_DEPONENT = [...NOTICES, 'first_appeal', 'second_appeal', 'fafo', 'special_appeal']
  // gf40: a bench is a High Court seat; no district or appellate court paper prints one, and the papers that ask
  // their own cause-title questions (court and suit number) ask no bench either.
  const NO_BENCH = ['replication', 'first_appeal', 'fafo']

  it('names the details a file has no place for', () => {
    for (const { id } of ALL_DEFINITIONS) {
      expect([...unprintedCaseDetailsFor(id)], id).toEqual([
        ...(NOTICES.includes(id) ? CAUSE_TITLE_DETAIL_FIELDS : []),
        ...(NO_BENCH.includes(id) ? ['bench'] : []),
        ...(NO_DEPONENT.includes(id) ? ['deponent'] : [])])
    }
    expect(unprintedCaseDetailsFor('not_a_shipped_type').size).toBe(0)
  })

  it('asks for every detail the file prints, except court, bench and case number when the type asks them as cause-title questions', () => {
    for (const definition of ALL_DEFINITIONS) {
      const replaced = definition.causeTitleQuestions !== undefined
      const expected = ALL_FIELDS.filter((field) => !(replaced && CAUSE_TITLE_DETAIL_FIELDS.includes(field))
        && !(NOTICES.includes(definition.id) && field === 'date')
        && !unprintedCaseDetailsFor(definition.id).has(field))
      expect(neededCaseDetailsFor(definition.id).map(({ field }) => field), definition.id).toEqual(expected)
      // Labels travel with their fields, in the order the Entry form asks them.
      expect(neededCaseDetailsFor(definition.id)).toEqual(
        DETAIL_LABELS.filter(({ field }) => expected.includes(field)),
      )
    }
  })

  it('drops the three fields for the papers that ask the court and suit number themselves (gf40 adds evidence)', () => {
    const replaced = ALL_DEFINITIONS.filter((d) => d.causeTitleQuestions !== undefined).map((d) => d.id)
    expect(replaced).toEqual(['injunction_application', 'evidence_affidavit'])
    expect(neededCaseDetailsFor('injunction_application').map(({ field }) => field))
      .toEqual(['advocateName', 'advocateEnrolment', 'counselFor', 'deponent', 'place', 'date'])
    expect(neededCaseDetailsFor('evidence_affidavit').map(({ field }) => field))
      .toEqual(['advocateName', 'advocateEnrolment', 'counselFor', 'deponent', 'place', 'date'])
  })

  it('keeps every field for a High Court paper and no bench for a district court paper', () => {
    for (const id of ['petition', 'stay']) {
      expect(neededCaseDetailsFor(id).map(({ field }) => field), id).toEqual(ALL_FIELDS)
    }
    // A replication prints the deponent's name above DEPONENT (its plaintiff, or the typed detail), so the detail
    // stays asked; only the bench has no line there. Combined with the unprinted list above.
    expect(neededCaseDetailsFor('replication').map(({ field }) => field))
      .toEqual(ALL_FIELDS.filter((field) => field !== 'bench'))
  })

  it('keeps every field for an unknown or absent type', () => {
    expect(neededCaseDetailsFor('not_a_shipped_type').map(({ field }) => field)).toEqual(ALL_FIELDS)
    expect(neededCaseDetailsFor(undefined).map(({ field }) => field)).toEqual(ALL_FIELDS)
  })
})

// A first appeal prints no bench line in a new draft, so its bench stands under the unprinted details; a paper whose
// cause title prints the bench, such as the second appeal, keeps it as a needed detail. An old draft (no paperLayout 2)
// keeps its bench line in every paper, so its bench stays needed there, as before.
describe('bench under the unprinted details for papers without a bench line', () => {
  it('names the bench unprinted for a first appeal and keeps it needed for a paper that prints one', () => {
    expect(unprintedCaseDetailsFor('first_appeal')).toContain('bench')
    expect(neededCaseDetailsFor('first_appeal').map(({ field }) => field)).not.toContain('bench')
    expect(unprintedCaseDetailsFor('second_appeal')).not.toContain('bench')
    expect(neededCaseDetailsFor('second_appeal').map(({ field }) => field)).toContain('bench')
  })

  it('keeps the bench of an old first appeal as a needed printed detail, as before', () => {
    expect(unprintedCaseDetailsFor('first_appeal', {})).not.toContain('bench')
    expect(neededCaseDetailsFor('first_appeal', {}).map(({ field }) => field)).toContain('bench')
  })
})
