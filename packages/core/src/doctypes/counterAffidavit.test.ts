// Piece n21/q1-counter-affidavit: the counter affidavit filed by a respondent in the High Court in reply to a writ
// petition. Structural checks without the registry, so this file stands alone.
import { describe, expect, it } from 'vitest'
import type { DocTypeDefinition } from '../doctype'
import { buildRegistry } from '../doctypeRegistry'
import { ALL_DEFINITIONS } from './index'
import { COUNTER_AFFIDAVIT_DEFINITIONS } from './counterAffidavit'

const KEY = /^[a-z][a-z0-9_]{0,39}$/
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
  for (const s of d.sections.filter((x) => x.source === 'model')) {
    expect(d.layout.some((slot) => (slot.kind === 'model' && slot.section === s.key)
      || (slot.kind === 'part' && slot.sectionId === s.key))).toBe(true)
  }
  const roles = d.parties.map((p) => p.role)
  expect(new Set(roles).size).toBe(roles.length)
  const dates = d.dateFields.map((f) => f.key)
  expect(new Set(dates).size).toBe(dates.length)
  for (const k of Object.keys(d.numbering)) expect(keys).toContain(k)
  const text = JSON.stringify(d)
  expect(text).not.toMatch(/\bdays?\b/i)
  expect(text).not.toMatch(/\b(months?|years?)\b/i)
  expect(text).not.toMatch(/@|\bv\.\s|\bvs\.?\s|\bAIR\b|\bSCC\b/)
}

const byId = (id: string): DocTypeDefinition => {
  const d = COUNTER_AFFIDAVIT_DEFINITIONS.find((x) => x.id === id)
  if (!d) throw new Error(`no definition ${id}`)
  return d
}

describe('counter affidavit definition', () => {
  it('is one high court pleading, unconfirmed, in its own list', () => {
    expect(COUNTER_AFFIDAVIT_DEFINITIONS.map((d) => [d.id, d.title, d.family, d.forum, d.confirmed, d.parent])).toEqual([
      ['counter_affidavit', 'Counter affidavit', 'pleading', 'high_court', false, null],
    ])
  })

  it('is well formed, names Petitioner and Respondent, and opens and closes as a pleading does', () => {
    const d = byId('counter_affidavit')
    assertWellFormed(d)
    expect(d.parties).toEqual([{ role: 'petitioner', label: 'Petitioner' },
      { role: 'respondent', label: 'Respondent' }])
    const parts = d.layout.flatMap((slot) => (slot.kind === 'part' ? [slot.part] : []))
    expect(parts).toEqual(['cause_title', 'verification_block', 'advocate_block'])
    expect(d.limitationCheck).toBe(false)
  })

  it('has preliminary submissions, a para-wise reply and a sworn verification with its own block', () => {
    const d = byId('counter_affidavit')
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
    const verification = d.sections.find((s) => s.key === 'verification')
    expect(verification?.contextFrom).toEqual(['preliminary_submissions', 'para_wise_reply'])
    expect(d.numbering).toEqual({
      // Decision (counter-numbering): one continuous run through the two narrative sections, as the evidence
      // affidavit numbers its sworn sections, so "paragraph 1" in the verification names one paragraph. The
      // verification is a separate sworn model section and keeps its own run.
      preliminary_submissions: { group: 'counter_affidavit', style: 'arabic', prefix: '', suffix: '.' },
      para_wise_reply: { group: 'counter_affidavit', style: 'arabic', prefix: '', suffix: '.' },
      verification: { group: 'verification', style: 'arabic', prefix: '', suffix: '.' },
    })
  })

  it('asks which petition it answers and how the deponent is authorised', () => {
    const d = byId('counter_affidavit')
    expect(d.questions).toEqual([
      { key: 'reply_being_answered', label: 'Which writ petition this answers', interviewKey: null },
      { key: 'deponent_authority',
        label: 'Whether the deponent is the respondent or an officer authorised by the respondent',
        interviewKey: 'deponent_authority' },
    ])
    expect(d.dateFields).toEqual([{ key: 'filing_date', label: 'Date of filing', required: true }])
  })

  it('is registered with every shipped definition and validates cleanly', () => {
    expect(ALL_DEFINITIONS.some((d) => d.id === 'counter_affidavit')).toBe(true)
    const result = buildRegistry(ALL_DEFINITIONS)
    expect(result.rejected).toEqual([])
    expect(result.definitions.map((d) => d.id)).toContain('counter_affidavit')
  })
})
