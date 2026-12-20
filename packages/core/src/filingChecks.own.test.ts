// Own defect checks in a matter's filing ticks: the tick survives parsing and never reaches a model or a printed file.
import { describe, expect, it } from 'vitest'
import { emptyMatter, parseMatterBody } from './matterOps'
import { ownDefectTickId } from './defectSettings'

const read = (body: Record<string, unknown>) =>
  parseMatterBody({ ...emptyMatter(), ...body } as Record<string, unknown>)

describe('own defect ticks in a matter', () => {
  it('keeps an own defect tick beside the built-in ticks', () => {
    const tick = ownDefectTickId('own-1')
    const r = read({ filingChecks: ['signed_by_advocate', tick] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.filingChecks).toEqual(['signed_by_advocate', tick])
  })

  it('still drops a plain unknown id and a malformed own tick', () => {
    const r = read({ filingChecks: ['not_a_point', 'own_defect:', 'own_defect:bad id'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.filingChecks).toEqual([])
  })
})
