// Q4 "One PDF per application": an annexure's application survives reading a stored matter back, so the PDF panel
// can file that paper with its application instead of the petition.
import { describe, expect, it } from 'vitest'
import { emptyMatter, parseMatterBody } from './matterOps'

const bodyWith = (application: unknown) => ({
  ...emptyMatter(),
  annexures: [
    { id: 'a1', label: 'Annexure A-1', description: 'Invented notice', date: null, attached: true, scanned: false,
      ...(application === undefined ? {} : { application }) },
  ],
})

describe('parseMatterBody annexure application', () => {
  it('keeps the application an annexure names and leaves it out when absent or blank', () => {
    const kept = parseMatterBody(bodyWith('stay'))
    expect(kept.ok).toBe(true)
    if (kept.ok) expect(kept.matter.annexures[0]?.application).toBe('stay')
    const absent = parseMatterBody(bodyWith(undefined))
    expect(absent.ok).toBe(true)
    if (absent.ok) expect(absent.matter.annexures[0]?.application).toBeUndefined()
    const blank = parseMatterBody(bodyWith('   '))
    expect(blank.ok).toBe(true)
    if (blank.ok) expect(blank.matter.annexures[0]?.application).toBeUndefined()
  })

  it('survives a save and load round trip through stored JSON', () => {
    const first = parseMatterBody(bodyWith('stay'))
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const stored = JSON.parse(JSON.stringify(first.matter)) as Record<string, unknown>
    const loaded = parseMatterBody(stored)
    expect(loaded.ok).toBe(true)
    if (loaded.ok) expect(loaded.matter.annexures[0]?.application).toBe('stay')
    const savedAgain = JSON.parse(JSON.stringify(loaded.ok ? loaded.matter : {})) as Record<string, unknown>
    const annexure = (savedAgain.annexures as Record<string, unknown>[])[0]
    expect(annexure?.application).toBe('stay')
  })
})
