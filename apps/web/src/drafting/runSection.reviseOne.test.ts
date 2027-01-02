// Revising one paragraph of a section leaves the other paragraphs, the other sections, the printed labels and
// references, the citations and the stored confirmations exactly as they were. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import type { ModelRequest, ModelResponse } from '@arzi/core/api'
import * as C from '@arzi/core/citations'
import * as G from '@arzi/core/grounding'
import * as K from '@arzi/core/masking'
import type * as M from '@arzi/core/matter'
import * as S from '@arzi/core/sections'
import { paragraphLabels } from '@arzi/core/paragraphLabels'
import { basisOf } from '@arzi/core/oneBasis'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import type { CallResult, DraftingCore, DraftingDeps, OutgoingBody } from '../contract'
import { buildOutgoing } from './outgoing'
import { runSection } from './runSection'

const cite = (year: number, volume: number, reporter: string, page: number): string =>
  `(${year}) ${volume} ${reporter} ${page}`

const AT = '2026-12-13T10:00:00.000Z'
const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties, maskDeep: K.maskDeep, unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked, buildSectionRequest: S.buildSectionRequest, parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput, enforceGrounding: G.enforceGrounding, groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers, stripUnlisted: C.stripUnlisted, appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
}
const party = (id: string, order: number, name: string, role: M.PartyRole): M.Party =>
  ({ id, role, order, name, aliases: [], description: 'resident' })
const para = (id: string, text: string, extra: Partial<M.Paragraph> = {}): M.Paragraph =>
  ({ id, text, factIds: ['f1'], basis: null, ...extra })
const draft = (sid: M.SectionId, ps: M.Paragraph[], status: M.SectionDraft['status'] = 'drafted'): M.SectionDraft => ({
  sectionId: sid, status, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: ps, instruction: null, model: 'm', promptVersion: 'v' }],
})
const matter = (): M.MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'bare',
  reliefSought: 'Quash the order', stay: { sought: false, interimRelief: '' },
  parties: [party('pa', 1, 'Zorvan Quillfeather', 'petitioner'), party('pb', 2, 'Mirel Tandakar', 'respondent')],
  chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [{ source: 'search', addedAt: AT, identity: 'found',
    authority: { id: 'a1', ikDocId: '101', title: 'Zorvan v. Mirel', citation: cite(2031, 4, 'INV', 777), court: 'SC', date: null, fetchedAt: AT },
    passages: [{ id: 's1', start: 0, end: 5, sha256: 'a'.repeat(64) }] }],
  confirmations: [{ key: 'p1:a1#s1:0', passageId: 's1', paragraphId: 'p1', authorityId: 'a1', ikDocId: '101',
    confirmedAt: AT, paragraphHash: 'h1', propositionHash: 'h2', passageHash: 'h3' }],
  facts: [{ id: 'f1', text: 'Zorvan Quillfeather was told of the order.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  sections: {
    facts: draft('facts', [
      para('p1', 'The first fact. See {{para:p5}} above. {{cite:a1#s1}}', { basis: 'records' }),
      para('p2', 'The second fact.', { basis: null, basisNotSet: true }),
      para('p3', 'The third fact.', { basis: 'personal_knowledge' }),
      para('p4', 'The fourth fact.', { basis: 'records' }),
      para('p5', 'The fifth fact. See {{para:p4}} above.', { basis: 'legal_advice',
        editedBy: 'advocate', editedAt: AT }),
      para('p6', 'The sixth fact.', { basis: 'personal_knowledge' }),
    ]),
    grounds: draft('grounds', [para('g1', 'The ground holds. See {{para:p4}} above. {{cite:a1#s1}}', { basis: 'legal_advice' })], 'approved'),
    verification: draft('verification', [para('v1', 'I verify the contents.', { basis: 'legal_advice' })], 'approved'),
  },
})
const usage = { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }

const run = async (m: M.MatterBodyV1, output: unknown, instruction: string) => {
  const sent: string[] = []; let n = 0
  const call = vi.fn(async (body: OutgoingBody<'model'>) => {
    sent.push(body.json)
    const req = JSON.parse(body.json) as ModelRequest
    return { ok: true as const, data: { task: req.task, requestId: req.requestId, output, truncated: false,
      usage, drafts: { used: 1, limit: 10, remaining: 9 } } } satisfies CallResult<ModelResponse>
  })
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT, newId: () => `id-${++n}` }
  const result = await runSection({ matterId: 'm1', matter: m, sectionId: 'facts', instruction, template: DEFAULT_TEMPLATE,
    passageText: (a, p) => (a === 'a1' && p === 's1' ? 'fetched passage' : null) }, deps)
  return { result, sent }
}

const revisedOutput = { paragraphs: [
  { id: 'p1', text: 'The first fact. See {{para:p5}} above. {{cite:a1#s1}}', factIds: ['f1'] },
  { id: 'p2', text: 'The second fact.', factIds: ['f1'] },
  { id: 'p3', text: 'The third fact.', factIds: ['f1'] },
  { id: 'p4', text: 'The fourth fact, revised.', factIds: ['f1'] },
  { id: 'p5', text: 'The fifth fact. See {{para:p4}} above.', factIds: ['f1'] },
  { id: 'p6', text: 'The sixth fact.', factIds: ['f1'] },
], questions: [] }

describe('a revision of one paragraph', () => {
  it('keeps every other paragraph, section, label, citation and confirmation byte for byte', async () => {
    const m = matter()
    const instruction = 'Revise paragraph 4, please.'
    const { result, sent } = await run(m, revisedOutput, instruction)
    if (!result.ok) throw new Error(result.code)
    const req = JSON.parse(sent[0]!) as ModelRequest
    expect(req.task).toBe('revise_section')
    if (req.task === 'revise_section') expect(req.instruction).toBe(instruction)

    const next = result.matter
    expect(next.confirmations).toEqual(m.confirmations)
    expect(next.sections.grounds).toEqual(m.sections.grounds)
    expect(next.sections.verification).toEqual(m.sections.verification)

    const before = S.revisionInForce(m.sections.facts)!.paragraphs
    const after = S.revisionInForce(next.sections.facts)!.paragraphs
    expect(after.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'])
    expect(after[3]).toMatchObject({ id: 'p4', text: 'The fourth fact, revised.' })
    for (const i of [0, 1, 2, 4, 5]) expect(JSON.stringify(after[i])).toBe(JSON.stringify(before[i]))

    const labelsBefore = paragraphLabels(m, 'petition', DEFAULT_TEMPLATE.numbering)
    const labelsAfter = paragraphLabels(next, 'petition', DEFAULT_TEMPLATE.numbering)
    for (const id of ['p1', 'p2', 'p3', 'p5', 'p6', 'g1', 'v1']) {
      expect(labelsAfter.get(id)).toBe(labelsBefore.get(id))
    }
    const refBefore = resolveExportRefs(before[4]!.text, labelsBefore, m.authorities)
    const refAfter = resolveExportRefs(after[4]!.text, labelsAfter, next.authorities)
    expect(refAfter.text).toBe(refBefore.text)
    expect(resolveExportRefs(after[0]!.text, labelsAfter, next.authorities).text)
      .toBe(resolveExportRefs(before[0]!.text, labelsBefore, m.authorities).text)
  })
})

describe('a revision that returns only the revised paragraph, or changes only spacing', () => {
  const after = async (output: unknown, instruction = 'Revise paragraph 4, please.', m = matter()) => {
    const { result } = await run(m, output, instruction)
    if (!result.ok) throw new Error(result.code)
    return { next: result.matter, after: S.revisionInForce(result.matter.sections.facts)!.paragraphs,
      before: S.revisionInForce(m.sections.facts)!.paragraphs }
  }

  it('keeps only the paragraph the model returns when it returns only paragraph 4', async () => {
    const output = { paragraphs: [{ id: 'p4', text: 'The fourth fact, revised.', factIds: ['f1'] }], questions: [] }
    const { after: ps } = await after(output)
    expect(ps.map((p) => p.id)).toEqual(['p4'])
    expect(ps[0]).toMatchObject({ id: 'p4', text: 'The fourth fact, revised.' })
  })

  it('keeps paragraph 4 basis and wording on a spacing-only change', async () => {
    const out = { paragraphs: revisedOutput.paragraphs.map((p) => p.id === 'p4'
      ? { ...p, text: 'The fourth  fact.' } : p), questions: [] }
    const { after: ps, before } = await after(out)
    expect(JSON.stringify(ps[3])).toBe(JSON.stringify(before[3]))
  })

  it('keeps paragraph 5 basis and advocate mark on a spacing-only change', async () => {
    const out = { paragraphs: revisedOutput.paragraphs.map((p) => p.id === 'p5'
      ? { ...p, text: 'The fifth  fact. See {{para:p4}} above.' } : p), questions: [] }
    const { after: ps, before } = await after(out)
    expect(JSON.stringify(ps[4])).toBe(JSON.stringify(before[4]))
  })

  it('keeps paragraph 1 basis and wording on a trailing-space change', async () => {
    const out = { paragraphs: revisedOutput.paragraphs.map((p) => p.id === 'p1'
      ? { ...p, text: 'The first fact. See {{para:p5}} above. {{cite:a1#s1}} ' } : p), questions: [] }
    const { after: ps, before } = await after(out)
    expect(JSON.stringify(ps[0])).toBe(JSON.stringify(before[0]))
  })

  it('keeps an explicit not-set mark on a paragraph whose words changed', async () => {
    const m = matter()
    m.oneBasis = 'records'
    const base = m.sections.facts!.revisions[0]!.paragraphs
    m.sections.facts!.revisions[0]!.paragraphs = base.map((p) => p.id === 'p4'
      ? { ...p, basis: null, basisNotSet: true as const } : p)
    const out = { paragraphs: revisedOutput.paragraphs, questions: [] }
    const { next, after: ps } = await after(out, 'Revise paragraph 4, please.', m)
    expect(ps[3]).toMatchObject({ id: 'p4', text: 'The fourth fact, revised.', basis: null, basisNotSet: true })
    expect(basisOf(next, ps[3]!)).toBeNull()
    expect(basisOf(m, m.sections.facts!.revisions[0]!.paragraphs[3]!)).toBeNull()
  })
})

describe('the answer order and its omissions stand as on live', () => {
  const textOf: Record<string, string> = {
    p1: 'The first fact. See {{para:p5}} above. {{cite:a1#s1}}', p2: 'The second fact.', p3: 'The third fact.',
    p4: 'The fourth fact.', p5: 'The fifth fact. See {{para:p4}} above.', p6: 'The sixth fact.',
  }
  const returned = (ids: readonly string[], over: Record<string, string> = {}) =>
    ({ paragraphs: ids.map((id) => ({ id, text: over[id] ?? textOf[id], factIds: ['f1'] })), questions: [] })

  it('delete paragraph 3: the answer returns five and the five stand in the answer order', async () => {
    const m = matter()
    const before = S.revisionInForce(m.sections.facts)!.paragraphs
    const { result } = await run(m, returned(['p1', 'p2', 'p4', 'p5', 'p6']), 'Delete paragraph 3.')
    if (!result.ok) throw new Error(result.code)
    const after = S.revisionInForce(result.matter.sections.facts)!.paragraphs
    expect(after.map((p) => p.id)).toEqual(['p1', 'p2', 'p4', 'p5', 'p6'])
    for (const [i, j] of [[0, 0], [1, 1], [3, 4], [4, 5]] as const) {
      expect(JSON.stringify(after[i])).toBe(JSON.stringify(before[j]))
    }
    expect(JSON.stringify(after[2])).toBe(JSON.stringify(before[3]))
  })

  it('add one after 2: the answer returns seven and the new one is third', async () => {
    const m = matter()
    const before = S.revisionInForce(m.sections.facts)!.paragraphs
    const output = returned(['p1', 'p2', 'p7', 'p3', 'p4', 'p5', 'p6'], { p7: 'An added fact.' })
    const { result } = await run(m, output, 'Add a paragraph after paragraph 2.')
    if (!result.ok) throw new Error(result.code)
    const after = S.revisionInForce(result.matter.sections.facts)!.paragraphs
    expect(after.map((p) => p.id)).toEqual([before[0]!.id, before[1]!.id, after[2]!.id,
      before[2]!.id, before[3]!.id, before[4]!.id, before[5]!.id])
    expect(after[2]).toMatchObject({ text: 'An added fact.' })
    for (const [i, j] of [[0, 0], [1, 1], [3, 2], [4, 3], [5, 4], [6, 5]] as const) {
      expect(JSON.stringify(after[i])).toBe(JSON.stringify(before[j]))
    }
  })

  it('an empty answer leaves the version in force as it was', async () => {
    const m = matter()
    const { result } = await run(m, { paragraphs: [], questions: [] }, 'Delete paragraph 3.')
    if (!result.ok) throw new Error(result.code)
    expect(result.matter.sections.facts).toEqual(m.sections.facts)
  })

  it('a revised paragraph in a shorter answer takes the new words and keeps no old basis', async () => {
    const m = matter()
    const { result } = await run(m, returned(['p1', 'p2', 'p4', 'p5', 'p6'], { p4: 'The fourth fact, revised.' }),
      'Delete paragraph 3.')
    if (!result.ok) throw new Error(result.code)
    const after = S.revisionInForce(result.matter.sections.facts)!.paragraphs
    expect(after[2]).toMatchObject({ id: 'p4', text: 'The fourth fact, revised.', basis: null })
  })
})

describe('a revision of one paragraph of a Hindi section', () => {
  it('keeps the other paragraphs byte for byte and takes the revised one', async () => {
    const m = matter()
    m.draftLanguage = 'hi'
    m.facts = [{ id: 'f1', text: 'ज़ोर्वन क्विलफ़ेदर को आदेश की सूचना दी गई।', source: 'advocate', status: 'confirmed',
      quote: null, createdAt: AT }]
    const hindi = [
      ['p1', 'पहला तथ्य। ऊपर {{para:p5}} देखें। {{cite:a1#s1}}'],
      ['p2', 'दूसरा तथ्य।'],
      ['p3', 'तीसरा तथ्य।'],
      ['p4', 'चौथा तथ्य।'],
      ['p5', 'पाँचवाँ तथ्य। ऊपर {{para:p4}} देखें।'],
      ['p6', 'छठा तथ्य।'],
    ] as const
    m.sections.facts!.revisions[0]!.paragraphs = m.sections.facts!.revisions[0]!.paragraphs.map((p) => ({
      ...p, text: hindi.find(([id]) => id === p.id)![1],
    }))
    const instruction = 'अनुच्छेद 4 को संशोधित करें।'
    const out = { paragraphs: hindi.map(([id, text]) => ({ id, text: id === 'p4' ? 'चौथा तथ्य, संशोधित।' : text,
      factIds: ['f1'] })), questions: [] }
    const { result } = await run(m, out, instruction)
    if (!result.ok) throw new Error(result.code)
    const before = S.revisionInForce(m.sections.facts)!.paragraphs
    const after = S.revisionInForce(result.matter.sections.facts)!.paragraphs
    expect(after.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'])
    expect(after[3]).toMatchObject({ id: 'p4', text: 'चौथा तथ्य, संशोधित।' })
    for (const i of [0, 1, 2, 4, 5]) expect(JSON.stringify(after[i])).toBe(JSON.stringify(before[i]))
    expect(result.matter.confirmations).toEqual(m.confirmations)
  })

  it('keeps the answer order and its omission when paragraph 3 is left out in Hindi', async () => {
    const m = matter()
    m.draftLanguage = 'hi'
    m.facts = [{ id: 'f1', text: 'ज़ोर्वन क्विलफ़ेदर को आदेश की सूचना दी गई।', source: 'advocate', status: 'confirmed',
      quote: null, createdAt: AT }]
    const hindi: ReadonlyArray<readonly [string, string]> = [
      ['p1', 'पहला तथ्य। ऊपर {{para:p5}} देखें। {{cite:a1#s1}}'],
      ['p2', 'दूसरा तथ्य।'],
      ['p3', 'तीसरा तथ्य।'],
      ['p4', 'चौथा तथ्य।'],
      ['p5', 'पाँचवाँ तथ्य। ऊपर {{para:p4}} देखें।'],
      ['p6', 'छठा तथ्य।'],
    ]
    m.sections.facts!.revisions[0]!.paragraphs = m.sections.facts!.revisions[0]!.paragraphs.map((p) => ({
      ...p, text: hindi.find(([id]) => id === p.id)![1],
    }))
    const before = S.revisionInForce(m.sections.facts)!.paragraphs
    const out = { paragraphs: hindi.filter(([id]) => id !== 'p3').map(([id, text]) => ({ id, text, factIds: ['f1'] })),
      questions: [] }
    const { result } = await run(m, out, 'अनुच्छेद 3 हटाएँ।')
    if (!result.ok) throw new Error(result.code)
    const after = S.revisionInForce(result.matter.sections.facts)!.paragraphs
    expect(after.map((p) => p.id)).toEqual(['p1', 'p2', 'p4', 'p5', 'p6'])
    for (const [i, j] of [[0, 0], [1, 1], [3, 4], [4, 5]] as const) {
      expect(JSON.stringify(after[i])).toBe(JSON.stringify(before[j]))
    }
  })
})
