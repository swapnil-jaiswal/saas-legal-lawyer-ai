// F152B point 5: a backup that names one id twice with two different drafts is refused whole, the refusal names the
// drafts it is about, and the catalogue sentence that names them exists in English and in Hindi. Invented drafts
// only; the password is assembled at runtime.
import { describe, expect, it } from 'vitest'
import type { BackupPayload, DraftRecord } from './types'
import { DUPLICATE_DRAFT_ID, decryptBackup, duplicateDraftTitles, encryptBackup } from './backup'
import { backupWords } from './i18n-areas/backup'

const PASSWORD = 'correct ' + 'horse 1'

const draft = (id: string, title: string, saves: number, note: string): DraftRecord => ({
  schemaVersion: 1,
  meta: {
    id,
    title,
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
  body: { note },
})

const open = async (drafts: DraftRecord[]) => {
  const payload: BackupPayload = { schemaVersion: 1, exportedAt: '2030-01-10T12:00:00Z', drafts }
  const file = await encryptBackup(payload, PASSWORD, { iterations: 1000 })
  return decryptBackup(file, PASSWORD).then(
    (read) => ({ read, error: null as unknown }),
    (error: unknown) => ({ read: null, error }),
  )
}

describe('a refusal that names the drafts it is about', () => {
  it('carries the titles of both drafts under one id, and hands no record back', async () => {
    const { read, error } = await open([
      draft('d1', 'Invented eviction plea', 2, 'invented first text'),
      draft('d1', 'Invented licence plea', 1, 'invented second text'),
    ])

    expect(read).toBeNull()
    expect(error).toMatchObject({ code: 'bad_format', reason: DUPLICATE_DRAFT_ID })
    // Both titles, in the order the file lists the drafts, and nothing invented.
    expect((error as { titles?: string[] }).titles).toEqual(['Invented eviction plea', 'Invented licence plea'])
  })

  it('names each draft once when one id carries three different drafts', async () => {
    const { error } = await open([
      draft('d1', 'Invented eviction plea', 1, 'invented first text'),
      draft('d1', 'Invented licence plea', 2, 'invented second text'),
      draft('d1', 'Invented eviction plea', 3, 'invented third text'),
    ])

    expect((error as { titles?: string[] }).titles).toEqual(['Invented eviction plea', 'Invented licence plea'])
  })

  it('names nothing when a file holds one draft under each id, or the same draft twice', async () => {
    const one = draft('d1', 'Invented eviction plea', 1, 'invented text')
    // The same draft listed twice, and a second draft of its own: neither is damage.
    expect(duplicateDraftTitles([one, one, draft('d2', 'Invented licence plea', 1, 'invented other text')]))
      .toBeNull()
    const { read, error } = await open([one, one])
    expect(error).toBeNull()
    expect(read?.drafts).toHaveLength(2)
  })

  it('says in plain words what happened and names the drafts, in English and in Hindi', () => {
    const en = backupWords['backup.error_duplicate_drafts']?.en ?? ''
    const hi = backupWords['backup.error_duplicate_drafts']?.hi ?? ''
    // The marks of the damage, the names of the drafts it is about, and a next step.
    expect(en).toMatch(/two different drafts/)
    expect(en).toMatch(/\{titles\}/)
    expect(en).toMatch(/Nothing on this device was changed/)
    expect(en).toMatch(/another backup file/)
    expect(en).not.toContain(', and')
    expect(hi).toMatch(/\{titles\}/)
    expect(hi).toMatch(/[\u0900-\u097F]/)
    expect(hi).not.toMatch(/[-\u2010\u2011\u2012\u2013\u2014]/)
    // And the words for a draft the advocate never named.
    expect(backupWords['backup.draft_without_title']?.en ?? '').not.toBe('')
    expect(backupWords['backup.draft_without_title']?.hi ?? '').not.toBe('')
  })
})
