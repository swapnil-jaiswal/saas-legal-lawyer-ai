// The section preview and the request actually sent use the same masking choice for a word two parties share:
// both are checked here for a new draft and for an old one. Invented names only.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { buildSectionRequest } from '@arzi/core/sections'
import { buildMaskMapFromParties } from '@arzi/core/masking'
import type { DraftingCore, DraftingResult, RunSection } from '../contract'
import { buildOutgoing } from '../drafting/outgoing'
import { useDrafting } from './useDrafting'
import type { DraftingOptions } from './useDrafting'
import { draftAllActions, getDraftAll, resetDraftAllStore } from './draftAllStore'

const AT = '2026-12-13T10:00:00.000Z'
const core = { buildMaskMapFromParties, buildSectionRequest } as unknown as DraftingCore

const body = (newDraft: boolean): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Invented facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Tandakar'], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'Tandakar signed the notice.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  ...(newDraft ? { paperLayout: 2 as const } : {}),
} as MatterBodyV1)

const setup = (newDraft: boolean, sections: MatterBodyV1['sections'] = {}) => {
  let n = 0
  const sentInputs: Parameters<RunSection>[0][] = []
  const runSectionFn = vi.fn(async (input: Parameters<RunSection>[0]): Promise<DraftingResult> => {
    sentInputs.push(input)
    return { ok: true, matter: { ...(input.matter ?? body(newDraft)), sections },
      usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 }, addedQuestions: 0 }
  })
  const options: DraftingOptions = {
    matterId: 'd1', matter: { ...body(newDraft), sections }, template: DEFAULT_TEMPLATE, runSectionFn, runExtractFn: vi.fn(), core,
    client: { call: vi.fn() }, deps: { build: buildOutgoing, now: () => AT, newId: () => `id-${++n}` },
    passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here',
  }
  return { view: renderHook(() => useDrafting(options)), sentInputs }
}

afterEach(() => { resetDraftAllStore() })

describe('section preview and sent request share one masking choice', () => {
  it('new draft: preview shows the own token and the confirm sends the same bytes', async () => {
    const { view, sentInputs } = setup(true)
    act(() => view.result.current.generate('facts'))
    const preview = view.result.current.preview
    expect(preview?.json ?? '').toContain('[[PARTY_3]]')
    expect(preview?.json ?? '').not.toContain('Tandakar signed')
    await act(async () => { await view.result.current.confirmSend() })
    expect(sentInputs).toHaveLength(1)
    expect(sentInputs[0]?.body?.json).toBe(preview?.json)
  })

  it('old draft: preview shows the party token and the confirm sends the same bytes', async () => {
    const { view, sentInputs } = setup(false)
    act(() => view.result.current.generate('facts'))
    const preview = view.result.current.preview
    expect(preview?.json ?? '').toContain('[[PARTY_1]]')
    await act(async () => { await view.result.current.confirmSend() })
    expect(sentInputs).toHaveLength(1)
    expect(sentInputs[0]?.body?.json).toBe(preview?.json)
  })

  it('draft all over two sections with the shared word: both requests carry the same mark', () => {
    const drafted = (id: string) => ({ sectionId: id, status: 'drafted' as const, currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: `p-${id}`, text: `Words for ${id}.`, factIds: [], basis: null }] }] })
    const sections = { affidavit: drafted('affidavit'), verification: drafted('verification'),
      synopsis: drafted('synopsis'), prayer: drafted('prayer') } as unknown as MatterBodyV1['sections']
    setup(true, sections)
    act(() => { draftAllActions.start() })
    const items = getDraftAll().items
    expect(items.map((item) => item.sectionId)).toEqual(['facts', 'grounds'])
    for (const item of items) {
      expect(item.json).toContain('[[PARTY_3]]')
      expect(item.json).not.toContain('Tandakar signed')
    }
  })
})
