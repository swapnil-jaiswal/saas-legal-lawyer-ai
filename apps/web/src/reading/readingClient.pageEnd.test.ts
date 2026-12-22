// Break-the-code pass on S1-8 CLIENT: can any name of the register leave the browser in a request body?
// The real masker (maskDocument -> mask + findUnmasked) and a fake transport that records every body. Invented names
// only. Each attack is a thing a court paper really does: a name over a line end, over a page end, in capitals, with
// initials, in Devanagari, and in the header of every page.
import { describe, expect, it, vi } from 'vitest'
import { buildMaskMap } from '@arzi/core/masking'
import type { ReadingRequest, ReadingResponse } from '@arzi/core/apiReading'
import type { ReadDocument, ReadPage } from '@arzi/core/reading/contract'
import type { ReadingTransport } from '../contractReading'
import { runReading } from './readingClient'

const NAME = 'Harbans Tolwalkar'
const SURNAME = 'Tolwalkar'
const GIVEN = 'Harbans'
const DOC_ID = '6c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f'
const map = buildMaskMap([NAME])

const page = (n: number, text: string): ReadPage => ({ ref: { kind: 'page', n }, status: 'read', text })
const docOf = (...pages: ReadPage[]): ReadDocument => ({ name: 'judgment.pdf', source: 'pdf', pages })

const reply = (b: ReadingRequest): ReadingResponse => ({
  task: b.task, requestId: b.requestId, output: { points: [] }, truncated: false,
  summaryReview: { used: 1, limit: 15, remaining: 14 },
  followUps: { used: 0, limit: 15, remaining: 15 },
})

// A transport that answers every call with an empty result and keeps every body it was handed.
function recorder() {
  const sent: ReadingRequest[] = []
  const t: ReadingTransport = {
    post: vi.fn(async (b: ReadingRequest) => {
      sent.push(b)
      return { ok: true as const, body: reply(b) }
    }),
  }
  return { t, sent }
}

const bodies = (sent: readonly ReadingRequest[]): string => JSON.stringify(sent)
const base = { docId: DOC_ID, map, docHidden: [], newRequestId: () => `r-${Math.random()}` }

describe('runReading, can a name reach the request body', () => {
  it('a name split over a page end: both halves are hidden with the party token, and the run goes on', async () => {
    // Input: page 1 ends with the given name, page 2 begins with the surname, as a PDF page break inside a name does.
    // Expected: BOTH halves are hidden with the party's own token (the brief of S1-FIX: hide both halves and keep
    // going), so one body goes out and no part of the name is in it. The test the break pass left here expected a
    // refusal with no request at all; the owner chose hiding over refusing, and the body search below is the same.
    const doc = docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, 'Tolwalkar of Chandpur, who filed the written statement in the suit for rent.'),
    )
    const { t, sent } = recorder()
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    // The proof that no half of the name left in any body:
    expect(bodies(sent)).not.toContain(GIVEN)
    expect(bodies(sent)).not.toContain(SURNAME)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.pages[0]?.text).toContain('[[PARTY_1]]')
    expect(sent[0]?.pages[1]?.text).toContain('[[PARTY_1]]')
    expect(out).toMatchObject({ ok: true })
  })

  it('a name split over a page end is refused when the two halves cannot be hidden', async () => {
    // A line of print with words in it stands between the halves: the masker cannot reach either half, so nothing may
    // be sent. This is the "refuse only when hiding is not possible" path of the same rule.
    const doc = docOf(
      page(1, 'Notice was issued to Harbans'),
      page(2, 'Printed at the Government Press, Allahabad\nTolwalkar of Chandpur in the year 2018.'),
    )
    const { t, sent } = recorder()
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(bodies(sent)).not.toContain(GIVEN)
    expect(bodies(sent)).not.toContain(SURNAME)
    expect(sent).toHaveLength(0)
    expect(out).toMatchObject({ ok: false, stage: 'refused', code: 'unmasked' })
  })

  it('the same split in a follow-up question and in a pasted text file leaves no half', async () => {
    // A Word or text file has paragraphs instead of pages: the same cut is between two of them, and a follow-up sends
    // the same masked paragraphs, so the seam is hidden there too.
    const doc: ReadDocument = {
      name: 'reply.txt', source: 'text',
      pages: [
        { ref: { kind: 'para', n: 1 }, status: 'read', text: 'The notice was served on Harbans' },
        { ref: { kind: 'para', n: 2 }, status: 'read', text: 'Tolwalkar at his house in Chandpur.' },
      ],
    }
    const { t, sent } = recorder()
    const out = await runReading({ ...base, task: 'followup', doc, question: 'Was it served?' },
      { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true })
    expect(bodies(sent)).not.toContain(GIVEN)
    expect(bodies(sent)).not.toContain(SURNAME)
    expect(sent[0]?.pages).toHaveLength(2)
  })

  it('a name split over a line end inside one page is masked whole, in one token', async () => {
    const doc = docOf(page(1, 'Notice was issued to Harbans\nTolwalkar of Chandpur in the year 2018.'))
    const { t, sent } = recorder()
    const out = await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(out).toMatchObject({ ok: true })
    expect(bodies(sent)).not.toContain(GIVEN)
    expect(bodies(sent)).not.toContain(SURNAME)
    expect(sent[0]?.pages[0]?.text).toContain('[[PARTY_1]]')
  })

  it('a name cut by a hyphen at a line end is masked, and no half of it is sent', async () => {
    const doc = docOf(page(1, 'Notice was issued to Harbans-\nTolwalkar of Chandpur in the year 2018.'))
    const { t, sent } = recorder()
    await runReading({ ...base, task: 'summary', doc }, { transport: t, approve: async () => true })
    expect(bodies(sent)).not.toContain(GIVEN)
    expect(bodies(sent)).not.toContain(SURNAME)
  })

  it('a name in capitals, a name spelled with initials in the register, and a name in Devanagari are each masked', async () => {
    const cases: { name: string; text: string }[] = [
      { name: NAME, text: 'NOTICE WAS ISSUED TO HARBANS TOLWALKAR OF CHANDPUR IN THE YEAR 2018.' },
      { name: 'H. Tolwalkar', text: 'Notice was issued to H. TOLWALKAR of Chandpur in the year 2018.' },
      { name: 'हरबंस टोलवालकर', text: 'सूचना हरबंस टोलवालकर को जारी की गई थी और उन्होंने लिखित कथन दिया।' },
    ]
    for (const one of cases) {
      const { t, sent } = recorder()
      const doc = docOf(page(1, one.text))
      const out = await runReading({
        ...base, map: buildMaskMap([one.name]), task: 'summary', doc,
      }, { transport: t, approve: async () => true })
      for (const word of one.name.split(' ')) expect(bodies(sent)).not.toContain(word)
      expect(out).toMatchObject({ ok: true })
    }
  })

  it('a name in the header of every page leaves no page unmasked', async () => {
    const header = 'IN THE HIGH COURT AT LUCKNOW\nHarbans Tolwalkar ... Petitioner\n'
    const doc = docOf(
      page(1, `${header}The tenant stopped paying rent from January 2018.`),
      page(2, `${header}The landlord sent a notice on 4 March 2018.`),
      page(3, `${header}The written statement denies the tenancy.`),
    )
    const { t, sent } = recorder()
    await runReading({ ...base, task: 'review', doc }, { transport: t, approve: async () => true })
    expect(sent).toHaveLength(1)
    expect(bodies(sent)).not.toContain(GIVEN)
    expect(bodies(sent)).not.toContain(SURNAME)
    // Three pages, three headers, and none of them readable.
    for (const sentPage of sent[0]?.pages ?? []) expect(sentPage.text).toContain('[[PARTY_1]]')
  })
})
