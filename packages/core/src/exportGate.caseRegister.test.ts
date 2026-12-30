// C6c: the register in the export gate. Fails until ExportGateInput takes registerBlocks and the gate has the two items.
import { describe, expect, it } from 'vitest'
import type { ExportGateInput } from './export'
import { exportGate } from './exportGate'
import { matterOf } from './caseFixtures'
import type { CourtTemplateV1 } from './courtFormat'
import type { DocumentId } from './matter'

const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1

const input = (registerBlocks?: { undecided: number; redraft: string[]; unread?: boolean }, documentId?: DocumentId): ExportGateInput => ({ matter: matterOf({ paperLayout: 2 }), template,
  unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [],
  ...(documentId === undefined ? {} : { documentId }),
  ...(registerBlocks === undefined ? {} : { registerBlocks }) })
const statuses = (blocks?: { undecided: number; redraft: string[]; unread?: boolean }, documentId?: DocumentId): Record<string, string> =>
  Object.fromEntries(exportGate(input(blocks, documentId)).items.map((item) => [item.id, item.status]))

describe('the register in the export gate', () => {
  it('blocks while a flag is undecided and while a section rests on replaced words', () => {
    expect(statuses({ undecided: 1, redraft: [] })).toMatchObject({ register_undecided: 'block', register_redraft: 'pass' })
    expect(statuses({ undecided: 0, redraft: ['facts'] })).toMatchObject({ register_undecided: 'pass', register_redraft: 'block' })
  })
  it('blocks while the case record is unread and passes once it is read', () => {
    expect(statuses({ undecided: 0, redraft: [], unread: true })).toMatchObject({ register_unread: 'block', register_undecided: 'pass' })
    expect(statuses({ undecided: 0, redraft: [] })).toMatchObject({ register_unread: 'pass', register_undecided: 'pass' })
  })
  it('leaves the section 138 amount check off every other paper when the register is on', () => {
    expect(statuses({ undecided: 0, redraft: [] })).not.toHaveProperty('cheque_demand_amount')
    expect(statuses({ undecided: 0, redraft: [] }, 'stay')).not.toHaveProperty('cheque_demand_amount')
    expect(statuses({ undecided: 0, redraft: [] }, 'notice_ni_138')).toHaveProperty('cheque_demand_amount', 'empty')
  })
  it('changes no other item', () => {
    const { register_undecided: a, register_redraft: b, register_unread: c, ...rest } = statuses({ undecided: 2, redraft: ['facts'] })
    expect([a, b, c]).toEqual(['block', 'block', 'pass'])
    expect(rest).toEqual(statuses())
  })
})
