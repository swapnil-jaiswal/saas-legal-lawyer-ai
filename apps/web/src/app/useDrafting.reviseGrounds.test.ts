// The revise request from a marked passage opens the usual preview of a revision of the Grounds, with the
// instruction already written; and the hook publishes whether the Grounds exist and what passage is outside them.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { buildSectionRequest } from '@arzi/core/sections'
import type { BuildOutgoing, DraftingCore, OutgoingBody } from '../contract'
import { useDrafting } from './useDrafting'
import { resetPetitionJudgments, getPetitionJudgmentsSnapshot, requestReviseGrounds } from '../features/authorities/petitionJudgmentsStore'

const AT = '2026-12-30T10:00:00.000Z'
const core = {
  buildMaskMapFromParties: () => ({ entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }),
  buildSectionRequest,
} as unknown as DraftingCore
const build: BuildOutgoing = (op, req) => ({ ok: true, body: { op, json: JSON.stringify(req) } as unknown as OutgoingBody<typeof op> })

const matter: MatterBodyV1 = {
  kind: 'matter', version: 1, entryMode: 'interview', impugnedOrder: null, bareFacts: 'Invented facts.',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'Invented fact.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], confirmations: [],
  authorities: [{ authority: { id: 'a1', ikDocId: '91', title: 'Quillfeather v. Tandakar', citation: '',
    court: 'Invented Court', date: null, fetchedAt: AT }, source: 'search', addedAt: AT, identity: 'found',
    passages: [{ id: 'p1', start: 0, end: 8, sha256: 'ab'.repeat(32) }] }],
  sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: 'g1', text: 'Invented ground.', factIds: [], basis: 'legal_advice' }] }] } },
} as unknown as MatterBodyV1

afterEach(() => { resetPetitionJudgments(); vi.restoreAllMocks() })

describe('useDrafting: revise the Grounds from a marked passage', () => {
  it('publishes the Grounds and the uncited passage, and opens the preview with the instruction written', async () => {
    let ids = 0
    const options = {
      matterId: 'd1', matter, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(), runExtractFn: vi.fn(), core, client: { call: vi.fn() }, deps: { build, now: () => AT, newId: () => `id-${++ids}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here' as const,
    }
    const hook = renderHook(() => useDrafting(options as never))
    await waitFor(() => expect(getPetitionJudgmentsSnapshot().outside).toHaveLength(1))
    expect(getPetitionJudgmentsSnapshot().groundsDrafted).toBe(true)
    act(() => { requestReviseGrounds('Quillfeather v. Tandakar') })
    expect(hook.result.current.instructions.grounds).toBe('Use the marked passage from Quillfeather v. Tandakar.')
    expect(hook.result.current.error).toBeNull()
    expect(hook.result.current.preview?.sectionId).toBe('grounds')
    expect(hook.result.current.preview?.instruction).toBe('Use the marked passage from Quillfeather v. Tandakar.')
  })

  it('opens the preview on grounds_of_appeal for an appeal matter', async () => {
    let ids = 0
    const appealMatter = {
      ...matter, docTypeId: 'first_appeal',
      sections: { grounds_of_appeal: { ...matter.sections.grounds!, sectionId: 'grounds_of_appeal' } },
    } as unknown as MatterBodyV1
    const options = {
      matterId: 'd2', matter: appealMatter, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(), runExtractFn: vi.fn(), core, client: { call: vi.fn() },
      deps: { build, now: () => AT, newId: () => `id-${++ids}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here' as const,
    }
    const hook = renderHook(() => useDrafting(options as never))
    await waitFor(() => expect(getPetitionJudgmentsSnapshot().groundsDrafted).toBe(true))
    act(() => { requestReviseGrounds('Quillfeather v. Tandakar') })
    expect(hook.result.current.error).toBeNull()
    expect((hook.result.current.instructions as Record<string, string | undefined>).grounds_of_appeal)
      .toBe('Use the marked passage from Quillfeather v. Tandakar.')
    expect(hook.result.current.preview?.sectionId).toBe('grounds_of_appeal')
    expect(hook.result.current.preview?.instruction).toBe('Use the marked passage from Quillfeather v. Tandakar.')
  })

  it('uses the section key the matter holds when no document type is set', async () => {
    let ids = 0
    const appealMatter = {
      ...matter, docTypeId: undefined,
      sections: { grounds_of_appeal: { ...matter.sections.grounds!, sectionId: 'grounds_of_appeal' } },
    } as unknown as MatterBodyV1
    const options = {
      matterId: 'd3', matter: appealMatter, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(), runExtractFn: vi.fn(), core, client: { call: vi.fn() },
      deps: { build, now: () => AT, newId: () => `id-${++ids}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here' as const,
    }
    const hook = renderHook(() => useDrafting(options as never))
    await waitFor(() => expect(getPetitionJudgmentsSnapshot().groundsDrafted).toBe(true))
    act(() => { requestReviseGrounds('Quillfeather v. Tandakar') })
    expect(hook.result.current.preview?.sectionId ?? null).not.toBe('grounds')
    expect((hook.result.current.instructions as Record<string, string | undefined>).grounds_of_appeal)
      .toBe('Use the marked passage from Quillfeather v. Tandakar.')
  })

  it('keeps the instruction the advocate already typed in the box', async () => {
    let ids = 0
    const options = {
      matterId: 'd5', matter, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(), runExtractFn: vi.fn(), core, client: { call: vi.fn() },
      deps: { build, now: () => AT, newId: () => `id-${++ids}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here' as const,
    }
    const hook = renderHook(() => useDrafting(options as never))
    await waitFor(() => expect(getPetitionJudgmentsSnapshot().groundsDrafted).toBe(true))
    act(() => { hook.result.current.setInstruction('grounds', 'Keep my typed instruction about the notice.') })
    act(() => { requestReviseGrounds('Quillfeather v. Tandakar') })
    expect(hook.result.current.instructions.grounds)
      .toBe('Keep my typed instruction about the notice. Use the marked passage from Quillfeather v. Tandakar.')
    expect(hook.result.current.preview?.instruction)
      .toBe('Keep my typed instruction about the notice. Use the marked passage from Quillfeather v. Tandakar.')
  })

  it('names the pressed passage in the instruction', async () => {
    let ids = 0
    const options = {
      matterId: 'd6', matter, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(), runExtractFn: vi.fn(), core, client: { call: vi.fn() },
      deps: { build, now: () => AT, newId: () => `id-${++ids}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here' as const,
    }
    const hook = renderHook(() => useDrafting(options as never))
    await waitFor(() => expect(getPetitionJudgmentsSnapshot().groundsDrafted).toBe(true))
    act(() => { requestReviseGrounds('Quillfeather v. Tandakar',
      { id: 'p2', excerpt: 'Second ground passage words.' }) })
    expect(hook.result.current.instructions.grounds)
      .toBe('Use the marked passage from Quillfeather v. Tandakar: “Second ground passage words.”')
    expect(hook.result.current.preview?.instruction)
      .toBe('Use the marked passage from Quillfeather v. Tandakar: “Second ground passage words.”')
  })

  it('does not open the revision preview while reference papers hold drafting', async () => {
    let ids = 0
    const options = {
      matterId: 'd7', matter, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(), runExtractFn: vi.fn(), core, client: { call: vi.fn() },
      deps: { build, now: () => AT, newId: () => `id-${++ids}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here' as const,
      papersBlocks: [{ kind: 'held', key: 'held-0', name: null, reason: 'damaged' }],
    }
    const hook = renderHook(() => useDrafting(options as never))
    await waitFor(() => expect(getPetitionJudgmentsSnapshot().groundsDrafted).toBe(true))
    act(() => { requestReviseGrounds('Quillfeather v. Tandakar') })
    expect(hook.result.current.preview).toBeNull()
  })

  it('does not open the revision preview while Grounds paragraphs hold unsaved edits', async () => {
    let ids = 0
    const unsaved = { report: vi.fn(), pending: () => ['paragraph:grounds:g1'] }
    const options = {
      matterId: 'd8', matter, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(), runExtractFn: vi.fn(), core, client: { call: vi.fn() },
      deps: { build, now: () => AT, newId: () => `id-${++ids}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here' as const,
      unsaved,
    }
    const hook = renderHook(() => useDrafting(options as never))
    await waitFor(() => expect(getPetitionJudgmentsSnapshot().groundsDrafted).toBe(true))
    act(() => { requestReviseGrounds('Quillfeather v. Tandakar') })
    expect(hook.result.current.preview).toBeNull()
  })

  it('asks before the revise replaces words the advocate edited', async () => {
    let ids = 0
    const editedMatter = {
      ...matter,
      sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'g1', text: 'Advocate words.', factIds: [], basis: 'legal_advice', editedBy: 'advocate' }] }] } },
    } as unknown as MatterBodyV1
    const options = {
      matterId: 'd4', matter: editedMatter, template: DEFAULT_TEMPLATE,
      runSectionFn: vi.fn(), runExtractFn: vi.fn(), core, client: { call: vi.fn() },
      deps: { build, now: () => AT, newId: () => `id-${++ids}` },
      passageText: () => null, currentLine: () => 'line-1', editLine: async () => 'here' as const,
    }
    const hook = renderHook(() => useDrafting(options as never))
    await waitFor(() => expect(getPetitionJudgmentsSnapshot().groundsDrafted).toBe(true))
    act(() => { requestReviseGrounds('Quillfeather v. Tandakar') })
    expect(hook.result.current.instructions.grounds).toBe('Use the marked passage from Quillfeather v. Tandakar.')
    expect(hook.result.current.preview).toBeNull()
    expect(getPetitionJudgmentsSnapshot().replaceAsk)
      .toEqual({ sectionId: 'grounds', instruction: 'Use the marked passage from Quillfeather v. Tandakar.' })
  })
})
