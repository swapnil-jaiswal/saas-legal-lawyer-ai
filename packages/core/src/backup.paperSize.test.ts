// A backup made before paperSize was stored holds a draft with no paperSize. Restore fills the size the workspace
// already used for such a draft, A4, before validation; every other field is untouched, and a wrong paperSize or any
// other damaged field is still refused. Made-up names and facts only; the password is assembled at runtime.
import { describe, expect, it } from 'vitest'
import type { BackupPayload, DraftRecord } from './types'
import { decryptBackup, encryptBackup, normalizeDraftForRestore, DEFAULT_RESTORE_PAPER_SIZE } from './backup'
import { validateMeta } from './drafts'

const PASSWORD = 'correct ' + 'horse 1'
const OTHER_PASSWORD = 'other ' + 'password 2'

const paperless = (id: string, title: string, over: Record<string, unknown> = {}): DraftRecord => {
  const meta: Record<string, unknown> = {
    id,
    title,
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    versions: { 'dev-old': 1 },
    revision: 1,
    deleted: false,
    ...over,
  }
  delete meta.paperSize
  return { schemaVersion: 1, meta: meta as unknown as DraftRecord['meta'], body: { note: `invented body ${id}` } }
}

const withPaper = (id: string, title: string, paperSize: string): DraftRecord => ({
  ...paperless(id, title),
  meta: { ...paperless(id, title).meta, paperSize: paperSize as DraftRecord['meta']['paperSize'] },
})

const open = async (drafts: unknown[]): Promise<BackupPayload> => {
  const value = { schemaVersion: 1, exportedAt: '2026-12-21T10:00:00Z', drafts }
  const file = await encryptBackup(value as unknown as BackupPayload, PASSWORD, { iterations: 1000 })
  return decryptBackup(file, PASSWORD)
}

describe('a backup draft with no paperSize', () => {
  it('uses one named constant for the A4 default', () => {
    expect(DEFAULT_RESTORE_PAPER_SIZE).toBe('A4')
  })

  it('is restored with A4 and keeps every other field as the file wrote it, without mutating the input', async () => {
    const one = paperless('d1', 'Invented old petition', { futureField: 'kept' })
    const before = structuredClone(one)
    const read = await open([one])
    expect(read.drafts).toHaveLength(1)
    const meta = read.drafts[0]!.meta
    expect(meta.paperSize).toBe('A4')
    expect(meta).toEqual({ ...before.meta, paperSize: 'A4' })
    expect(read.drafts[0]!.body).toEqual(before.body)
    expect(read.drafts[0]!.schemaVersion).toBe(1)
    // The input record was not mutated by normalising it.
    expect(one).toEqual(before)
    expect(one.meta).not.toHaveProperty('paperSize')
  })

  it('defaults only the paperless drafts in a mixed file, leaving the others untouched', async () => {
    const missing = paperless('d-missing', 'Invented old petition')
    const legal = withPaper('d-legal', 'Invented old stay', 'legal')
    const a4 = withPaper('d-a4', 'Invented old notice', 'A4')
    const read = await open([missing, legal, a4])
    expect(read.drafts.map((d) => [d.meta.id, d.meta.paperSize])).toEqual([
      ['d-missing', 'A4'], ['d-legal', 'legal'], ['d-a4', 'A4'],
    ])
    expect(read.drafts[1]).toEqual(legal)
    expect(read.drafts[2]).toEqual(a4)
    expect(read.drafts[0]!.body).toEqual(missing.body)
  })

  it('defaults two paperless drafts in the same file', async () => {
    const first = paperless('d1', 'Invented first old petition')
    const second = paperless('d2', 'Invented second old petition')
    const read = await open([first, second])
    expect(read.drafts.map((d) => [d.meta.id, d.meta.title, d.meta.paperSize])).toEqual([
      ['d1', 'Invented first old petition', 'A4'],
      ['d2', 'Invented second old petition', 'A4'],
    ])
    expect(read.drafts[0]!.body).not.toBe(read.drafts[1]!.body)
  })

  it('defaults a deleted draft with no paper size and keeps it deleted', async () => {
    const gone = paperless('d-gone', 'Invented deleted old petition', { deleted: true })
    const read = await open([gone])
    expect(read.drafts[0]!.meta).toMatchObject({ id: 'd-gone', paperSize: 'A4', deleted: true })
  })

  it('never changes validateMeta for its other callers: absent paperSize is still an error there', () => {
    const raw = paperless('d1', 'Invented old petition').meta
    expect(validateMeta(raw)).toContain('paperSize is not a known size')
  })

  it('still refuses a paperSize that is present but wrong, and every other damaged field', async () => {
    const badPaper: unknown[] = [7, 'A5', {}, [], null, true]
    for (const paperSize of badPaper) {
      const damaged = { ...paperless('d1', 'Invented old petition'), meta: { ...paperless('d1', 'Invented old petition').meta, paperSize } }
      await expect(open([damaged])).rejects.toMatchObject({ code: 'bad_format' })
    }
    const otherDamage = [
      paperless('d1', 'Invented old petition', { deleted: 'false' }),
      paperless('d1', 'Invented old petition', { revision: 9 }),
      paperless('d1', 'Invented old petition', { createdAt: 'not a date' }),
      paperless('d1', 'Invented old petition', { orderNote: 'x'.repeat(281) }),
      { ...paperless('d1', 'Invented old petition'), body: 'not an object' },
    ]
    for (const damaged of otherDamage) {
      await expect(open([damaged])).rejects.toMatchObject({ code: 'bad_format' })
    }
  })

  it('checks the password and ciphertext before the contents, as before', async () => {
    const file = await encryptBackup(
      { schemaVersion: 1, exportedAt: '2026-12-21T10:00:00Z', drafts: [paperless('d1', 'Invented old petition')] },
      PASSWORD,
      { iterations: 1000 },
    )
    await expect(decryptBackup(file, OTHER_PASSWORD)).rejects.toMatchObject({ code: 'wrong_password' })
    const tampered = { ...file, data: `${file.data.slice(0, -4)}AAAA` }
    await expect(decryptBackup(tampered, PASSWORD)).rejects.toMatchObject({ code: 'wrong_password' })
  })

  it('normalises a record handed straight to restore without mutating it', () => {
    const one = paperless('d1', 'Invented old petition')
    const before = structuredClone(one)
    const normalised = normalizeDraftForRestore(one)
    expect(normalised.meta.paperSize).toBe('A4')
    expect(one).toEqual(before)
    expect(one.meta).not.toHaveProperty('paperSize')
    const kept = withPaper('d2', 'Invented old stay', 'legal')
    expect(normalizeDraftForRestore(kept)).toEqual(kept)
    expect(normalizeDraftForRestore(kept).meta.paperSize).toBe('legal')
  })
})
