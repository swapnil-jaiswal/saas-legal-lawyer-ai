// Repairs from the reviewer's list for the Hindi fixed lines: each test names one point.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { emptyMatter } from './matterOps'
import { buildPart } from './parts'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1 } from './matter'

const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const build = (m: MatterBodyV1, document: string, hindiLines?: boolean): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: document as never, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
    ...(hindiLines === undefined ? {} : { hindiLines }),
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks.map(textOf))
const underLine = (typed: string, lang: 'en' | 'hi' = 'en'): string | undefined =>
  lines(build({ ...emptyMatter(), draftLanguage: lang, docTypeId: 'misc_application',
    docAnswers: { filed_under: typed } } as unknown as MatterBodyV1, 'misc_application'))
    .find((line) => line === `UNDER ${typed}` || line === `UNDER ${typed.replace(/^under\s+/i, '')}`)
const underLines = (typed: string, lang: 'en' | 'hi' = 'en'): string[] =>
  lines(build({ ...emptyMatter(), draftLanguage: lang, docTypeId: 'misc_application',
    docAnswers: { filed_under: typed } } as unknown as MatterBodyV1, 'misc_application'))
    .filter((line) => /^(?:UNDER\b|U\/|under\b|u\/)/i.test(line))

describe('point 1: the UNDER lookaheads', () => {
  it('keeps U/s answers as typed and never repeats the word', () => {
    expect(underLines('U/s 5 Limitation Act')).toEqual(['U/s 5 Limitation Act'])
    expect(underLines('U/sx 5')).toEqual(['UNDER U/sx 5'])
    expect(underLines('Under the provisions of the Calmere Act')).toEqual(['UNDER the provisions of the Calmere Act'])
    expect(underLines('under धारा 5 of the Calmere Act')).toEqual(['UNDER धारा 5 of the Calmere Act'])
    expect(underLine('U/s 5 Limitation Act')).toBeUndefined()
  })
})
