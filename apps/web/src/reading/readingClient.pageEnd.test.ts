// Reading a paper whose party name is split at a page end: the pages are refused or the name is hidden whole, never
// sent with a half in clear. Invented names and text only; the transport is faked.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const reply = (b: ReadingRequest): ReadingResponse => ({ task: b.task, requestId: b.requestId, output: { points: [] },
  truncated: false, summaryReview: { used: 1, limit: 15, remaining: 14 }, followUps: { used: 0, limit: 15, remaining: 15 } })
const transport = () => {
  const sent: ReadingRequest[] = []
  const t: ReadingTransport = { post: vi.fn(async (b: ReadingRequest) => { sent.push(b); return { ok: true as const, body: reply(b) } }) }
  return { t, sent }
}
const docOf = (...texts: string[]): ReadDocument => ({ name: 'paper.pdf', source: 'pdf',
  pages: texts.map((text, index) => ({ ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const, text })) })
let n = 0
const newRequestId = (): string => `p${String(++n)}`
const yes = async (): Promise<boolean> => true

const CASES: { name: string; parties: string[]; pages: string[]; halves: RegExp[] }[] = [
  { name: 'a capital half before a Hindi page line', parties: ['Mirel Tandakar'],
    pages: ['Notice was issued to\nMIREL\nपृष्ठ 12', 'TANDAKAR of Chandpur in 2018.'], halves: [/mirel/iu, /tandakar/iu] },
  { name: 'a continuation line at the top of the next page', parties: ['Mirel Tandakar'],
    pages: ['Notice was issued to Mirel', 'Contd... 2\nTANDAKAR\nof Chandpur in 2018.'], halves: [/mirel/iu, /tandakar/iu] },
]
// Known gap, as on main: the first half sits next to a registered party's token and is not read as part of a name.
const LATER = [
  { name: 'a Hindi name with a second registered party', parties: ['सोरविल कोशेल', 'मीरेल टंडाकर'],
    pages: ['नोटिस सोरविल कोशेल और मीरेल\nपृष्ठ १२', 'टंडाकर ने उत्तर दिया।'], halves: [/मीरेल/u, /टंडाकर/u] },
]

describe('runReading with a name split at a page end', () => {
  for (const one of [...CASES, ...LATER]) {
    const test = LATER.includes(one) ? it.fails : it
    test(`refuses or hides the whole name: ${one.name}`, async () => {
      const { t, sent } = transport()
      const out = await runReading({ docId: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e6f', task: 'summary', doc: docOf(...one.pages),
        map: buildMaskMap(one.parties), docHidden: [], newRequestId }, { transport: t, approve: yes })
      const wire = JSON.stringify(sent)
      if (sent.length === 0) {
        expect(out).toMatchObject({ ok: false })
      } else {
        for (const half of one.halves) expect(wire).not.toMatch(half)
      }
    })
  }
})
