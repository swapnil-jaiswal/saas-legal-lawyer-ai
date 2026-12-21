// A review stopped by a limit: headings of the parts never read are "not assessed", never "nothing found".
import { describe, expect, it } from 'vitest'
import { notAssessedHeadings } from './readingResult'
import type { ReadingResult } from './contract'

describe('a stopped review', () => {
  const base = { task: 'review', points: [] } as unknown as ReadingResult
  it('names the headings without a point as not assessed', () => {
    const stopped = { ...base, incomplete: true,
      stopped: { limit: 'hour_dollars', untilMs: 1, partsDone: 1, of: 4 } } as unknown as ReadingResult
    expect(notAssessedHeadings(stopped).length).toBeGreaterThan(0)
  })
  it('a complete review names none', () => {
    expect(notAssessedHeadings(base)).toEqual([])
  })
})
