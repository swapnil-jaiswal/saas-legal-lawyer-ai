// A Hindi paper whose moving side is a Revisionist prints पुनरीक्षणकर्ता, not the English word: the fixed-line table
// holds it beside Appellant and Respondent. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { hindiFixedLine } from './hindiFixedLines'
import { hindiPartyLabel } from './hindiPrint'
import type { CourtTemplateV1 } from './courtFormat'
import type { PartContext } from './export'
import type { MatterBodyV1, Party } from './matter'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })

describe('Revisionist on a Hindi paper with the switch on', () => {
  const on = { language: 'hi' as const, hindiLines: true }

  it('holds पुनरीक्षणकर्ता in the party-label table', () => {
    expect(hindiFixedLine('Revisionist', on)).toBe('पुनरीक्षणकर्ता')
    expect(hindiPartyLabel('Revisionist', true)).toBe('पुनरीक्षणकर्ता')
    // The screen catalogue is untouched: with the switch off the English word stays.
    expect(hindiPartyLabel('Revisionist')).toBeNull()
  })

  it('prints पुनरीक्षणकर्ता and विपक्षी in a revision cause title', () => {
    const m = {
      ...emptyMatter(), draftLanguage: 'hi',
      parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), party('r1', 'respondent', 1, 'Mirel Tandakar')],
    } as unknown as MatterBodyV1
    const ctx: PartContext = {
      matter: m, template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, labels: new Map(),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      partyLabels: { petitioner: 'Revisionist', respondent: 'Opposite party' }, hindiLines: true,
    }
    let n = 0
    const texts = buildPart('cause_title', ctx, () => `id-${++n}`).blocks.flatMap((b) =>
      (b.kind === 'paragraph' ? [b.runs.map((r) => r.text).join('')] : []))
    expect(texts).toContain('पुनरीक्षणकर्ता')
    expect(texts).toContain('विपक्षी')
    expect(texts).not.toContain('Revisionist')
    expect(texts).not.toContain('Opposite party')
  })
})
