// Row 12: a reading saved before Hide is shown after Hide with the saved text as it was, and a follow-up question
// asked after Hide sends the shared word hidden and gets it back as written. Invented names only.
import { describe, expect, it, vi } from 'vitest'
import type { Party } from '@arzi/core/matter'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import { buildMaskMapFromParties } from '@arzi/core/masking'
import { sharedWordKeepsOwnMark } from '@arzi/core/paperLayout'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const party = (id: string, role: Party['role'], order: number, name: string, aliases: string[] = []): Party =>
  ({ id, role, order, name, aliases, description: '' })
const doc: ReadDocument = { name: 'order.pdf', source: 'pdf', pages: [
  { ref: { kind: 'page', n: 1 }, status: 'read', text: 'Tandakar signed the notice in the year 2018.' }] }
const reply = (b: ReadingRequest, output: unknown): ReadingResponse => ({ task: b.task, requestId: b.requestId, output,
  truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } })
const run = async (map: ReturnType<typeof buildMaskMapFromParties>, hidden: string[], task: 'summary' | 'followup',
  question?: string) => {
  const sent: ReadingRequest[] = []
  const transport: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => {
    sent.push(b)
    const token = /\[\[PARTY_\d+\]\]/.exec(b.pages[0]?.text ?? '')?.[0] ?? 'Tandakar'
    const heading = task === 'summary' ? 'facts' : 'answer'
    const text = task === 'summary' ? `${token} signed the notice in the year 2018.` : `Yes, ${token} signed the notice.`
    return { ok: true as const, body: reply(b, { points: [{ heading, text, page: 1, quote: `${token} signed the notice` }] }) }
  }) }
  let n = 0
  const out = await runReading({ docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', doc, map, docHidden: hidden,
    task, ...(question === undefined ? {} : { question }), newRequestId: () => `r${++n}` },
    { transport, approve: async () => true })
  return { out, sent }
}

describe('Row 12: Hide pressed after a reading was saved', () => {
  it.each([['new', { paperLayout: 2 }], ['old', {}]])('%s draft: the saved text stays as it was; a follow-up after Hide sends the word hidden and gets it back written', async (_name, matter) => {
    const parties = [party('a', 'petitioner', 1, 'Zorvan Quillfeather', ['Tandakar']),
      party('b', 'respondent', 2, 'Mirel Tandakar')]
    const map = buildMaskMapFromParties(parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(matter) })
    const before = await run(map, [], 'summary')
    expect(before.out.ok).toBe(true)
    if (!before.out.ok || !('result' in before.out)) return
    const saved = before.out.result
    expect(saved.points[0]?.text).toBe('Tandakar signed the notice in the year 2018.')
    // Hide pressed: the word is kept for this document only.
    const hidden = ['Tandakar']
    expect(saved.points[0]?.text).toBe('Tandakar signed the notice in the year 2018.')
    const after = await run(map, hidden, 'followup', 'Did Tandakar sign the notice?')
    expect(after.out.ok).toBe(true)
    expect(after.sent[0]?.question).not.toContain('Tandakar')
    expect(after.sent[0]?.question).toContain('[[PARTY_3]]')
    if (!after.out.ok || !('result' in after.out)) return
    expect(after.out.result.points[0]?.text).toBe('Yes, Tandakar signed the notice.')
  })

  it('old draft: Hide on a surname in two names, kept by no one as an alias, works as before, and the saved text stays as it was', async () => {
    const matter = {}
    const parties = [party('a', 'petitioner', 1, 'Zorvan Tandakar'), party('b', 'respondent', 2, 'Mirel Tandakar')]
    const map = buildMaskMapFromParties(parties, { sharedWordOwnToken: sharedWordKeepsOwnMark(matter) })
    const before = await run(map, [], 'summary')
    expect(before.out.ok).toBe(true)
    if (!before.out.ok || !('result' in before.out)) return
    const saved = before.out.result
    expect(saved.points[0]?.text).toBe('Tandakar signed the notice in the year 2018.')
    const hidden = ['Tandakar']
    // The saved reading is shown as it was saved, never masked again.
    expect(saved.points[0]?.text).toBe('Tandakar signed the notice in the year 2018.')
    const after = await run(map, hidden, 'followup', 'Did Tandakar sign the notice?')
    expect(after.out.ok).toBe(true)
    expect(after.sent[0]?.question).not.toContain('Tandakar')
    if (!after.out.ok || !('result' in after.out)) return
    expect(after.out.result.points[0]?.text).toBe('Yes, Tandakar signed the notice.')
  })
})
