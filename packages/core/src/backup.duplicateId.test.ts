// Piece XF2: a backup file that names one id twice. The file is refused when the two drafts differ, and read
// as usual when they are the same draft listed twice. Invented data only; passwords are assembled at runtime.
import { describe, expect, it } from 'vitest'
import type { BackupPayload, DraftRecord } from './types'
import { DUPLICATE_DRAFT_ID, decryptBackup, encryptBackup } from './backup'
import { backupWords } from './i18n-areas/backup'

const PASSWORD = 'correct ' + 'horse 1'

const draft = (id: string, saves: number, body: Record<string, unknown>): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title: 'Invented draft ' + id,
    status: 'in_progress',
    dueDate: null,
    urgent: false,
    nextDate: null,
    orderNote: '',
    paperSize: 'A4',
    createdAt: '2030-01-01T09:00:00Z',
    updatedAt: '2030-01-02T09:00:00Z',
    versions: { devA: saves },
    revision: saves,
    deleted: false,
  },
  body,
})

const open = async (drafts: DraftRecord[]) => {
  const payload: BackupPayload = { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts }
  const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
  return decryptBackup(file, PASSWORD).then(
    (read) => ({ read, error: null as unknown }),
    (error: unknown) => ({ read: null, error }),
  )
}

describe('a backup file that names one id twice', () => {
  it('is refused when the two drafts differ, and the refusal says which damage it is', async () => {
    // Input: two different drafts under one id: the later save first, the older one second. Restoring both in
    //   order would read the second as an older save of the first and its text would never be written.
    // Expected: the whole file is refused as damaged before anything on the device is touched, with the mark the
    //   screen uses to say what happened (two drafts marked as one), not the words for a file that is no backup.
    const { read, error } = await open([
      draft('d1', 2, { note: 'invented first text' }),
      draft('d1', 1, { note: 'invented second text' }),
    ])

    expect(read).toBeNull()
    expect(error).toMatchObject({ code: 'bad_format', reason: DUPLICATE_DRAFT_ID })
  })

  it('is refused when the two differ only in their save counts', async () => {
    // The text is the same but the two records are not: a real second draft, not the same draft twice.
    const { read, error } = await open([draft('d1', 2, { note: 'invented text' }), draft('d1', 1, { note: 'invented text' })])

    expect(read).toBeNull()
    expect(error).toMatchObject({ code: 'bad_format', reason: DUPLICATE_DRAFT_ID })
  })

  it('is refused when the two are not next to each other in the list', async () => {
    // A check that only looked at neighbouring drafts would let this file through: the second d1 comes back
    // after another draft, so every id is remembered, not just the last one.
    const { read, error } = await open([
      draft('d1', 1, { note: 'invented first text' }),
      draft('d2', 1, { note: 'invented other text' }),
      draft('d1', 2, { note: 'invented second text' }),
    ])

    expect(read).toBeNull()
    expect(error).toMatchObject({ code: 'bad_format', reason: DUPLICATE_DRAFT_ID })
  })

  it('is read as it is when the same draft is listed twice', async () => {
    // A file that holds one draft twice loses nothing: the second one is the same record, so it writes nothing.
    const { read, error } = await open([draft('d1', 1, { note: 'invented text' }), draft('d1', 1, { note: 'invented text' })])

    expect(error).toBeNull()
    expect(read?.drafts).toHaveLength(2)
    expect(read?.drafts[0]?.body).toEqual(read?.drafts[1]?.body)
  })

  it('is read as it is when the same draft is written with its keys in another order', async () => {
    // Damage is about the data, never about the order JSON happened to write the keys in.
    const straight = draft('d1', 1, { note: 'invented text', sections: [{ heading: 'One' }] })
    const reordered: DraftRecord = {
      body: { sections: [{ heading: 'One' }], note: 'invented text' },
      meta: straight.meta,
      schemaVersion: 1,
    }
    const { read, error } = await open([straight, reordered])

    expect(error).toBeNull()
    expect(read?.drafts).toHaveLength(2)
  })

  it('says in plain words what happened, in English and in Hindi', () => {
    const en = backupWords['backup.error_duplicate_drafts']?.en ?? ''
    const hi = backupWords['backup.error_duplicate_drafts']?.hi ?? ''
    // Two different drafts marked as one, the device left alone, and a next step.
    expect(en).toMatch(/two different drafts/)
    expect(en).toMatch(/Nothing on this device was changed/)
    expect(en).toMatch(/another backup file/)
    expect(en).not.toContain(', and')
    expect(hi).not.toBe('')
    expect(hi).not.toBe(en)
  })
})
