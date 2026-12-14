// No document type may hold a paragraph that stops the download for want of a basis while its card has no place to
// state one: what the gate and the request builder ask for, the card asks for.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { sectionAsksBasis } from './buildDocument'
import type { DocumentId } from './matter'

describe.each(ALL_DEFINITIONS.map((definition) => [definition.id, definition] as const))('%s', (id, definition) => {
  const document = id as DocumentId
  it('asks for a basis in every sworn section', () => {
    for (const section of definition.sections) {
      if (section.sworn) expect(sectionAsksBasis(document, section.key), section.key).toBe(true)
    }
  })
  it('asks for a basis in every section its verification reads, and in no other', () => {
    const read: readonly string[] = definition.sections.find((section) => section.key === 'verification')?.contextFrom ?? []
    for (const section of definition.sections) {
      expect(sectionAsksBasis(document, section.key), section.key).toBe(section.sworn || read.includes(section.key))
    }
  })
})

it('asks for nothing in a section or a type that is not held', () => {
  expect(sectionAsksBasis('writ_petition' as DocumentId, 'invented_section')).toBe(false)
  expect(sectionAsksBasis('invented_type' as DocumentId, 'affidavit')).toBe(false)
})
