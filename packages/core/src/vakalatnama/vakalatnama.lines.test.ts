import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { MatterBodyV1 } from '../matter'
import type { VakalatnamaFields } from './contract'
import { readVakalatnamaFields } from './fields'
import { buildVakalatnama } from './build'
import { VAKALATNAMA_WORDING } from './wording'

const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
let n = 0
const build = (m: MatterBodyV1, fields: Partial<VakalatnamaFields> = {}, usedFallback = false) =>
  buildVakalatnama({ matter: m, document: 'petition', template, usedFallback, unconfirmed: [], paperSize: 'A4',
    title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), ...fields }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
const W = VAKALATNAMA_WORDING

describe('the paper lines', () => {
  it('prints one blank signature line for the client when no client is named', () => {
    const bare = { ...emptyMatter(), parties: [], caseDetails: {} }
    const all = lines(build(bare))
    const signLines = all.map((line, at) => (line.startsWith(W.en.clientSigns) ? at : -1)).filter((at) => at >= 0)
    expect(signLines).toHaveLength(1)
    expect(all[(signLines[0] ?? 0) + 1]).toBe('__________')
  })
  it('marks a paper built with the fallback template', () => {
    expect(build(emptyMatter(), {}, true).warnings.map((w) => w.code)).toContain('template_fallback')
  })
})
