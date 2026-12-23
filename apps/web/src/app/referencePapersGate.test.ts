// P2-5 GATE. Built; every case runs (docs/REFERENCE_PAPERS.md).
import { describe, expect, it } from 'vitest'
import { paper } from '@arzi/core/referencePapers/testPapers'
import { papersGate } from './referencePapersGate'

const NONE: ReadonlySet<string> = new Set()

describe('the gate', () => {
  it('with the switch off never looks at the stored papers', () => {
    const trap = new Proxy([], { get: () => { throw new Error('looked at') } })
    expect(papersGate({ enabled: false, stored: trap, loaded: NONE, reading: 1 })).toEqual([])
  })

  it('a case without papers drafts as today', () => {
    for (const stored of [undefined, null, []]) expect(papersGate({ enabled: true, stored, loaded: NONE, reading: 0 })).toEqual([])
  })

  it('waits for a page that was not read and for a file still being read', () => {
    const one = paper()
    expect(papersGate({ enabled: true, stored: [one], loaded: new Set([one.id]), reading: 0 }))
      .toEqual([{ kind: 'not_read', key: one.id, name: one.name, unitKind: 'page', units: [12, 13, 88] }])
    expect(papersGate({ enabled: true, stored: undefined, loaded: NONE, reading: 1 })).toEqual([{ kind: 'still_reading' }])
  })

  it('a damaged entry blocks drafting and nothing else', () => {
    expect(papersGate({ enabled: true, stored: ['broken'], loaded: NONE, reading: 0 }))
      .toEqual([{ kind: 'held', key: 'held-0', name: null, reason: 'damaged' }])
  })

  it('a damaged stored value never throws, and waits', () => {
    const broken = new Proxy([], { get: () => { throw new Error('broken') } })
    expect(() => papersGate({ enabled: true, stored: broken, loaded: NONE, reading: 0 })).not.toThrow()
    expect(papersGate({ enabled: true, stored: broken, loaded: NONE, reading: 0 }))
      .toEqual([{ kind: 'held', key: 'held-0', name: null, reason: 'damaged' }])
    expect(papersGate({ enabled: true, stored: 42, loaded: NONE, reading: 0 }))
      .toEqual([{ kind: 'held', key: 'held-0', name: null, reason: 'damaged' }])
  })
})
