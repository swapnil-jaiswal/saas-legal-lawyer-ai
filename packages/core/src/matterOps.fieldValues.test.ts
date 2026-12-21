// One malformed entry in fieldValues is skipped on its own: the valid appeal particulars around it are kept.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1 } from './matter'
import { emptyMatter, parseMatterBody } from './matterOps'

describe('fieldValues are read entry by entry', () => {
  it('keeps the good particulars when one entry is malformed, skipping only the bad one', () => {
    const body = {
      ...emptyMatter(), docTypeId: 'first_appeal',
      fieldValues: { court_fee: 'Rs 5,000', valuation: 42, maintainability: 'Stated in the memo', other_proceedings: null },
    } as unknown as MatterBodyV1
    const read = parseMatterBody(body)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.fieldValues).toEqual({ court_fee: 'Rs 5,000', maintainability: 'Stated in the memo' })
  })

  it('skips a guarded key and keeps the rest', () => {
    const body = JSON.parse(
      '{"docTypeId":"first_appeal","fieldValues":{"__proto__":{"x":1},"court_fee":"Rs 5,000"}}',
    ) as MatterBodyV1
    const read = parseMatterBody({ ...emptyMatter(), ...body })
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.fieldValues).toEqual({ court_fee: 'Rs 5,000' })
  })
})
