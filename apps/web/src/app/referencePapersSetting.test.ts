// P1-3 SWITCH. Every case is it.fails until the piece is built; the piece takes each `.fails` away (docs/REFERENCE_PAPERS.md).
import { describe, expect, it } from 'vitest'
import { readReferencePapersSetting } from './referencePapersSetting'

describe('the switch', () => {
  it.fails('is off unless it says on', () => {
    for (const value of [undefined, '', 'off', 'true', '1', 'yes', 'only']) {
      expect(readReferencePapersSetting({ VITE_REFERENCE_PAPERS: value })).toEqual({ enabled: false })
    }
    expect(readReferencePapersSetting({})).toEqual({ enabled: false })
    expect(readReferencePapersSetting({ VITE_REFERENCE_PAPERS: ' ON ' })).toEqual({ enabled: true })
  })
})
