// FX5: the pure checks behind the panel. Finished files are measured by their real bytes before any save, and the
// device memory sum is measured from File sizes before a byte is read. Made-up numbers only.
import { describe, expect, it } from 'vitest'
import { finishedOverLimit, overDeviceMemory } from '@arzi/core/pdfJoinChecks'

describe('finishedOverLimit', () => {
  it('names every finished file over a decimal MB limit with its overrun in bytes', () => {
    const outputs = [
      { fileName: 'first.pdf', bytes: new Uint8Array(999_999) },
      { fileName: 'second.pdf', bytes: new Uint8Array(1_000_832) },
      { fileName: 'third.pdf', bytes: new Uint8Array(1_750_000) },
    ]
    expect(finishedOverLimit(outputs, 1)).toEqual([
      { index: 1, bytes: 1_000_832, overBytes: 832 },
      { index: 2, bytes: 1_750_000, overBytes: 750_000 },
    ])
  })

  it('answers nothing with no limit, a limit exactly on, and a broken limit', () => {
    const outputs = [{ fileName: 'on.pdf', bytes: new Uint8Array(1_000_000) }]
    expect(finishedOverLimit(outputs, null)).toEqual([])
    expect(finishedOverLimit(outputs, 0)).toEqual([])
    expect(finishedOverLimit(outputs, Number.NaN)).toEqual([])
    expect(finishedOverLimit(outputs, 1)).toEqual([])
  })
})

describe('overDeviceMemory', () => {
  it('sums the sizes and refuses one byte over the phone and laptop limits', () => {
    expect(overDeviceMemory([20_000_000, 10_000_000], 'phone')).toBe(false)
    expect(overDeviceMemory([20_000_000, 10_000_001], 'phone')).toBe(true)
    expect(overDeviceMemory([200_000_000], 'laptop')).toBe(false)
    expect(overDeviceMemory([200_000_001], 'laptop')).toBe(true)
  })

  it('reads a broken size as nothing and treats an unknown device as the phone', () => {
    expect(overDeviceMemory([Number.NaN, -5, 10], 'phone')).toBe(false)
    expect(overDeviceMemory([30_000_001], 'tablet' as never)).toBe(true)
  })
})
