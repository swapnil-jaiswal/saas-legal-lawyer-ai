// The case details a court file needs: parsed and kept, a wrong type refused, and never carried by a model request.
// Every name and value here is made up.
import { describe, expect, it } from 'vitest'
import { parseMatterBody } from './matterOps'
import { buildSectionRequest, SECTION_CATALOGUE } from './sections'
import type { MatterBodyV1, ModelSectionId } from './matter'
import type { CaseDetails } from './matter'

const DETAILS: CaseDetails = {
  court: 'Zq Invented Court Line', bench: 'Zq Invented Bench Line', caseNumber: 'Zq No. 42',
  advocateName: 'Zq Invented Advocate', advocateEnrolment: 'ENR-9-9', counselFor: 'Zq Invented Side',
  deponent: 'Zq Invented Deponent', place: 'Zq Invented Town', date: 'Zq 1 of Month, 2030',
}
const VALUES = Object.values(DETAILS) as string[]

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: { text: 'An invented order.', date: null,
    authority: 'An invented authority', reference: 'Invented ref' },
  bareFacts: 'Zorvan Quillfeather was dismissed by Mirel Tandakar (invented).', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p-2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], ...over,
})

const body = (over: Record<string, unknown> = {}): Record<string, unknown> =>
  JSON.parse(JSON.stringify({ ...matter({ caseDetails: { ...DETAILS } }), ...over })) as Record<string, unknown>

describe('case details in the matter body', () => {
  it('keeps every value through parsing and saving', () => {
    const parsed = parseMatterBody(body())
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.caseDetails).toEqual(DETAILS)
    // What is stored is what was parsed: the body written back holds the same values.
    expect(JSON.parse(JSON.stringify(parsed.matter)).caseDetails).toEqual(DETAILS)
  })

  it('opens a matter saved before the field existed unchanged, and adds no key', () => {
    const old = body()
    delete old.caseDetails
    const parsed = parseMatterBody(old)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.caseDetails).toBeUndefined()
    expect(Object.hasOwn(parsed.matter, 'caseDetails')).toBe(false)
    expect(parsed.matter.version).toBe(1)
  })

  it('allows an empty string, which the file prints as a line to fill in by hand', () => {
    const parsed = parseMatterBody(body({ caseDetails: { court: '', bench: DETAILS.bench } }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.matter.caseDetails).toEqual({ court: '', bench: DETAILS.bench })
  })

  it('refuses a wrong type like every other field', () => {
    for (const wrong of ['a court', 42, ['court'], true]) {
      const parsed = parseMatterBody(body({ caseDetails: wrong }))
      expect(parsed.ok, JSON.stringify(wrong)).toBe(false)
      if (parsed.ok) continue
      expect(parsed.errors).toContain('caseDetails is not an object')
    }
    const parsed = parseMatterBody(body({ caseDetails: { court: 7, bench: DETAILS.bench } }))
    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    expect(parsed.errors).toContain('caseDetails.court is not text')
  })

  it('keeps a key it does not know, like every other extension field', () => {
    const parsed = parseMatterBody(body({ caseDetails: { court: DETAILS.court, extensionNote: 'kept as stored' } }))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect((parsed.matter.caseDetails as Record<string, unknown>).extensionNote).toBe('kept as stored')
  })

  it('is never carried by a model request for any section', () => {
    const m = matter({ caseDetails: { ...DETAILS } })
    let checked = 0
    for (const spec of SECTION_CATALOGUE) {
      if (spec.source !== 'model') continue
      const request = buildSectionRequest({ m, matterId: 'made-up-matter', sectionId: spec.id as ModelSectionId,
        instruction: null, requestId: 'made-up-request', passageText: () => null })
      const json = JSON.stringify(request)
      for (const value of VALUES) expect(json, `${spec.id}: ${value}`).not.toContain(value)
      expect(json, spec.id).not.toContain('caseDetails')
      expect(json, spec.id).not.toContain('advocateEnrolment')
      checked += 1
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('is not part of the unmasked prompt matter at all', () => {
    const request = buildSectionRequest({ m: matter({ caseDetails: { ...DETAILS } }), matterId: 'made-up-matter',
      sectionId: 'facts', instruction: null, requestId: 'made-up-request', passageText: () => null })
    const keys = Object.keys(request.matter)
    expect(keys.sort()).toEqual(['annexures', 'answers', 'chronology', 'facts', 'impugnedOrder', 'interview', 'parties',
      'reliefSought', 'stay'])
  })
})
