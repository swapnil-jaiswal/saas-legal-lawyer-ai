// A follow-up on a long Word file looks at many hundreds of paragraphs: every one of them is named. Invented text only.
import { describe, expect, it } from 'vitest'
import { buildMaskMap } from '../masking'
import { documentFromParagraphs } from './pageText'
import { checkPoints, readingNoteText, sanitizeReadings } from './readingResult'

const paragraphs = Array.from({ length: 450 }, (_, i) => `The tenant paid the rent for the month numbered ${i + 1}.`)
const doc = documentFromParagraphs('long.docx', 'docx', paragraphs)

describe('the places a long document was looked at', () => {
  it('keeps every paragraph, live, in the note and after the draft is opened again', () => {
    const lookedAt = doc.pages.map((page) => page.ref)
    const result = checkPoints({ task: 'followup', question: 'Was rent paid?', points: [], doc,
      map: buildMaskMap([]), lookedAt })
    expect(result.lookedAt).toHaveLength(450)
    expect(readingNoteText('long.docx', result)).toMatch(/Looked at: .*\b450\b/)
    const [record] = sanitizeReadings([{ id: '0b6f8c2e-5d1a-4c3b-9e7f-1a2b3c4d5e61', name: 'long.docx',
      createdAt: '2031-01-01T00:00:00.000Z', docHidden: [], results: [result], followUps: { used: 1, limit: 15 } }])
    expect(record?.results[0]?.lookedAt).toHaveLength(450)
  })
})
