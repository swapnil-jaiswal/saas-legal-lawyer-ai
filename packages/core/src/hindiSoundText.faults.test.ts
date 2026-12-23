// A sentence ending on an email address and text that stood in the field before a typing step.
import { describe, expect, it } from 'vitest'
import { convertHindiSound, hindiSoundCommit } from './hindiSoundText'

describe('an email address before a full stop', () => {
  it('keeps the address whole and leaves the stop outside it', () => {
    expect(convertHindiSound('advocate@example.com.')).toBe('advocate@example.com.')
    expect(convertHindiSound('mail advocate@example.com. kal')).toBe(
      `${convertHindiSound('mail')} advocate@example.com. ${convertHindiSound('kal')}`,
    )
  })
})

describe('a typing step beside text that stood in the field before', () => {
  it('leaves the digits and the bar of the base as they were', () => {
    const step = hindiSoundCommit('2026 | kal ', '2026 | ', 11, { digits: 'devanagari' })
    expect(step.text).toBe('2026 | कल ')
  })
})
