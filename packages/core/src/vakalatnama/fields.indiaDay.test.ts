// An age is counted on the day in India: a machine kept on another clock must not treat a party who turned eighteen
// today as a minor and print "through a guardian".
import { afterAll, describe, expect, it, vi } from 'vitest'
import { isAgeUnknown, isMinor } from './fields'
import type { Party } from '../matter'

const born = (age: string): Party => ({ age }) as Party
const before = process.env['TZ']
afterAll(() => {
  if (before === undefined) delete process.env['TZ']
  else process.env['TZ'] = before
})

describe('the day an age is counted on', () => {
  it.each(['UTC', 'America/New_York', 'Asia/Kolkata', 'Pacific/Kiritimati'])('is the day in India, on a %s clock', (zone) => {
    process.env['TZ'] = zone
    // 00:30 on 25 December 2026 in India.
    const now = '2026-12-24T19:00:00.000Z'
    expect(isMinor(born('25.12.2008'), now)).toBe(false)
    expect(isMinor(born('26.12.2008'), now)).toBe(true)
    expect(isAgeUnknown(born('25.12.2026'), now)).toBe(false)
    // With no day handed over, as the screen calls it.
    vi.useFakeTimers({ now: new Date(now) })
    expect(isMinor(born('25.12.2008'))).toBe(false)
    vi.useRealTimers()
  })
})
