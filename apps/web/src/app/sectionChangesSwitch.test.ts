import { describe, expect, it } from 'vitest'
import { applySectionChangeVersion, readSectionChangesSetting, usesSectionChanges } from './sectionChangesSwitch'

describe('section changes switch', () => {
  it('is off when the switch is missing or anything but on or try', () => {
    expect(readSectionChangesSetting({})).toEqual({ enabled: false })
    expect(readSectionChangesSetting({ VITE_SECTION_CHANGES: 'off' })).toEqual({ enabled: false })
    expect(readSectionChangesSetting({ VITE_SECTION_CHANGES: '' })).toEqual({ enabled: false })
  })

  it('turns on only for on, or for try in a browser that asked for the trial', () => {
    expect(readSectionChangesSetting({ VITE_SECTION_CHANGES: 'on' })).toEqual({ enabled: true })
    expect(readSectionChangesSetting({ VITE_SECTION_CHANGES: ' On ' })).toEqual({ enabled: true })
    expect(readSectionChangesSetting({ VITE_SECTION_CHANGES: 'try' })).toEqual({ enabled: false })
  })

  it('applies only to a NEW draft (paperLayout 2), never to an old one', () => {
    expect(usesSectionChanges({}, { VITE_SECTION_CHANGES: 'on' })).toBe(false)
    expect(usesSectionChanges({ paperLayout: 1 }, { VITE_SECTION_CHANGES: 'on' })).toBe(false)
    expect(usesSectionChanges({ paperLayout: 2 }, {})).toBe(false)
    expect(usesSectionChanges({ paperLayout: 2 }, { VITE_SECTION_CHANGES: 'on' })).toBe(true)
  })

  it('marks a revision request for version 2 after either builder, only for a NEW draft with the switch on', () => {
    const revise = { task: 'revise_section', matterId: 'm1', requestId: 'r1', sectionId: 'grounds',
      matter: { parties: [], facts: [], chronology: [], annexures: [], interview: [], impugnedOrder: null,
        reliefSought: '', stay: { sought: false, interimRelief: '' }, answers: [] },
      context: [], authorities: [], current: { sectionId: 'grounds', paragraphs: [] }, instruction: 'Change it.' }
    const env = { VITE_SECTION_CHANGES: 'on' }
    expect(applySectionChangeVersion(revise, { paperLayout: 2 }, env)).toMatchObject({ reviseVersion: 2 })
    expect(applySectionChangeVersion(revise, {}, env)).not.toHaveProperty('reviseVersion')
    expect(applySectionChangeVersion(revise, { paperLayout: 2 }, {})).not.toHaveProperty('reviseVersion')
    const draft = { ...revise, task: 'draft_section' }
    expect(applySectionChangeVersion(draft, { paperLayout: 2 }, env)).not.toHaveProperty('reviseVersion')
  })
})
