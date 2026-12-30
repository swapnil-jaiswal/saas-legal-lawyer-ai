import { describe, expect, it } from 'vitest'
import { markedFigures } from './noticeDemand'

describe('markedFigures', () => {
  it('reads a pasted numeric schedule in under 50 ms', () => {
    const text = `Schedule of meter readings: ${'1 '.repeat(40000)}End.`
    const started = Date.now()
    expect(markedFigures([text])).toEqual([])
    expect(Date.now() - started).toBeLessThan(50)
  })
})
