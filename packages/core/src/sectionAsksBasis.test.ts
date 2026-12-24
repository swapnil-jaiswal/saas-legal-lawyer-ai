// No document type may hold a paragraph that stops the download for want of a basis while its card has no place to
// state one: what the gate and the request builder ask for, the card asks for. The grounds and the prayer are the
// one named exception: they are argument, not fact.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { BASIS_EXEMPT_SECTIONS, sectionAsksBasis, swornTextsReading } from './buildDocument'
import type { DocumentId } from './matter'

describe.each(ALL_DEFINITIONS.map((definition) => [definition.id, definition] as const))('%s', (id, definition) => {
  const document = id as DocumentId
  const swornContext = definition.sections
    .filter((section) => section.source === 'model' && section.sworn)
    .flatMap((section) => [...section.contextFrom])
  it('asks for a basis in every sworn section that is not exempt', () => {
    for (const section of definition.sections) {
      if (section.sworn) expect(sectionAsksBasis(document, section.key), section.key).toBe(true)
    }
  })
  it('asks for a basis in every section a printed sworn text reads, and in no other', () => {
    for (const section of definition.sections) {
      const exempt = BASIS_EXEMPT_SECTIONS.includes(section.key as DocumentId)
      const wanted = !exempt && (section.sworn || swornContext.includes(section.key))
      expect(sectionAsksBasis(document, section.key), section.key).toBe(wanted)
      if (wanted) expect(swornTextsReading(document, section.key).length, section.key).toBeGreaterThan(0)
    }
  })
})

it('writes the exception down: only the legal grounds and the prayer', () => {
  expect([...BASIS_EXEMPT_SECTIONS]).toEqual(['grounds', 'prayer', 'interim_prayer', 'application_prayer'])
  expect(sectionAsksBasis('petition', 'grounds')).toBe(false)
  expect(sectionAsksBasis('petition', 'prayer')).toBe(false)
  // The prayer of an application stands under a key of its own.
  expect(sectionAsksBasis('interim_relief_application', 'interim_prayer')).toBe(false)
  expect(sectionAsksBasis('interim_relief_application', 'application')).toBe(true)
  expect(sectionAsksBasis('stay', 'stay_application')).toBe(true)
  expect(sectionAsksBasis('misc_application', 'application')).toBe(true)
  expect(sectionAsksBasis('replication', 'reply')).toBe(true)
  expect(sectionAsksBasis('rejoinder', 'reply')).toBe(true)
})

it('names the sworn text that reads the section', () => {
  expect(swornTextsReading('petition', 'facts')).toEqual(['Affidavit', 'Verification'])
  expect(swornTextsReading('misc_application', 'application')).toEqual(['Affidavit in support'])
  expect(swornTextsReading('stay', 'stay_application')).toEqual(['Affidavit in support of the stay application'])
  expect(swornTextsReading('replication', 'reply')).toEqual(['Verification'])
  expect(swornTextsReading('rejoinder', 'reply')).toEqual(['Affidavit in support of the rejoinder'])
  expect(swornTextsReading('petition', 'affidavit')).toEqual(['Affidavit'])
})

it('asks for nothing in a section or a type that is not held', () => {
  expect(sectionAsksBasis('writ_petition' as DocumentId, 'invented_section')).toBe(false)
  expect(sectionAsksBasis('invented_type' as DocumentId, 'affidavit')).toBe(false)
  expect(swornTextsReading('invented_type' as DocumentId, 'affidavit')).toEqual([])
})
