// The impleadment application suggests "Order I Rule __ of the Code of Civil Procedure, 1908" with the rule number
// blank. Leaving it untouched is a warning before the download: the file can still be written, but the blank rule
// number is named so the advocate fills it in. Invented answers only.
import { describe, expect, it } from 'vitest'
import { exportGate } from './exportGate'
import { messageIn, messageFor } from './messages'
import { translate } from './i18n'
import { ALL_DEFINITIONS } from './doctypes'
import { emptyMatter } from './matterOps'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1, Paragraph, SectionDraft } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'other_party_application'
const DEFAULT_PROVISION = 'Order I Rule __ of the Code of Civil Procedure, 1908'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1
const NO_ANNEXURES: AnnexureReport = { items: [], complete: true }

const definition = (): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === ID)
  if (found === undefined) throw new Error(`no definition ${ID}`)
  return found
}

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: string, text: string): SectionDraft =>
  ({ sectionId: sectionId as SectionDraft['sectionId'], status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs: [para(`${sectionId}-p1`, text)], instruction: null,
      model: null, promptVersion: null }] })

const matter = (docAnswers: Record<string, string> = {}): MatterBodyV1 => {
  const d = definition()
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) sections[section.key] = sec(section.key, `Invented ${section.key} text.`)
  const required = Object.fromEntries(d.questions.filter((q) => q.required === true).map((q) => [q.key, 'Invented answer.']))
  return { ...emptyMatter(), docTypeId: ID, sections, docAnswers: { ...required, ...docAnswers }, interview: [] }
}

const gate = (m: MatterBodyV1): ReturnType<typeof exportGate> => exportGate({
  matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: NO_ANNEXURES, importPending: false, defects: [], documentId: ID,
} as ExportGateInput)

const warning = (g: ReturnType<typeof exportGate>) => g.items.find((item) => item.id === 'filed_under_blank')

describe('the blank rule number of the impleadment provision', () => {
  it('is a warning, not a stop, when the suggested provision is left untouched', () => {
    const g = gate(matter())
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).not.toContain('filed_under_blank')
    expect(warning(g)).toEqual({ id: 'filed_under_blank', status: 'warn', detail: ['Filed under, rule number'] })
  })

  it('says nothing once the rule number is typed', () => {
    const g = gate(matter({ filed_under: 'Order I Rule 10 of the Code of Civil Procedure, 1908' }))
    expect(g.canExport).toBe(true)
    expect(warning(g)?.status).toBe('pass')
    expect(warning(g)?.detail).toEqual([])
  })

  it('names the blank in English and in Hindi', () => {
    const sentence = messageFor('filed_under_blank')
    expect(sentence).toMatch(/rule number/i)
    expect(messageIn('hi', 'filed_under_blank')).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', 'export_panel.check.filed_under_blank')).toMatch(/rule number/i)
    expect(translate('hi', 'export_panel.check.filed_under_blank')).toMatch(/[\u0900-\u097F]/)
    expect(translate('en', 'export_panel.place.filed_under_rule_number')).toMatch(/rule number/i)
    expect(translate('hi', 'export_panel.place.filed_under_rule_number')).toMatch(/[\u0900-\u097F]/)
  })

  it('the default provision itself carries the blank the warning names', () => {
    expect(definition().questions.find((q) => q.key === 'filed_under')?.defaultAnswer).toBe(DEFAULT_PROVISION)
  })
})
