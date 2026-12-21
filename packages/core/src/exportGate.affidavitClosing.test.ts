// Sol #2 (re-check gap): a nonempty sworn affidavit must print its own closing verification, and the download gate
// must stop the file when it cannot. Each document layout that holds a sworn affidavit closes it through a verification
// slot that names it (`closes`); a petition-style verification (`sectionId`) covers its sworn sections another way.
import { describe, expect, it } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { unclosedAffidavitTitles } from './exportGate'
import { emptyMatter } from './matterOps'
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1, Paragraph } from './matter'

const withText = (matter: MatterBodyV1, key: string): MatterBodyV1 => {
  const paragraph: Paragraph = { id: 'p1', text: 'The deponent states the facts.', basis: 'personal_knowledge', factIds: [] } as Paragraph
  return { ...matter, sections: { ...matter.sections, [key]: { revisions: [{ id: 'r1', paragraphs: [paragraph] }], pointer: 'r1' } } } as unknown as MatterBodyV1
}

describe('closing coverage of every sworn affidavit layout', () => {
  it('every definition with a sworn model affidavit lays out a closing verification', () => {
    for (const definition of ALL_DEFINITIONS) {
      const hasClosing = definition.layout.some((slot) => slot.kind === 'part' && slot.part === 'verification_block')
      const swornModel = definition.layout.some((slot) => {
        if (slot.kind !== 'model') return false
        const section = definition.sections.find((one) => one.key === slot.section)
        return section !== undefined && section.source === 'model' && section.sworn
      })
      if (swornModel) expect(hasClosing, `${definition.id} lays out a sworn affidavit without a closing verification`).toBe(true)
    }
  })
})

describe('the gate stops a nonempty affidavit that will print no closing verification', () => {
  const interim = ALL_DEFINITIONS.find((one) => one.id === 'interim_relief_application') as DocTypeDefinition
  const unclosed: DocTypeDefinition = {
    ...interim,
    layout: interim.layout.filter((slot) => !(slot.kind === 'part' && slot.part === 'verification_block')),
  } as DocTypeDefinition

  it('names the affidavit when its closing slot is gone and the affidavit holds text', () => {
    const matter = withText(emptyMatter(), 'application_affidavit')
    expect(unclosedAffidavitTitles(matter, unclosed)).toEqual(['Affidavit in support'])
  })

  it('names nothing while the affidavit is empty or the layout closes it', () => {
    expect(unclosedAffidavitTitles(emptyMatter(), unclosed)).toEqual([])
    expect(unclosedAffidavitTitles(withText(emptyMatter(), 'application_affidavit'), interim)).toEqual([])
  })
})
