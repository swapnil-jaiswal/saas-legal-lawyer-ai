// A damaged document is refused with the same code the scanner refusal uses, never with an English sentence as code.
// Invented names and data only.
import { describe, expect, it, vi } from 'vitest'
import type { ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const transport: ReadingTransport = { post: vi.fn(async () => ({ ok: false as const, status: 500, code: 'internal', message: '' })) }
const base = { docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', map: { entries: [] }, docHidden: [],
  newRequestId: () => 'r1' }

describe('runReading: a damaged document', () => {
  it('is refused with code nothing_readable, not a sentence', async () => {
    const damaged = { name: 'reply.pdf', source: 'pdf', pages: null } as unknown as ReadDocument
    const out = await runReading({ ...base, task: 'summary', doc: damaged }, { transport, approve: async () => true })
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'nothing_readable' })
    expect(transport.post).not.toHaveBeenCalled()
  })
})
