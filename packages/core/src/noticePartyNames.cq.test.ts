import { describe, expect, it } from 'vitest'
import { nameIsMissingFrom } from './noticePartyNames'

describe('a c or q in a name sounds as k, as before the single reading', () => {
  it.each([
    [['Qadir Qamer'], 'This notice is served on Kadir Kamer at the address below.', false],
    [['Chander Qureshi'], 'This notice is served on Kander Kuraishi at the address below.', false],
    [['Yauph Checq Daar', 'Y. C. D.'], 'Kab Chick Waab and again Kab Chick Waab are named twice. Notice to L.\nreply within fifteen days. Laur and again Laur are named twice.', true],
  ])('%j against the text %j: missing %s', (names, text, missing) => {
    expect(nameIsMissingFrom(names, text)).toBe(missing)
  })
})
