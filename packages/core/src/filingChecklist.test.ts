// Piece C1-checklist (core half). The list of every registered document type, the ticks a matter keeps, and the two
// proofs the brief asks for: the ticks never reach a printed file and never reach the relay or a model.
import { describe, expect, it, vi } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { filingChecklistFor, filingHeadingKey, FILING_HEADING_KEY, FILING_NOTICE_KEY } from './filingChecklist'
import { UI_CATALOGUE } from './i18n'
import { emptyMatter, parseMatterBody } from './matterOps'
import { buildSectionRequest } from './sections'
import { buildCaseDocument } from './buildDocument'
import { exportGate } from './exportGate'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Basis, SectionDraft, SectionId } from './matter'
import type { BuildIndexPlanFn, BuildPartFn, ResolveExportRefsFn } from './signatures45'
import type { ExportGateInput, PartValues } from './export'
import type { CaseDocument, DocParagraph } from './document'

const NOW = '2030-01-10T10:00:00.000Z'
const LOWER_SNAKE = /^[a-z][a-z0-9_]*$/

const ids = (docTypeId: string): string[] => filingChecklistFor(docTypeId).map((item) => item.id)

describe('filingChecklistFor', () => {
  it('gives every registered document type a list of stable lower_snake points', () => {
    for (const definition of ALL_DEFINITIONS) {
      const items = filingChecklistFor(definition.id)
      expect(items.length).toBeGreaterThan(0)
      const seen = new Set<string>()
      for (const item of items) {
        expect(item.id).toMatch(LOWER_SNAKE)
        expect(seen.has(item.id)).toBe(false)
        seen.add(item.id)
      }
    }
  })

  it('makes every point a placeholder no advocate has confirmed, named by its own key', () => {
    for (const definition of ALL_DEFINITIONS) {
      for (const item of filingChecklistFor(definition.id)) {
        expect(item.confirmed).toBe(false)
        expect(item.labelKey).toBe(`filing.item.${item.id}`)
      }
    }
  })

  it('holds the points of the brief, in one fixed order, for the version 1 petition', () => {
    expect(ids('petition')).toEqual(['signed_by_advocate', 'affidavit_sworn', 'copies_for_other_side',
      'annexures_paginated', 'court_fee_checked', 'limitation_checked_by_advocate', 'names_checked',
      'page_numbers_checked', 'documents_attached', 'pdf_signed_digital_signature', 'court_fee_paid'])
  })

  it('gives a notice, which is sent and never filed, no court fee and no e-filing point', () => {
    for (const id of ['notice_tpa_106', 'notice_ni_138']) {
      for (const court of ['court_fee_checked', 'pdf_signed_digital_signature', 'court_fee_paid']) {
        expect(ids(id)).not.toContain(court)
      }
      expect(ids(id).slice(-1)).toEqual(['dispatch_proof_kept'])
    }
  })

  it('adds the two e-filing points after every earlier point, for every type that is filed', () => {
    for (const definition of ALL_DEFINITIONS.filter((one) => one.family !== 'notice')) {
      const list = ids(definition.id)
      expect(list.slice(-2)).toEqual(['pdf_signed_digital_signature', 'court_fee_paid'])
    }
    expect(ids('first_appeal').slice(-3)).toEqual(['order_copy_attached', 'pdf_signed_digital_signature', 'court_fee_paid'])
  })

  it('adds the one point of a family and leaves every other family with the base list', () => {
    expect(ids('notice_tpa_106')).toContain('dispatch_proof_kept')
    expect(ids('replication')).toContain('earlier_pleading_attached')
    expect(ids('first_appeal')).toContain('order_copy_attached')
    expect(ids('misc_application')).not.toContain('dispatch_proof_kept')
    // A point of one family is never a point of another, so a tick cannot mean two things.
    expect(ids('notice_tpa_106')).not.toContain('order_copy_attached')
    expect(ids('first_appeal')).not.toContain('earlier_pleading_attached')
  })

  it('gives a type this build does not know, and junk, an empty list', () => {
    for (const unknown of ['', 'petition2', 'a_type_from_a_later_build', '__proto__', 'constructor',
      'constructor.prototype', 'Petition', ' petition']) {
      expect(filingChecklistFor(unknown)).toEqual([])
    }
  })

  it('answers with the same frozen list every time, so a caller cannot change a shipped one', () => {
    const first = filingChecklistFor('petition')
    expect(filingChecklistFor('petition')).toBe(first)
    expect(Object.isFrozen(first)).toBe(true)
    expect(Object.isFrozen(first[0])).toBe(true)
  })

  it('has words for every key, in both languages, with no count, fee, period or provision in them', () => {
    const keys = new Set<string>([FILING_HEADING_KEY, 'filing.heading_notice', FILING_NOTICE_KEY])
    for (const definition of ALL_DEFINITIONS) for (const item of filingChecklistFor(definition.id)) keys.add(item.labelKey)
    for (const key of keys) {
      expect(key.startsWith('filing.')).toBe(true)
      const entry = UI_CATALOGUE[key]
      expect(typeof entry?.en).toBe('string')
      expect(typeof entry?.hi).toBe('string')
      expect(entry?.en.trim()).not.toBe('')
      expect(entry?.hi.trim()).not.toBe('')
      // A number here would be a count of copies, a fee or a period: the list is not allowed to carry one.
      expect(entry?.en).not.toMatch(/[0-9०-९]/)
      expect(entry?.hi).not.toMatch(/[0-9०-९]/)
    }
    expect(UI_CATALOGUE[FILING_NOTICE_KEY]?.en).toMatch(/reminder/i)
    expect(UI_CATALOGUE[FILING_NOTICE_KEY]?.en).toMatch(/not checked it yet/i)
  })

  it('heads a notice with the notice heading key, in both languages', () => {
    const key = 'filing.heading_notice'
    for (const definition of ALL_DEFINITIONS) {
      expect(filingHeadingKey(definition.id)).toBe(definition.family === 'notice' ? key : FILING_HEADING_KEY)
    }
    const entry = UI_CATALOGUE[key]
    expect(entry?.en).toBe('Before sending')
    expect(entry?.hi.trim()).not.toBe('')
    expect(entry?.hi).toMatch(/[\u0900-\u097F]/)
  })
})

// -- the ticks a matter keeps ------------------------------------------------------------------------------------

const read = (body: Record<string, unknown>) => parseMatterBody({ ...emptyMatter(), ...body } as Record<string, unknown>)

describe('the ticks in a matter', () => {
  it('reads and saves a matter without ticks exactly as before, adding no key', () => {
    const r = read({})
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(Object.hasOwn(r.matter, 'filingChecks')).toBe(false)
      expect(r.matter).toEqual(emptyMatter())
    }
  })

  it('keeps the ticks of its own document type in the order they were stored', () => {
    const r = read({ filingChecks: ['court_fee_checked', 'signed_by_advocate'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.filingChecks).toEqual(['court_fee_checked', 'signed_by_advocate'])
  })

  it('drops a duplicate, a value that is not text and an id no list names, while keeping a known point of another list', () => {
    const r = read({ filingChecks: ['copies_for_other_side', 'copies_for_other_side', 7, null, 'not_a_point',
      'order_copy_attached', 'names_checked'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.filingChecks).toEqual(['copies_for_other_side', 'order_copy_attached', 'names_checked'])
  })

  it('keeps a tick its type does not show, in the order it was stored, and its list still does not show it', () => {
    const r = read({ docTypeId: 'notice_tpa_106', filingChecks: ['dispatch_proof_kept', 'order_copy_attached'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.filingChecks).toEqual(['dispatch_proof_kept', 'order_copy_attached'])
    expect(ids('notice_tpa_106')).not.toContain('order_copy_attached')
  })

  it('keeps a known tick of a type this build does not know, and still opens the matter', () => {
    const r = read({ docTypeId: 'a_type_from_a_later_build', filingChecks: ['signed_by_advocate'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.filingChecks).toEqual(['signed_by_advocate'])
  })

  it('drops an entry past the cap of two hundred, even when it names a real point', () => {
    const many = [...Array.from({ length: 200 }, (_, i) => `junk_${i}`), 'signed_by_advocate']
    const r = read({ filingChecks: many })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.filingChecks).toEqual([])
  })

  it('drops the field, and never refuses the matter, when it is not a list', () => {
    for (const wrong of ['signed_by_advocate', { at: 0 }, 42, null]) {
      const r = read({ filingChecks: wrong })
      expect(r.ok).toBe(true)
      if (r.ok) expect(Object.hasOwn(r.matter, 'filingChecks')).toBe(false)
    }
  })

  it('round-trips the ticks it kept, so a matter saves back what the advocate ticked', () => {
    const first = read({ filingChecks: ['signed_by_advocate', 'names_checked'] })
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = parseMatterBody(first.matter)
    expect(second).toEqual(first)
  })

  it('keeps every stored tick of a notice that names a known point, so a save round trip loses none', () => {
    const stored = ['dispatch_proof_kept', 'court_fee_checked', 'court_fee_paid', 'pdf_signed_digital_signature']
    const first = read({ docTypeId: 'notice_tpa_106', filingChecks: stored })
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.matter.filingChecks).toEqual(stored)
    expect(parseMatterBody(first.matter)).toEqual(first)
  })
})

// -- the ticks never leave the browser ---------------------------------------------------------------------------

const sec = (sectionId: SectionId, paras: [string, string][], basis: Basis | null = null): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: paras.map(([id, text]) => ({ id, text, factIds: ['f1'], basis })) }],
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'Invented fact.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }],
  chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], sections: { facts: sec('facts', [['p1', 'Invented fact.']]) },
  ...over,
})
const TICKS = ['signed_by_advocate', 'affidavit_sworn', 'court_fee_checked']

describe('the ticks never leave the browser', () => {
  it('builds the same model request with ticks and without them', () => {
    const i = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', requestId: 'r-1', sectionId: 'facts' as const,
      instruction: null, passageText: () => null }
    const withTicks = buildSectionRequest({ ...i, m: matter({ filingChecks: TICKS }) })
    const without = buildSectionRequest({ ...i, m: matter() })
    expect(withTicks).toEqual(without)
    const sent = JSON.stringify(withTicks)
    for (const tick of TICKS) expect(sent).not.toContain(tick)
  })

  it('builds the same file with ticks and without them, so a tick never prints and never blocks a download', () => {
    const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
    const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null,
      caseNumber: null, deponent: null }
    const build = (m: MatterBodyV1): CaseDocument => {
      let n = 0
      const refs = vi.fn<ResolveExportRefsFn>((text) => ({ text: `R(${text})`, missingRefs: [], citations: [],
        damaged: [] }))
      const part = vi.fn<BuildPartFn>((id, _ctx, newId) => ({ blocks: [{ kind: 'paragraph', id: newId(), label: null,
        runs: [{ text: `part:${id}`, use: null, bold: false, italic: false }], align: 'left', keepWithNext: false,
        bookmark: null } as DocParagraph], warnings: [] }))
      const indexPlan = vi.fn<BuildIndexPlanFn>(() => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' }))
      return buildCaseDocument({
        matter: m, document: 'petition', template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
        title: 'Invented petition', labels: new Map([['f1', 'L-f1']]), values, now: NOW, newId: () => `id-${++n}`,
      }, { refs, part, indexPlan })
    }
    const withTicks = build(matter({ filingChecks: TICKS }))
    const without = build(matter())
    // The whole document, text included: nothing of the list is in it, so nothing of it can be printed.
    const text = JSON.stringify(withTicks.sections.flatMap((section) => [...section.blocks]))
    for (const tick of TICKS) expect(text).not.toContain(tick)
    expect(JSON.stringify(withTicks)).toBe(JSON.stringify(without))
  })
})

// The export gate is what holds a download back, so this is the proof that a tick never does.
describe('a tick never blocks a download', () => {
  it('gives the export gate the same answer with ticks and without them', () => {
    const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up Bench',
      revision: 3 } as CourtTemplateV1
    const sections = {
      synopsis: sec('synopsis', [['sy1', 'Invented synopsis.']]),
      facts: sec('facts', [['p1', 'Invented fact.']], 'records'),
      grounds: sec('grounds', [['g1', 'Invented ground.']]),
      prayer: sec('prayer', [['pr1', 'Invented prayer.']]),
      affidavit: sec('affidavit', [['a1', 'Invented affidavit.']], 'personal_knowledge'),
      verification: sec('verification', [['v1', 'Invented verification.']], 'personal_knowledge'),
    }
    const filled = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => matter({
      sections,
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
      caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented 1', place: 'Invented Town',
        date: 'Invented day' },
      ...over,
    })
    const input = (m: MatterBodyV1): ExportGateInput => ({
      matter: m, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [],
    })
    const withTicks = exportGate(input(filled({ filingChecks: TICKS })))
    const without = exportGate(input(filled()))
    expect(withTicks).toEqual(without)
    expect(withTicks.blockedBy).toEqual([])
    expect(withTicks.canExport).toBe(true)
  })
})

// -- the stay application keeps its own ticks ---------------------------------------------------------------------
// The stay application of a petition draft is a separate file: the petition's ticks stay with the petition and the stay
// keeps its own in its own optional field, read by the same rules as the field beside it.

describe('the ticks of the stay application', () => {
  it('reads a matter without a stay tick exactly as before, adding no key', () => {
    const r = read({ filingChecks: ['signed_by_advocate'] })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(Object.hasOwn(r.matter, 'stayFilingChecks')).toBe(false)
      expect(r.matter.filingChecks).toEqual(['signed_by_advocate'])
    }
  })

  it('keeps the stay ticks apart from the petition ticks, in the order they were stored', () => {
    const r = read({ filingChecks: ['signed_by_advocate'], stayFilingChecks: ['names_checked', 'affidavit_sworn'] })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.matter.filingChecks).toEqual(['signed_by_advocate'])
      expect(r.matter.stayFilingChecks).toEqual(['names_checked', 'affidavit_sworn'])
    }
  })

  it('drops a duplicate, a value that is not text and an id the list does not name, like its neighbour', () => {
    const r = read({ stayFilingChecks: ['names_checked', 'names_checked', 7, null, 'not_a_point',
      'page_numbers_checked'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.stayFilingChecks).toEqual(['names_checked', 'page_numbers_checked'])
  })

  it('keeps a stay tick its type does not show, in the order it was stored', () => {
    const r = read({ docTypeId: 'notice_tpa_106',
      stayFilingChecks: ['dispatch_proof_kept', 'order_copy_attached'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.matter.stayFilingChecks).toEqual(['dispatch_proof_kept', 'order_copy_attached'])
  })

  it('drops the field, and never refuses the matter, when it is not a list', () => {
    for (const wrong of ['signed_by_advocate', { at: 0 }, 42, null]) {
      const r = read({ stayFilingChecks: wrong })
      expect(r.ok).toBe(true)
      if (r.ok) expect(Object.hasOwn(r.matter, 'stayFilingChecks')).toBe(false)
    }
  })

  it('round-trips the stay ticks it kept, so a matter saves back what the advocate ticked', () => {
    const first = read({ filingChecks: ['signed_by_advocate'], stayFilingChecks: ['names_checked'] })
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(parseMatterBody(first.matter)).toEqual(first)
  })

  it('builds the same model request and the same file with the stay ticks and without them', () => {
    const i = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', requestId: 'r-2', sectionId: 'facts' as const,
      instruction: null, passageText: () => null }
    expect(buildSectionRequest({ ...i, m: matter({ stayFilingChecks: TICKS }) }))
      .toEqual(buildSectionRequest({ ...i, m: matter() }))
  })
})
