// S-7 THE ADVOCATE'S SWITCH. Every it.fails case waits for its piece, which takes each `.fails` away
// (docs/REFERENCE_PAPERS.md, part S).
import { describe, expect, it } from 'vitest'
import type { MeResponse } from '@arzi/core/api'
import { meOk } from './appFakes'
import { papersSwitchFromMe, papersSwitchOn } from './papersSwitch'

const read = (referencePapers?: unknown) =>
  papersSwitchFromMe('sub-1', { ok: true, data: { ...meOk, ...(referencePapers === undefined ? {} : { referencePapers }) } as MeResponse })

describe('the switch as the page knows it', () => {
  it.fails('is on only for exactly true', () => {
    expect(read(true)).toEqual({ sub: 'sub-1', on: true })
    for (const other of [undefined, null, false, 'true', 1, {}]) expect(read(other)).toEqual({ sub: 'sub-1', on: false })
  })

  it.fails('a failed read is off', () => {
    for (const status of [0, 401, 403, 500, 503]) {
      expect(papersSwitchFromMe('sub-1', { ok: false, status, code: 'internal', message: '' })).toEqual({ sub: 'sub-1', on: false })
    }
  })

  it.fails('counts only for the account it was read for', () => {
    const known = { sub: 'sub-1', on: true }
    expect(papersSwitchOn(known, 'sub-1')).toBe(true)
    expect(papersSwitchOn(known, 'sub-2')).toBe(false)
    expect(papersSwitchOn(known, null)).toBe(false)
    expect(papersSwitchOn(null, 'sub-1')).toBe(false)
    expect(papersSwitchOn({ sub: 'sub-1', on: false }, 'sub-1')).toBe(false)
  })
})
