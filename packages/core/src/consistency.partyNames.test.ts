// Role words beside party names: a name shared by two parties, a name standing inside a longer name, a Hindi
// spelling carrying a vowel mark, and a party whose role is not chosen. Invented names only.
import { describe, expect, it } from 'vitest'
import { findContradictions } from './consistency'
import { DEFAULT_TEMPLATE } from './template'
import type { MatterBodyV1, Paragraph, Party, SectionDraft } from './matter'

const AT = '2030-01-15T12:00:00Z'
const ids = () => { let n = 0; return () => `id-${++n}` }
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (paragraphs: Paragraph[]): SectionDraft => ({
  sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const matter = (parties: Party[], text: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [], interview: [],
  sections: { facts: sec([para('f1', text)]) }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const party = (id: string, role: Party['role'], order: number, name: string, over: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...over })
const kinds = (m: MatterBodyV1): string[] =>
  findContradictions(m, DEFAULT_TEMPLATE, ids()).map((c) => c.kind)

describe('findContradictions: the party a role word describes', () => {
  it('does not flag a role that belongs to one of two parties sharing the name', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'Ramesh Kelvar'),
      party('r1', 'respondent', 2, 'Ramesh Kelvar'),
    ], 'Ramesh Kelvar, the petitioner, filed this petition.')
    expect(kinds(m)).toEqual([])
  })

  it('does not read a shorter party name inside a longer party name beside a role word', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'Ram Kumar'),
      party('r1', 'respondent', 2, 'Ram Kumar Singh'),
    ], 'Ram Kumar Singh, the respondent, filed the reply.')
    expect(kinds(m)).toEqual([])
    // The longer name still conflicts when the sentence gives it the wrong role.
    m.sections.facts!.revisions[0]!.paragraphs[0]!.text = 'Ram Kumar Singh, the petitioner, filed the reply.'
    expect(kinds(m)).toEqual(['party_role_mismatch'])
  })

  it('does not read a Hindi name ending in a vowel mark as a shorter name beside a role word', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'राम कुमार'),
    ], 'राम कुमारी, प्रतिवादी, ने उत्तर दिया।')
    expect(kinds(m)).toEqual([])
    m.sections.facts!.revisions[0]!.paragraphs[0]!.text = 'राम कुमार, प्रतिवादी, ने उत्तर दिया।'
    expect(kinds(m)).toEqual(['party_role_mismatch'])
  })

  it('does not treat a party whose role is not chosen as the placeholder role', () => {
    const m = matter([
      party('p1', 'petitioner', 1, 'Mirel Tandakar', { role: 'other_person', roleChosen: false }),
    ], 'Mirel Tandakar, the other person, filed this petition.')
    expect(kinds(m)).toEqual([])
  })
})
