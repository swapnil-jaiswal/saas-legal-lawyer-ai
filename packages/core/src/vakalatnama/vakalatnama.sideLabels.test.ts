// Every paper that offers a vakalatnama prints the side labels of its own cause title, in English and in Hindi.
// Invented words only.
import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { BLANK_DETAIL, buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { ALL_DEFINITIONS } from '../doctypes'
import { causeTitleContextFor } from '../causeTitleContext'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocBlock } from '../document'
import type { MatterBodyV1, Party } from '../matter'
import { readVakalatnamaFields } from './fields'
import { buildVakalatnama } from './build'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const P1 = party('p1', 'petitioner', 1, 'Invented Rohan')
const R1 = party('r1', 'respondent', 1, 'Invented Board')
const NEW = party('n1', 'other_person', 1, 'Invented Trust')
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const VALUES = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? ''
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const labelsIn = (blocks: readonly DocBlock[], names: readonly string[], versus: string): string[] =>
  blocks.map(textOf).filter((line) => line !== BLANK_DETAIL && line.trim() !== '' && line !== versus
    && !/^\d+\. /.test(line) && !names.some((name) => line.includes(name)))

const papers = ALL_DEFINITIONS.filter((d) => d.family !== 'notice')

describe('the vakalatnama side labels equal the labels of the paper’s own cause title', () => {
  it.each(papers.flatMap((d) => (['en', 'hi'] as const).map((lang) => [d.id, d, lang] as const)))(
    'prints the same side labels as the %s cause title in %s',
    (id, definition, lang) => {
      const parties = id === 'other_party_application' ? [P1, R1, NEW] : [P1, R1]
      const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: id as MatterBodyV1['docTypeId'], draftLanguage: lang, parties }
      let k = 0
      const t = template()
      const own = buildPart('cause_title', { matter: m, template: t, labels: new Map(), values: VALUES,
        ...causeTitleContextFor(definition, m) }, () => `own${(k += 1)}`)
      const v = buildVakalatnama({ matter: m, document: id as Parameters<typeof buildVakalatnama>[0]['document'], template: template(),
        usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented draft', labels: new Map(),
        now: '2026-12-23T09:00:00.000Z', values: VALUES, newId: () => `v${(k += 1)}` },
      { ...readVakalatnamaFields(m), clients: ['p1', 'r1'] }, buildPart)
      const names = parties.map((p) => p.name)
      const ownLabels = labelsIn(own.blocks, names, t.causeTitle.versus)
      const vakLabels = labelsIn(v.sections[0]?.blocks ?? [], names, t.causeTitle.versus)
      expect(ownLabels.length, `${id} ${lang}`).toBeGreaterThan(0)
      expect(vakLabels, `${id} ${lang}`).toEqual(ownLabels)
    })
})
