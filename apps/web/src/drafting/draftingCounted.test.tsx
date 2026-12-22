// The drafting allowance notice: a call refused before sending did not count, and a call sent whose answer was lost
// says the app cannot tell, in English and Hindi. Invented text only.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { MatterBodyV1, ModelSectionId } from '@arzi/core/matter'
import type { CallResult, DraftingCore, DraftingDeps, DraftingResult, OutgoingBody } from '../contract'
import * as C from '@arzi/core/citations'
import * as G from '@arzi/core/grounding'
import * as K from '@arzi/core/masking'
import * as S from '@arzi/core/sections'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { translate } from '@arzi/core/i18n'
import { buildOutgoing } from './outgoing'
import { createModelClient } from './modelClient'
import { useDrafting } from '../app/useDrafting'

const AT = '2026-12-21T10:00:00.000Z'
const DOC = 'substitution_application' as const
const REGISTERED = 'Zorvan Quillfeather'

const realCore: DraftingCore = {
  buildMaskMapFromParties: K.buildMaskMapFromParties,
  maskDeep: K.maskDeep,
  unmaskDeep: K.unmaskDeep,
  findUnmasked: K.findUnmasked,
  buildSectionRequest: S.buildSectionRequest,
  parseSectionOutput: G.parseSectionOutput,
  parseExtractOutput: G.parseExtractOutput,
  enforceGrounding: G.enforceGrounding,
  groundExtraction: G.groundExtraction,
  validateCiteMarkers: C.validateCiteMarkers,
  stripUnlisted: C.stripUnlisted,
  appendRevision: S.appendRevision,
  catalogue: S.SECTION_CATALOGUE,
}

const matter = (): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: REGISTERED, aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The invented party died during the pendency of the invented appeal.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: DOC,
})

const setup = (runSectionFn: () => Promise<DraftingResult>) => {
  const call = vi.fn(async (_body: OutgoingBody<'model'>): Promise<CallResult<never>> =>
    ({ ok: false, status: 0, code: 'network', message: 'unused', retryable: true }))
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core: realCore, now: () => AT, newId: () => 'id-1' }
  const m = matter()
  return renderHook(() => useDrafting({
    matterId: 'd1', matter: m, docType: DOC, template: DEFAULT_TEMPLATE, runSectionFn,
    runExtractFn: vi.fn(), core: realCore, client: { call }, deps, passageText: () => null,
    currentLine: () => 'line-1', editLine: async (_line, change) => { change(m); return 'here' },
  }))
}

const sendOne = async (h: ReturnType<typeof setup>) => {
  act(() => h.result.current.generate('application' as ModelSectionId))
  expect(h.result.current.preview).not.toBeNull()
  await act(async () => { await h.result.current.confirmSend() })
}

describe('drafting counted notice', () => {
  it('says a refused call did not count when the model client refuses before sending, in English and Hindi', async () => {
    const client = createModelClient({
      baseUrl: 'https://relay.example', getIdToken: () => { throw new Error('signed out') },
      fetchImpl: vi.fn() as unknown as typeof fetch,
    })
    const refused = await client.call({ op: 'model', json: '{}' } as unknown as OutgoingBody<'model'>)
    expect(refused).toMatchObject({ ok: false, code: 'unauthenticated' })
    // The drafting hook shows that code with words that say the call did not use an allowance.
    const h = setup(async () => ({ ok: false, code: 'unauthenticated', message: 'Sign in again.', retryable: false }))
    await sendOne(h)
    const fault = h.result.current.fault
    expect(fault?.counted).toBe('not_counted')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('did not use up one of your monthly drafts')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('कोई मसौदा नहीं गया')
  })

  it('says it cannot tell when the sent drafting request throws and its answer is lost, in English and Hindi', async () => {
    const h = setup(async () => { throw new Error('connection dropped after send') })
    await sendOne(h)
    const fault = h.result.current.fault
    expect(fault).not.toBeNull()
    expect(fault?.counted).toBe('unknown')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('cannot tell')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('Check the usage meter.')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('नहीं बता सकता')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('उपयोग मीटर देखें')
  })

  it('maps a dropped model connection to the cannot-tell notice, in English and Hindi', async () => {
    const h = setup(async () => ({ ok: false, code: 'network', message: 'Could not reach the relay', retryable: true }))
    await sendOne(h)
    const fault = h.result.current.fault
    expect(fault?.counted).toBe('unknown')
    expect(translate('en', fault?.keys.counted ?? '')).toContain('cannot tell')
    expect(translate('hi', fault?.keys.counted ?? '')).toContain('नहीं बता सकता')
  })
})
