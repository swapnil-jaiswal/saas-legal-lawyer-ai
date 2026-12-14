// A passage the app can no longer find, or one that has changed, is still a stop for the "I checked this citation
// myself" path.
//
// The rule the module itself states (decision 5, and the comment above ikSideOf): a definite problem stays a stop
// for a self-check, and "a confirmed passage that can no longer be found or has changed" is listed among them.
// The check row the app builds while the passage register no longer holds a passage (useAuthorities.ts, the row
// with `passageStatus: gone ? 'not_found' : …`) carries identity 'not_checked' and passageStatus 'not_found' or
// 'changed'. If ikSideOf reads that row as 'none' because identity is 'not_checked', the problem is thrown away
// and a current self-check opens the download.
import { describe, expect, it } from 'vitest'
import type { CitationCheck, DownloadGate } from './citations'
import { citationOutcome, gateWithSelfChecks, ikSideOf } from './selfCheck'

const OCCURRENCE = 'g1:plain:0'

// A row exactly as the app leaves it when the passage a citation was confirmed against is no longer in the
// register: nothing has been checked this session, and the read says the passage is gone.
const rowFor = (passageStatus: CitationCheck['passageStatus']): CitationCheck => ({
  occurrence: { key: OCCURRENCE, paragraphId: 'g1', authorityId: '', passageId: '', start: 12, end: 39 },
  proposition: 'The rule in the decision applies here.',
  identity: 'not_checked',
  quotation: 'not_checked',
  support: 'not_checked',
  laterTreatment: 'not_checked',
  differingFields: [],
  firstDifferenceAt: null,
  supportReason: null,
  supportOutcome: 'not_run',
  passageStatus,
})

const base: DownloadGate = {
  allowed: false,
  blocking: [{ key: OCCURRENCE, reason: 'not_found' }],
  unlisted: 1,
}

describe('a passage the app can no longer find is still a stop for a self-check', () => {
  it('input: a row whose confirmed passage is gone (identity not_checked, passageStatus not_found)', () => {
    // What Indian Kanoon's side of this occurrence really is: the confirmed passage can no longer be found.
    // The rule table puts passage_not_found in the problem row, for every self-check state, and may not record.
    expect(ikSideOf(rowFor('not_found'), 'missing')).toBe('passage_not_found')
    // Result without the passage test coming first: 'none', so a current self-check is allowed to open it.
    expect(citationOutcome(ikSideOf(rowFor('not_found'), 'missing'), 'current', true).mayRecord).toBe(false)
  })

  it('input: one plain citation, a current self-check, and a passage the app read as gone', () => {
    // A download that must be stopped. Expected: still blocked, reason not_found. Result without the fix: allowed.
    const gate = gateWithSelfChecks({
      base,
      sides: new Map([[OCCURRENCE, ikSideOf(rowFor('not_found'), 'missing')]]),
      plain: [{ key: OCCURRENCE, paragraphId: 'g1', text: 'Varnal v. Karnal', start: 12, end: 29 }],
      selfStates: new Map([[OCCURRENCE, 'current']]),
      enabled: true,
    })
    expect(gate.allowed).toBe(false)
    expect(gate.blocking).toEqual([{ key: OCCURRENCE, reason: 'not_found' }])
  })

  it('input: a row whose confirmed passage has changed (identity not_checked, passageStatus changed)', () => {
    // A changed passage lapses the confirmation: problem, blocking, may not be recorded.
    expect(ikSideOf(rowFor('changed'), 'lapsed')).toBe('passage_changed')
    const gate = gateWithSelfChecks({
      base: { allowed: false, blocking: [{ key: OCCURRENCE, reason: 'lapsed' }], unlisted: 1 },
      sides: new Map([[OCCURRENCE, ikSideOf(rowFor('changed'), 'lapsed')]]),
      plain: [{ key: OCCURRENCE, paragraphId: 'g1', text: 'Varnal v. Karnal', start: 12, end: 29 }],
      selfStates: new Map([[OCCURRENCE, 'current']]),
      enabled: true,
    })
    expect(gate.allowed).toBe(false)
  })
})
