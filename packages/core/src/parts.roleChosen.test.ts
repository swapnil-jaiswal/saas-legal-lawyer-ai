// A party whose role is not chosen holds only a placeholder role: the cause title and the memo of parties leave it
// out and it spends no number. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'
import type { DocBlock } from './document'
import type { PartContext, PartValues } from './export'

const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const VALUES: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const texts = (blocks: readonly DocBlock[]): string[] => blocks
  .filter((b) => b.kind === 'paragraph' || b.kind === 'heading')
  .map((b) => (b.kind === 'paragraph' || b.kind === 'heading' ? b.runs.map((r) => r.text).join('') : ''))
const run = (id: 'cause_title' | 'memo_of_parties', m: MatterBodyV1): string[] => {
  let n = 0
  const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: VALUES }
  return texts(buildPart(id, ctx, () => `id-${++n}`).blocks)
}

const matter = (parties: Party[]): MatterBodyV1 =>
  ({ ...emptyMatter(), docTypeId: 'other_party_application', parties })

describe('parts: a party whose role is not chosen', () => {
  it('is left out of the cause title and the memo of parties', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'Invented Vaidehi'),
      party('r1', 'respondent', 2, 'Invented Board of Clerks'),
      party('n1', 'other_person', 3, 'Mirel Tandakar', { roleChosen: false }),
      party('n2', 'other_person', 4, 'Invented Trust'),
    ])
    for (const id of ['cause_title', 'memo_of_parties'] as const) {
      const lines = run(id, m)
      expect(lines, id).not.toContain('1. Mirel Tandakar')
      expect(lines, id).toContain('1. Invented Trust')
    }
  })
})
