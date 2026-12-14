// A basis stored as an empty text (when the advocate chose Not set) reads back as no basis: the draft opens again,
// and the download gate, a merge and a backup all see no basis.
import { describe, expect, it } from 'vitest'
import { parseMatterBody } from './matterOps'
import { exportGate } from './exportGate'
import { mergeDrafts } from './drafts'
import { decryptBackup, encryptBackup } from './backup'
import type { BackupPayload, DraftRecord } from './types'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGateInput } from './export'

const AT = '2030-01-01T00:00:00Z'
const TEXT = 'Zorvan Quillfeather states this for Mirel Tandakar.'
const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1

const storedBody = (basis: unknown): Record<string, unknown> => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
  sections: { affidavit: { sectionId: 'affidavit', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'a1', text: TEXT, factIds: [], basis }] }] } },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})

const record = (body: Record<string, unknown>): DraftRecord => ({
  schemaVersion: 1,
  meta: { id: 'd1', title: 'Invented draft', status: 'in_progress', dueDate: null, urgent: false, nextDate: null,
    orderNote: '', paperSize: 'A4', createdAt: AT, updatedAt: AT, versions: { devA: 1 }, revision: 1, deleted: false },
  body,
})

const gateInput = (matter: ExportGateInput['matter']): ExportGateInput => ({
  matter, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: { items: [], complete: true }, importPending: false, defects: [],
})

describe('a stored basis of empty text means no basis', () => {
  it('opens a draft stored with an empty basis and reads the paragraph as having none', () => {
    const read = parseMatterBody(storedBody(''))
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.sections.affidavit?.revisions[0]?.paragraphs[0]?.basis).toBeNull()
  })

  it('still refuses an unknown basis value as before', () => {
    const read = parseMatterBody(storedBody('other'))
    expect(read.ok).toBe(false)
    if (!read.ok) expect(read.errors.some((line) => line.includes('.basis is not one of'))).toBe(true)
  })

  it('the download gate treats it as no basis and blocks on the sworn paragraph', () => {
    const read = parseMatterBody(storedBody(''))
    expect(read.ok).toBe(true)
    if (!read.ok) return
    const gate = exportGate(gateInput(read.matter))
    const item = gate.items.find((entry) => entry.id === 'sworn_basis')
    expect(item?.status).toBe('block')
    expect(item?.detail).toContain('Affidavit')
    expect(gate.canExport).toBe(false)
  })

  it('a backup keeps the stored text as it is and opening it again reads no basis', async () => {
    const payload: BackupPayload = { schemaVersion: 1, exportedAt: AT, drafts: [record(storedBody(''))] }
    const password = 'correct ' + 'horse 1'
    const file = await encryptBackup(payload, password, { iterations: 1000 })
    const restored = await decryptBackup(file, password)
    expect(restored).toEqual(payload)
    const read = parseMatterBody(restored.drafts[0]!.body)
    expect(read.ok).toBe(true)
    if (read.ok) expect(read.matter.sections.affidavit?.revisions[0]?.paragraphs[0]?.basis).toBeNull()
  })

  it('a merge carries the stored draft and opening the result reads no basis', () => {
    const remote = record(storedBody(''))
    const merged = mergeDrafts(null, remote, AT, () => 'new-1')
    expect(merged.record).toEqual(remote)
    const read = parseMatterBody(merged.record!.body)
    expect(read.ok).toBe(true)
    if (read.ok) expect(read.matter.sections.affidavit?.revisions[0]?.paragraphs[0]?.basis).toBeNull()
  })
})
