// P1-3 SWITCH. Only the exact value on turns the feature on.
import { describe, expect, it } from 'vitest'
import { readReferencePapersSetting } from './referencePapersSetting'

describe('the switch', () => {
  it('is off unless it says on', () => {
    for (const value of [undefined, '', 'off', 'true', '1', 'yes', 'only']) {
      expect(readReferencePapersSetting({ VITE_REFERENCE_PAPERS: value })).toEqual({ enabled: false })
    }
    expect(readReferencePapersSetting({})).toEqual({ enabled: false })
    expect(readReferencePapersSetting({ VITE_REFERENCE_PAPERS: ' ON ' })).toEqual({ enabled: true })
  })
})
