// Round 9 faults: a bare domain with closing punctuation or a path after it stays an address as typed.
import { describe, expect, it } from 'vitest'
import { hindiSoundCommit } from './hindiSoundText'

describe('a bare domain with closing punctuation or a path', () => {
  it('keeps example.com, example.com. and example.com/path whole', () => {
    expect(hindiSoundCommit('example.com, ', '', 13, { final: true }).text).toBe('example.com, ')
    expect(hindiSoundCommit('example.com. ', '', 13, { final: true }).text).toBe('example.com. ')
    expect(hindiSoundCommit('example.com/path ', '', 17, { final: true }).text).toBe('example.com/path ')
  })
})
