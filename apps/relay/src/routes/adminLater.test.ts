// Admin page LATER items, piece AL-4: the bodies of the four new admin paths. Contract tests (AL-0), red until AL-4
// builds routes/adminLater.ts (the announce check also needs AL-2's packages/core/src/announcement.ts).
import { describe, expect, it } from 'vitest'
import { adminOperation } from './admin'
import { parseLaterBody } from './adminLater'

const EMAIL = 'advocate@example.com'
const ID = '0f0e0d0c-0b0a-4908-8706-050403020100'

describe('the four new paths', () => {
  it('adminOperation recognises them and nothing near them', () => {
    expect(adminOperation('/v1/admin/refusals')).toBe('refusals')
    expect(adminOperation('/v1/admin/errors')).toBe('errors')
    expect(adminOperation('/v1/admin/set-override')).toBe('set-override')
    expect(adminOperation('/v1/admin/announce')).toBe('announce')
    expect(adminOperation('/v1/admin/announce/')).toBeNull()
    expect(adminOperation('/v1/admin/announcement')).toBeNull()
  })
})

describe('parseLaterBody', () => {
  it('refusals: exactly {email}, lowercased', () => {
    expect(parseLaterBody('refusals', { email: 'Advocate@Example.com' })).toEqual({ path: 'refusals', email: EMAIL })
    expect(parseLaterBody('refusals', { email: 'not an email' })).toBeNull()
    expect(parseLaterBody('refusals', { email: EMAIL, extra: 1 })).toBeNull()
    expect(parseLaterBody('refusals', [])).toBeNull()
  })

  it('errors: exactly {}', () => {
    expect(parseLaterBody('errors', {})).toEqual({ path: 'errors' })
    expect(parseLaterBody('errors', { day: '2030-01-15' })).toBeNull()
  })

  it('set-override: known fields, non-negative safe integers, a UUID', () => {
    expect(parseLaterBody('set-override', { email: EMAIL, override: { draftsPerMonth: 12 }, idempotencyId: ID }))
      .toEqual({ path: 'set-override', email: EMAIL, override: { draftsPerMonth: 12 }, idempotencyId: ID })
    expect(parseLaterBody('set-override', { email: EMAIL, override: {}, idempotencyId: ID }))
      .toEqual({ path: 'set-override', email: EMAIL, override: {}, idempotencyId: ID })
    for (const override of [{ draftsPerMonth: -1 }, { draftsPerMonth: 1.5 }, { draftsPerMonth: '3' },
      { modelSpendCeilingMicroUsd: 5 }, null, []]) {
      expect(parseLaterBody('set-override', { email: EMAIL, override, idempotencyId: ID }), JSON.stringify(override)).toBeNull()
    }
    expect(parseLaterBody('set-override', { email: EMAIL, override: {}, idempotencyId: 'nope' })).toBeNull()
  })

  it('announce: plain text on one line, trimmed; links, markup and line breaks refused', () => {
    expect(parseLaterBody('announce', { text: '  Office closed on Monday.  ', idempotencyId: ID }))
      .toEqual({ path: 'announce', text: 'Office closed on Monday.', idempotencyId: ID })
    expect(parseLaterBody('announce', { text: '', idempotencyId: ID })).toEqual({ path: 'announce', text: '', idempotencyId: ID })
    for (const text of ['See https://example.com', 'Go to www.example.com', '<b>bold</b>', 'two\nlines',
      'javascript:alert(1)', 'x'.repeat(201), 42]) {
      expect(parseLaterBody('announce', { text, idempotencyId: ID }), String(text)).toBeNull()
    }
  })
})
