// A paper with a first and a second party is held back before download while either side has no named party, and a
// person already filed as Other person is asked about in the same item; nothing is chosen silently.
import { describe, expect, it } from 'vitest'
import { partySideReport, sideOfDetail } from './partySides'
import { definitionFor } from './buildDocument'
import { exportGate } from './exportGate'
import type { AnnexureReport, ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'

const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench', revision: 3 } as CourtTemplateV1
const report: AnnexureReport = { items: [], complete: true }
const party = (id: string, role: Party['role'], name: string, order = 1): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
// A new-draft court paper whose cause-title heading would print a blank court or bench line stops the download, so the
// fixture names both: these tests are about the sides, not the heading.
const body = (parties: Party[]): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', paperLayout: 2, impugnedOrder: null, bareFacts: 'Made-up facts.',
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench' },
  reliefSought: '', stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [],
  interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
})
const gateOf = (parties: Party[], documentId = 'petition') => exportGate({
  matter: body(parties), template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
  annexures: report, importPending: false, defects: [], documentId,
} as ExportGateInput)

describe('the sides of a paper', () => {
  it('names each empty side in plain words', () => {
    const out = partySideReport(body([]), definitionFor('petition'))
    expect(out.missing.map((one) => one.line)).toEqual(['No petitioner is named yet', 'No respondent is named yet'])
    expect(out.asks).toEqual([])
  })

  it('is silent when both sides have a named party', () => {
    const out = partySideReport(body([party('p1', 'petitioner', 'Mirel Tandakar'), party('p2', 'respondent', 'Kestrel Vindane')]),
      definitionFor('petition'))
    expect(out).toEqual({ missing: [], asks: [] })
  })

  it('reads a party name of only invisible marks as no named party', () => {
    const out = partySideReport(body([party('p1', 'petitioner', '\u200B'), party('p2', 'respondent', 'Kestrel Vindane')]),
      definitionFor('petition'))
    expect(out.missing.map((one) => one.line)).toEqual(['No petitioner is named yet'])
    expect(out.asks).toEqual([])
  })

  it('asks about a person filed as Other person, against the first empty side', () => {
    const out = partySideReport(body([party('p1', 'other_person', 'Ram Prasad')]), definitionFor('petition'))
    expect(out.asks.map((one) => one.line)).toEqual(['Ram Prasad is filed as Other person. Is this the petitioner?'])
    expect(out.asks[0]?.role).toBe('petitioner')
  })

  it('asks only about the side the paper does not have, when one side is named', () => {
    const out = partySideReport(body([party('p1', 'petitioner', 'Mirel Tandakar'), party('p2', 'other_person', 'Ram Prasad')]),
      definitionFor('petition'))
    expect(out.missing.map((one) => one.line)).toEqual(['No respondent is named yet'])
    expect(out.asks.map((one) => one.line)).toEqual(['Ram Prasad is filed as Other person. Is this the respondent?'])
    expect(out.asks[0]?.role).toBe('respondent')
  })

  it('asks two Other person parties about the two empty sides in turn', () => {
    const out = partySideReport(body([party('p1', 'other_person', 'Ram Prasad', 1),
      party('p2', 'other_person', 'Sita Verma', 2)]), definitionFor('petition'))
    expect(out.asks.map((one) => one.role)).toEqual(['petitioner', 'respondent'])
  })

  it('does not hold back a notice, which prints no cause title', () => {
    const out = partySideReport(body([party('p1', 'petitioner', 'Mirel Tandakar')]), definitionFor('notice_tpa_106'))
    expect(out).toEqual({ missing: [], asks: [] })
  })

  it('still asks about a notice Sender when a cause-title paper is checked against its own sides', () => {
    // Every definition with both sides is covered: a pleadings court paper names them Plaintiff and Defendant.
    const out = partySideReport(body([]), definitionFor('replication'))
    expect(out.missing.map((one) => one.line)).toEqual(['No plaintiff is named yet', 'No defendant is named yet'])
  })

  it('never counts a hidden word or a party still choosing its role', () => {
    const hidden: Party = { ...party('h1', 'other_person', 'Zentapur school', 3), hidden: true, roleChosen: false }
    const out = partySideReport(body([hidden]), definitionFor('petition'))
    expect(out.missing.length).toBe(2)
    expect(out.asks).toEqual([])
  })

  it('never asks on a paper that needs no second side, when a definition has only one', () => {
    const one = { ...definitionFor('petition')!, parties: [{ role: 'petitioner' as const, label: 'Petitioner' }] }
    expect(partySideReport(body([party('p1', 'other_person', 'Ram Prasad')]), one)).toEqual({ missing: [], asks: [] })
  })
})

describe('the export gate holds the file back', () => {
  it('blocks on the missing side and names it in plain words', () => {
    const g = gateOf([party('p1', 'petitioner', 'Mirel Tandakar')])
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toContain('party_side_missing')
    expect(g.items.find((one) => one.id === 'party_side_missing')?.detail).toEqual(['No respondent is named yet'])
  })

  it('adds the question about a person filed as Other person, and reads it back', () => {
    const g = gateOf([party('p1', 'other_person', 'Ram Prasad')])
    const detail = g.items.find((one) => one.id === 'party_side_missing')?.detail ?? []
    expect(detail).toEqual(['No petitioner is named yet', 'No respondent is named yet',
      'Ram Prasad is filed as Other person. Is this the petitioner?'])
    expect(sideOfDetail(detail[2] ?? '')).toEqual({ kind: 'ask', role: 'petitioner', side: 'petitioner', name: 'Ram Prasad' })
    expect(sideOfDetail(detail[1] ?? '')).toEqual({ kind: 'missing', role: 'respondent', side: 'respondent' })
  })

  it('passes the side check once both sides are named and stops on the empty required sections', () => {
    const g = gateOf([party('p1', 'petitioner', 'Mirel Tandakar'), party('p2', 'respondent', 'Kestrel Vindane')])
    expect(g.items.find((one) => one.id === 'party_side_missing')).toEqual({ id: 'party_side_missing', status: 'pass', detail: [] })
    expect(g.blockedBy).toContain('sections_missing')
    expect(g.canExport).toBe(false)
  })
})

describe('the role of a side comes from the paper definition', () => {
  it('reads an applicant and an opposite party as the two register roles', () => {
    expect(sideOfDetail('No applicant is named yet', definitionFor('criminal_application')))
      .toEqual({ kind: 'missing', role: 'petitioner', side: 'applicant' })
    expect(sideOfDetail('Ram Prasad is filed as Other person. Is this the applicant?', definitionFor('criminal_application')))
      .toEqual({ kind: 'ask', role: 'petitioner', side: 'applicant', name: 'Ram Prasad' })
    expect(sideOfDetail('No opposite party is named yet', definitionFor('criminal_application')))
      .toEqual({ kind: 'missing', role: 'respondent', side: 'opposite party' })
    expect(sideOfDetail('No plaintiff is named yet')).toEqual({ kind: 'missing', role: 'petitioner', side: 'plaintiff' })
  })

  it('reads a revisionist as the petitioner side', () => {
    expect(sideOfDetail('No revisionist is named yet'))
      .toEqual({ kind: 'missing', role: 'petitioner', side: 'revisionist' })
  })
})
