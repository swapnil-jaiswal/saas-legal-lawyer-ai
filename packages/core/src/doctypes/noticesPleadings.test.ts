// Piece N-4-doctype-notices-pleadings. Fails today: both lists are empty.
import { describe, expect, it } from 'vitest'
import type { DocTypeDefinition } from '../doctype'
import { NOTICE_DEFINITIONS } from './notices'
import { PLEADING_DEFINITIONS } from './pleadings'

const KEY = /^[a-z][a-z0-9_]{0,39}$/
// The structural rules every definition keeps, checked here without the registry so this file stands alone.
const assertWellFormed = (d: DocTypeDefinition): void => {
  expect(d.kind).toBe('arzi-doctype')
  expect(d.version).toBe(1)
  expect(d.id).toMatch(KEY)
  expect(d.confirmed).toBe(false)
  expect(d.parent).toBeNull()
  const keys = d.sections.map((s) => s.key)
  expect(new Set(keys).size).toBe(keys.length)
  for (const k of keys) expect(k).toMatch(KEY)
  for (const s of d.sections) for (const c of s.contextFrom) expect(keys).toContain(c)
  for (const slot of d.layout) {
    if (slot.kind === 'model') {
      expect(keys).toContain(slot.section)
      expect(d.sections.find((s) => s.key === slot.section)?.source).toBe('model')
    }
    if (slot.kind === 'part' && slot.sectionId !== null) expect(keys).toContain(slot.sectionId)
  }
  // Every model section is printed somewhere.
  for (const s of d.sections.filter((x) => x.source === 'model')) {
    expect(d.layout.some((slot) => (slot.kind === 'model' && slot.section === s.key)
      || (slot.kind === 'part' && slot.sectionId === s.key))).toBe(true)
  }
  const roles = d.parties.map((p) => p.role)
  expect(new Set(roles).size).toBe(roles.length)
  const dates = d.dateFields.map((f) => f.key)
  expect(new Set(dates).size).toBe(dates.length)
  for (const k of Object.keys(d.numbering)) expect(keys).toContain(k)
  // Neutral placeholders: no period, no section of a statute as a number of days, no citation, no address.
  const text = JSON.stringify(d)
  expect(text).not.toMatch(/\bdays?\b/i)
  expect(text).not.toMatch(/\b(months?|years?)\b/i)
  expect(text).not.toMatch(/@|\bv\.\s|\bvs\.?\s|\bAIR\b|\bSCC\b/)
}
const sworn = (d: DocTypeDefinition): string[] => d.sections.filter((s) => s.sworn).map((s) => s.key)
const parts = (d: DocTypeDefinition): string[] => d.layout.flatMap((s) => (s.kind === 'part' ? [s.part] : []))

const all = (): DocTypeDefinition[] => [...NOTICE_DEFINITIONS, ...PLEADING_DEFINITIONS]
const byId = (id: string): DocTypeDefinition => {
  const d = all().find((x) => x.id === id)
  if (!d) throw new Error(`no definition ${id}`)
  return d
}

describe('notices', () => {
  it('are the two notices, in this order', () => {
    expect(NOTICE_DEFINITIONS.map((d) => d.id)).toEqual(['notice_tpa_106', 'notice_ni_138'])
  })

  it('are well formed placeholders before no forum: no cause title, nothing sworn, no verification', () => {
    for (const d of NOTICE_DEFINITIONS) {
      assertWellFormed(d)
      expect([d.family, d.forum]).toEqual(['notice', 'no_forum'])
      expect(sworn(d)).toEqual([])
      expect(parts(d)).toEqual(['advocate_block'])
      expect(d.parties).toEqual([{ role: 'petitioner', label: 'Sender' }, { role: 'respondent', label: 'Addressee' }])
      expect(d.limitationCheck).toBe(true)
      expect(d.questions.every((q) => q.interviewKey === null)).toBe(true)
    }
  })

  it('ask for the dates the advocate checks, and compute none', () => {
    expect(byId('notice_tpa_106').dateFields.map((f) => [f.key, f.required])).toEqual([
      ['tenancy_start_date', false], ['notice_date', true]])
    expect(byId('notice_ni_138').dateFields.map((f) => [f.key, f.required])).toEqual([
      ['cheque_date', true], ['presentation_date', false], ['return_memo_date', true], ['notice_date', true]])
  })
})

describe('pleadings and the evidence affidavit', () => {
  it('are replication, rejoinder, counter affidavit and evidence affidavit, in this order', () => {
    expect(PLEADING_DEFINITIONS.map((d) => [d.id, d.family, d.forum])).toEqual([
      ['replication', 'pleading', 'district_court'],
      ['rejoinder', 'pleading', 'high_court'],
      ['counter_affidavit', 'affidavit', 'high_court'],
      ['evidence_affidavit', 'affidavit', 'district_court'],
    ])
  })

  it('are well formed placeholders that open with a cause title and close with the advocate block', () => {
    for (const d of PLEADING_DEFINITIONS) {
      assertWellFormed(d)
      expect(parts(d)[0]).toBe('cause_title')
      expect(parts(d)[parts(d).length - 1]).toBe('advocate_block')
      expect(d.limitationCheck).toBe(false)
      const withDate = d.id === 'replication' || d.id === 'rejoinder'
      expect(d.dateFields.map((f) => f.key)).toEqual(withDate ? ['reply_served_date'] : [])
    }
  })

  it('name the sides of the forum each one is filed in', () => {
    expect(byId('replication').parties).toEqual([{ role: 'petitioner', label: 'Plaintiff' }, { role: 'respondent', label: 'Defendant' }])
    expect(byId('rejoinder').parties).toEqual([{ role: 'petitioner', label: 'Petitioner' }, { role: 'respondent', label: 'Respondent' }])
    expect(byId('counter_affidavit').parties).toEqual([
      { role: 'petitioner', label: 'Petitioner' },
      { role: 'respondent', label: 'Respondent' },
      { role: 'deponent', label: 'Respondent or authorised officer' },
    ])
    expect(byId('evidence_affidavit').parties).toEqual([{ role: 'petitioner', label: 'Plaintiff' }, { role: 'respondent', label: 'Defendant' },
      { role: 'deponent', label: 'Witness' }])
  })

  it('swear what must be sworn: the verification of a pleading, every part of an evidence affidavit', () => {
    expect(sworn(byId('replication'))).toEqual(['verification'])
    expect(sworn(byId('rejoinder'))).toEqual(['rejoinder_affidavit'])
    expect(sworn(byId('counter_affidavit'))).toEqual(['verification'])
    const evidence = byId('evidence_affidavit')
    expect(sworn(evidence)).toEqual(evidence.sections.filter((s) => s.source === 'model').map((s) => s.key))
    expect(sworn(evidence).length).toBeGreaterThanOrEqual(1)
  })

  it('reply paragraph by paragraph: replication and rejoinder ask which reply they answer', () => {
    for (const id of ['replication', 'rejoinder']) {
      expect(byId(id).questions.map((q) => [q.key, q.interviewKey])).toEqual([['reply_being_answered', null]])
    }
  })

  it('drafts a counter affidavit in the High Court with preliminary submissions, a para-wise reply and a sworn verification', () => {
    const d = byId('counter_affidavit')
    expect(d.title).toBe('Counter affidavit')
    expect(d.confirmed).toBe(false)
    expect(d.parent).toBeNull()
    expect(d.sections.map((s) => [s.key, s.title, s.source, s.sworn, s.required])).toEqual([
      ['preliminary_submissions', 'Preliminary submissions', 'model', false, true],
      ['para_wise_reply', 'Para-wise reply to the writ petition', 'model', false, true],
      ['verification', 'Verification', 'model', true, true],
    ])
    expect(d.layout).toEqual([
      { kind: 'part', part: 'cause_title', sectionId: null },
      { kind: 'model', section: 'preliminary_submissions' },
      { kind: 'model', section: 'para_wise_reply' },
      { kind: 'part', part: 'verification_block', sectionId: 'verification' },
      { kind: 'part', part: 'advocate_block', sectionId: null },
    ])
    expect(d.limitationCheck).toBe(false)
  })
})
