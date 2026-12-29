// The VITE_HINDI_LINES switch: only the exact value 'on' turns the proposed Hindi fixed lines on.
import { describe, expect, it } from 'vitest'
import { readHindiLinesSetting } from './hindiLinesSetting'

describe('readHindiLinesSetting', () => {
  it('is off for every value but the exact on', () => {
    for (const value of [undefined, '', 'off', 'ON', 'On', ' on ', 'true', '1']) {
      expect(readHindiLinesSetting({ VITE_HINDI_LINES: value }).enabled).toBe(false)
    }
    expect(readHindiLinesSetting({ VITE_HINDI_LINES: 'on' }).enabled).toBe(true)
  })
})
