// The impleadment application's cause title prints the person to be added; that name is printed text of that file,
// and is not counted as a party whose role is not printed. Other documents keep the old rule. Invented names only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { printedTexts } from './printedTexts'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'
import type { ExportGateInput } from './export'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const template = tpl()

const matterFor = (docTypeId: string): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId,
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Invented Vaidehi', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Invented Board of Clerks', aliases: [], description: '' },
    { id: 'n1', role: 'other_person', order: 2, name: 'Invented Trust', aliases: [], description: '' },
  ],
})

const gateOf = (m: MatterBodyV1, documentId: string) => exportGate({
  matter: m, documentId, template, unconfirmed: [], importAllowed: true,
  citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [],
} as ExportGateInput)

const detailsOf = (m: MatterBodyV1, documentId: string): readonly string[] =>
  gateOf(m, documentId).items.find((item) => item.id === 'details_missing')?.detail ?? []

describe('other_person on the impleadment application', () => {
  it('reads the person to be added as a printed text of that application', () => {
    const m = matterFor('other_party_application')
    const texts = printedTexts(m, 'other_party_application', template).map((one) => one.text)
    expect(texts).toContain('Invented Trust')
  })

  it('does not count that person as a role the cause title does not print', () => {
    const m = matterFor('other_party_application')
    expect(detailsOf(m, 'other_party_application').some((line) => line.includes('whose role is not printed'))).toBe(false)
  })

  it('keeps counting an other_person in a petition, whose cause title does not print that role', () => {
    const m = matterFor('petition')
    expect(printedTexts(m, 'petition', template).map((one) => one.text)).not.toContain('Invented Trust')
    expect(detailsOf(m, 'petition')).toContain('1 party whose role is not printed')
  })
})
