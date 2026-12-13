// The version 1 section names stay an exact union, and the prompt name of a version 1 section is built from it, so a
// typing mistake in either fails to compile. This file is type-checked with the rest of packages/core (tsc -p
// packages/core/tsconfig.json runs over src/**/*.ts), and it runs as an ordinary test file as well.
import { describe, expect, it } from 'vitest'
import type { ModelSectionId, SectionId, V1SectionId } from './matter'

describe('the version 1 section names', () => {
  it('are an exact union: a name that does not exist, or a code-built section as a model section, does not compile', () => {
    // @ts-expect-error a version 1 section that does not exist is a compile error, not a string
    const typo: V1SectionId = 'not_a_section_at_all'
    // @ts-expect-error the two sections built by code are not model sections
    const builtByCode: ModelSectionId = 'cause_title'
    // @ts-expect-error neither is the list of dates
    const listOfDates: ModelSectionId = 'list_of_dates'
    // @ts-expect-error a section of another document type is that definition's own key, never a version 1 section
    const otherType: ModelSectionId = 'notice_subject'
    // The names that do exist compile, and a matter may hold a key of any definition beside them.
    const facts: ModelSectionId = 'facts'
    const kept: SectionId = 'stay_affidavit'
    const other: SectionId = 'notice_subject'
    expect([typo, builtByCode, listOfDates, otherType, facts, kept, other]).toHaveLength(7)
  })

  it('give the version 1 prompt names, which reject a typing mistake as well', () => {
    // The relay's prompt name for a version 1 section is `section.${ModelSectionId}`; this is that type, so the check
    // below is the one the relay's prompt store makes.
    type V1PromptName = `section.${ModelSectionId}` | 'system.common' | 'revise' | 'support_check'
    const facts: V1PromptName = 'section.facts'
    const stay: V1PromptName = 'section.stay_affidavit'
    // @ts-expect-error a mistyped version 1 prompt name does not compile
    const typo: V1PromptName = 'section.facts2'
    // @ts-expect-error a code-built section has no prompt, so it has no prompt name either
    const noPrompt: V1PromptName = 'section.cause_title'
    expect([facts, stay, typo, noPrompt]).toHaveLength(4)
  })
})
