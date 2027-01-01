// packages/core/src/noticeParties.ts is one of the files L1 holds for 1.59.0: a piece leaves it byte for byte as
// the base commit 36a673a4a has it and hands any print change to L1. Invented data only.
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const BASE_SHA256 = '218d4f091ba3c16d3709af94a009a5fae8da2b51bbcd3a13df33bdf63a1210c3'

describe('the files L1 holds for 1.59.0', () => {
  it('leaves the shared notice opener file byte for byte as the base commit has it', () => {
    const bytes = readFileSync(new URL('./noticeParties.ts', import.meta.url))
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(BASE_SHA256)
  })
})
