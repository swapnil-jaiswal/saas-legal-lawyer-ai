// Piece W1-CORE (wiring, core). A document type other than version 1 is built from its own definition: the filing
// layout, the required sections and the sworn set are read from the definition data, and the file the builder lays out
// follows that layout. A body saved by a build that did not know its document type still opens, loses nothing, and is
// refused at the export gate with a plain message. Version 1 output is proved byte for byte by npm run release-check,
// not here.
import { describe, expect, it, vi } from 'vitest'
import { ALL_DEFINITIONS } from './doctypes'
import { requiredSectionsOf, resolveSlots } from './doctypeRegistry'
import { buildCaseDocument, requiredSectionsFor } from './buildDocument'
import { exportGate } from './exportGate'
import { emptyMatter, parseMatterBody } from './matterOps'
import { DEFAULT_PAPER_ORDER, PAPER_ORDER_KEYS } from './paperChoices'
import type { PaperOrderKey } from './paperChoices'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { suggestedAnnexuresFor } from './doctypes/appeals'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { messageFor } from './messages'
import type { DocTypeDefinition } from './doctype'
import type { CourtTemplateV1 } from './courtFormat'
import type { AnnexureReport, ExportGateInput } from './export'
import type { MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import type { CaseDocument } from './document'
import type { BuildPartFn, BuildIndexPlanFn, ResolveExportRefsFn } from './signatures45'
import type { PartValues } from './export'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const def = (id: string): DocTypeDefinition => {
  const found = ALL_DEFINITIONS.find((d) => d.id === id)
  if (found === undefined) throw new Error(`no definition ${id}`)
  return found
}
// The three kinds this build learned after version 1, one from each family it added.
const AFTER_V1 = ['misc_application', 'notice_ni_138', 'second_appeal'] as const
// The two case applications, which block an empty section or a missing required answer.
const CASE_APPLICATION_IDS = ['other_party_application', 'interim_order_application', 'criminal_application']

const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })

// A matter with every section of the definition written, each in its own words.
const filled = (d: DocTypeDefinition, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of d.sections) {
    sections[section.key] = sec(section.key, [para(`${section.key}-p1`, `Invented ${section.key} text.`)])
  }
  return { ...emptyMatter(), sections, ...over }
}

const values: PartValues = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

interface Deps { refs: ResolveExportRefsFn; part: BuildPartFn; indexPlan: BuildIndexPlanFn }

const realDeps = (): Deps => ({ refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })

const fakeDeps = (): Deps & { refs: ReturnType<typeof vi.fn<ResolveExportRefsFn>> } => ({
  // The label map the builder hands to every reader of labels, so a probe can see what it holds.
  refs: vi.fn<ResolveExportRefsFn>((text) => ({ text, missingRefs: [], citations: [], damaged: [] })),
  part: vi.fn<BuildPartFn>(() => ({ blocks: [], warnings: [] })),
  indexPlan: vi.fn<BuildIndexPlanFn>(() => ({ rows: [], pageSource: 'field', noteKey: 'index_by_field' })),
})

function build(o: { m: MatterBodyV1; document: string; d?: Deps; labels?: Map<string, string> }): CaseDocument {
  let n = 0
  const d = o.d ?? realDeps()
  return buildCaseDocument({
    matter: o.m, document: o.document, template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented filing',
    labels: o.labels ?? new Map([['f1', 'A-1']]),
    values, now: NOW, newId: () => `id-${++n}`,
  }, { refs: d.refs, part: d.part, indexPlan: d.indexPlan })
}

const modelSectionIds = (d: DocTypeDefinition): string[] =>
  resolveSlots(d).flatMap((slot) => (slot.kind === 'model' ? [slot.section] : []))
const templateHasIndex = (): boolean => template().components.index
const printedSectionIds = (doc: CaseDocument): (string | null)[] =>
  doc.sections.filter((s) => s.sectionId !== null).map((s) => s.sectionId)

const NO_ANNEXURES: AnnexureReport = { items: [], complete: true }
const gate = (over: Partial<ExportGateInput>): ReturnType<typeof exportGate> => exportGate({
  matter: emptyMatter(), template: template(), unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: NO_ANNEXURES,
  importPending: false, defects: [], ...over,
})

describe('a document type other than version 1 comes from its definition', () => {
  it('names the required sections the definition holds, for every shipped id', () => {
    for (const definition of ALL_DEFINITIONS) {
      expect(requiredSectionsFor(definition.id), definition.id).toEqual(requiredSectionsOf(definition))
    }
  })

  for (const id of AFTER_V1) {
    it(`builds ${id} from an empty matter: its parts, and a word for every required section`, () => {
      const definition = def(id)
      // A notice prints its fixed opening blocks outside its model sections in a new draft (paperLayout 2;
      // bf67d9c5, 21916c72).
      const doc = build({ m: definition.family === 'notice' ? { ...emptyMatter(), paperLayout: 2 } : emptyMatter(), document: id })
      expect(doc.document).toBe(id)
      // No model section has text yet, so only the standard parts of this layout reach the paper. The index is
      // planned last and printed first for a type whose own layout asks for one, and only there: a type whose filing
      // order holds no index part prints no index page, though the template carries one.
      const asksForIndex = resolveSlots(definition).some((slot) => slot.kind === 'part' && slot.part === 'index')
      const index = asksForIndex && templateHasIndex() ? ['index'] : []
      // Nothing sworn is held yet, so no verification prints, and the file says so.
      const slotParts: (string | null)[] = resolveSlots(definition)
        .flatMap((slot) => (slot.kind === 'part' && slot.component !== 'index' && slot.part !== 'verification_block' ? [slot.part] : []))
      // A type that prints its own title in the body (titleHeading) prints it as a heading section of its own, with no
      // part: after the cause title, or first where the type has none.
      if (definition.titleHeading === true) {
        const causeAt = slotParts.indexOf('cause_title')
        slotParts.splice(causeAt >= 0 ? causeAt + 1 : 0, 0, null)
      }
      const laid = [...index, ...slotParts]
      // The three opening parts take the places this draft asks for: the paper's own default until a draft says
      // otherwise (582ebb0). Only the places those parts already hold are written over, as the build does.
      const parts = [...laid]
      const at = laid.map((part, i) => (PAPER_ORDER_KEYS.includes(part as PaperOrderKey) ? i : -1)).filter((i) => i >= 0)
      const ranked = at.map((i) => laid[i] as PaperOrderKey)
        .sort((a, b) => DEFAULT_PAPER_ORDER.indexOf(a) - DEFAULT_PAPER_ORDER.indexOf(b))
      at.forEach((slot, i) => { parts[slot] = ranked[i] ?? null })
      // The title heading stands directly after the cause title and moves with it wherever the cause title lands.
      const titleAt = parts.indexOf(null)
      if (titleAt >= 0) {
        parts.splice(titleAt, 1)
        parts.splice(parts.indexOf('cause_title') + 1, 0, null)
      }
      // A notice prints its fixed opening blocks (date, addressees, opening sentence) outside its model sections.
      const expected = [...parts]
      if (definition.family === 'notice') {
        const closing = expected.indexOf('advocate_block')
        expected.splice(closing, 0, null, null)
      }
      expect(doc.sections.map((s) => s.part)).toEqual(expected)
      // Each required section is named once, in layout order, and nothing else is missing.
      const missing = doc.warnings.filter((w) => w.code === 'section_missing').map((w) => w.detail)
      expect(missing).toEqual(requiredSectionsFor(id))
    })

    it(`builds ${id} from a filled matter in the order of its own layout`, () => {
      const definition = def(id)
      const doc = build({ m: filled(definition), document: id })
      // Every model section the definition lays out is printed, in the layout's order and nothing besides.
      expect(printedSectionIds(doc)).toEqual(modelSectionIds(definition))
      for (const key of modelSectionIds(definition)) {
        const at = doc.sections.findIndex((s) => s.sectionId === key)
        expect(at, key).toBeGreaterThanOrEqual(0)
      }
      const text = doc.sections.flatMap((s) => s.blocks)
        .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.runs.map((r) => r.text).join('')]))
        .join('\n')
      for (const key of modelSectionIds(definition)) expect(text, key).toContain(`Invented ${key} text.`)
      // Nothing this file holds is dropped without a word.
      expect(doc.warnings.filter((w) => w.code === 'section_not_printed' || w.code === 'section_missing')).toEqual([])
    })
  }

  it('writes the index first for an appeal, whose layout asks for one', () => {
    const doc = build({ m: filled(def('second_appeal')), document: 'second_appeal' })
    expect(doc.sections[0]?.part).toBe('index')
  })

  it('refuses to lay out a document type this build has no definition for', () => {
    // A file with no layout would be an empty page claiming to be a filing: the builder says so instead.
    expect(() => build({ m: filled(def('misc_application')), document: 'future_notice' }))
      .toThrow(/unknown document type: future_notice/)
  })
})

describe('the export gate of another document type', () => {
  // Decision (review r21): a memo of appeal states its court fee before it can be exported, so a matter of an appeal
  // that has no court fee typed is refused by the appeal_particulars item. The other kinds need no such field.
  // Decision (p2-filed-under): every application, appeal and notice asks the provision it is filed under; the gate
  // blocks until it is answered, so a clean matter for these kinds carries one. Decision (n21 review, Opus #4 /
  // Sol #4): an appeal also blocks until the advocate ticks its impugned order or decree, so a clean one has it.
  const baseGateMatter = (definition: DocTypeDefinition): MatterBodyV1 => {
    const filedUnder: Pick<MatterBodyV1, 'interview'> = { interview: [{ key: 'filed_under',
      answer: 'Section 1 of the Made-up Act', notApplicable: false, answeredAt: NOW }] }
    // A required date blocks the download when it is empty, so a clean matter carries a date in each required date field.
    const dateValues = Object.fromEntries(definition.dateFields.filter((field) => field.required === true)
      .map((field) => [field.key, '2031-05-06']))
    // A court paper's cause-title heading stops the download when its court or bench line would print blank, so a
    // clean matter names both; a notice prints no cause title and leaves them out.
    const court = definition.family === 'notice' ? {} : { caseDetails: { court: 'Invented Court', bench: 'Invented Bench' } }
    // Decision (first-parties): a paper that prints a cause title is held back before download while either side has
    // no named party, so a clean matter names both sides. A notice's sides are its sender and its addressee.
    const noticeParties: Partial<Pick<MatterBodyV1, 'parties'>> = {
      parties: [
        { id: 'n-s1', role: 'petitioner', order: 1, name: 'Invented Sender', address: 'Invented Sender Address', aliases: [], description: '' },
        { id: 'n-a1', role: 'respondent', order: 2, name: 'Invented Addressee', address: 'Invented Addressee Address', aliases: [], description: '' },
      ],
    }
    // Decision (case-applications): the two applications block when a section or a required answer is empty, so a
    // clean matter of each carries its sections, its required answers and the provision it is filed under.
    if (CASE_APPLICATION_IDS.includes(definition.id)) {
      const sections = Object.fromEntries(definition.sections.map((one) => [one.key,
        sec(one.key, [{ id: `${one.key}-p1`, text: `Invented ${one.key} text.`, factIds: [], basis: 'records' }])]))
      const docAnswers = Object.fromEntries(definition.questions.filter((q) => q.required === true)
        .map((q) => [q.key, 'Invented answer.']))
      return { ...emptyMatter(), docTypeId: definition.id, sections, docAnswers, dateValues, ...filedUnder, ...noticeParties, ...court }
    }
    // Decision (injunction-app-2): the three Order XXXIX conditions block when empty, and the court and suit number
    // are required answers, so a clean injunction matter carries its sections and those two answers.
    if (definition.id === 'injunction_application') {
      const sections = Object.fromEntries(definition.sections.map((one) => [one.key,
        sec(one.key, [{ id: `${one.key}-p1`, text: `Invented ${one.key} text.`, factIds: [], basis: 'records' }])]))
      return { ...emptyMatter(), docTypeId: definition.id, sections, dateValues, ...noticeParties, ...court,
        docAnswers: { court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
          suit_number: 'Original Suit No. 17 of 2031', subject_matter: 'Invented plot 5',
          act_restrained: 'Invented demolition of the boundary wall' } }
    }
    // A condonation application has no printed place for its typed dates: a clean one states them in its text.
    if (definition.id === 'condonation_application') {
      const sections = Object.fromEntries(definition.sections.map((one) => [one.key,
        sec(one.key, [{ id: `${one.key}-p1`, text: `Invented text dated 2 February 2026.`, factIds: [], basis: 'records' }])]))
      return { ...emptyMatter(), docTypeId: definition.id, sections, dateValues, ...filedUnder,
        docAnswers: { filed_under: 'Section 1 of the Made-up Act' } }
    }
    // A required question must be answered before the download, so a clean matter answers each one it asks.
    const answers = Object.fromEntries(definition.questions.filter((q) => q.required === true)
      .map((q) => [q.key, 'Invented answer.']))
    // A type with a section that blocks when empty has every section written, as a clean injunction matter does.
    if (definition.sections.some((one) => one.blocksWhenEmpty === true)) {
      const written = Object.fromEntries(definition.sections.map((one) => [one.key,
        sec(one.key, [{ id: `${one.key}-p1`, text: `Invented ${one.key} text.`, factIds: [], basis: 'records' }])]))
      return { ...emptyMatter(), docTypeId: definition.id, sections: written, dateValues, ...filedUnder,
        docAnswers: answers, ...noticeParties, ...court }
    }
    // A notice prints its sender and addressee in its fixed opening and closing blocks, so a clean notice matter
    // names both sides; the gate blocks a notice that leaves either side empty.
    return suggestedAnnexuresFor(definition.id).length === 0
      ? { ...emptyMatter(), ...noticeParties, ...court, dateValues, ...filedUnder, docAnswers: answers }
      : { ...emptyMatter(), docTypeId: definition.id, fieldValues: { court_fee: 'Rs 5,000' }, ...noticeParties,
        ...court, dateValues, ...filedUnder, docAnswers: answers,
        annexures: [{ id: 'made-up-1', label: 'A-1', description: 'Invented copy of the decision', date: null,
          attached: true, scanned: false, impugned: true }] }
  }

  // Decision (counter-affidavit-respondent): a counter affidavit with no respondent on the register is refused, so a
  // clean one names the respondent it answers for.
  const gateMatter = (definition: DocTypeDefinition): MatterBodyV1 => {
    const m = baseGateMatter(definition)
    // The stay vacation's cause title prints the court, the bench and the case number, and the gate stops the
    // download while they are blank, so a clean one carries them.
    if (definition.id === 'interim_order_application') {
      return { ...m, caseDetails: { court: 'Invented High Court', bench: 'Invented Bench',
        caseNumber: 'Invented No. 1 of 2026' } }
    }
    if (definition.id !== 'counter_affidavit') return m
    return { ...m, parties: [{ id: 'r1', role: 'respondent' as const, order: 1, name: 'Mirel Tandakar',
      aliases: [], description: '' }] }
  }

  for (const id of AFTER_V1) {
    it(`names the required sections of ${id}, not the petition's`, () => {
      const g = gate({ matter: gateMatter(def(id)), documentId: id })
      expect(g.canExport).toBe(true)
      const item = g.items.find((i) => i.id === 'sections_missing')
      expect(item?.status).toBe('warn')
      expect(item?.detail).toEqual(requiredSectionsFor(id))
    })
  }

  it('blocks a document type this build does not know, with a plain message', () => {
    const g = gate({ matter: { ...emptyMatter(), docTypeId: 'future_notice' }, documentId: 'future_notice' })
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toHaveLength(1)
    const blocked = g.blockedBy[0]!
    // Not the generic "something went wrong" text: the panel has a sentence for this.
    const fallback = (messageFor as unknown as (key: string) => string)('no_such_message_key')
    expect(messageFor(blocked)).not.toBe(fallback)
    expect(messageFor(blocked)).toMatch(/^[A-Z].*\.$/)
  })

  it('still refuses the export when the matter names no document type at all', () => {
    // The gate defaults to the petition, which this build knows, so a matter with no type is a v1 petition.
    // A petition prints a cause title, so the clean matter names both sides (decision first-parties) and fills the
    // court and bench lines of its heading.
    const named = { ...emptyMatter(), caseDetails: { court: 'Invented Court', bench: 'Invented Bench' }, parties: [
      { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Invented Petitioner', aliases: [], description: '' },
      { id: 'r1', role: 'respondent' as const, order: 2, name: 'Invented Respondent', aliases: [], description: '' },
    ] }
    expect(gate({ matter: named }).canExport).toBe(true)
  })

  it('holds for every shipped document type, not only the three tried above', () => {
    for (const definition of ALL_DEFINITIONS) {
      const g = gate({ matter: gateMatter(definition), documentId: definition.id })
      expect(g.canExport, definition.id).toBe(true)
      // A clean matter of a type whose sections must be written has all its sections written, so none is reported missing.
      const missing = definition.sections.some((one) => one.blocksWhenEmpty === true)
        || definition.id === 'condonation_application' ? [] : requiredSectionsOf(definition)
      expect(g.items.find((i) => i.id === 'sections_missing')?.detail, definition.id).toEqual(missing)
    }
  })

  it('checks the sworn sections of the document being exported, not only the v1 ones', () => {
    const definition = def('misc_application')
    const matter = filled(definition)
    matter.sections.application_affidavit = sec('application_affidavit',
      [{ id: 'aa-1', text: 'Invented sworn text.', factIds: [], basis: null }])
    const g = gate({ matter, documentId: 'misc_application' })
    const item = g.items.find((i) => i.id === 'sworn_basis')
    expect(item?.status).toBe('block')
    expect(item?.detail).toEqual(['Application', 'Affidavit in support'])
  })
})

describe('a stored body of a document type this build does not know', () => {
  // A body saved by a later build: a type this one has never heard of, its date values and a Hindi draft.
  const stored = {
    ...emptyMatter(), bareFacts: 'Invented bare facts.', docTypeId: 'future_notice',
    dateValues: { notice_date: '2031-05-06' }, draftLanguage: 'hi',
  } as Record<string, unknown>

  it('opens, keeps every field, and loses nothing', () => {
    const r = parseMatterBody(stored)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.matter.docTypeId).toBe('future_notice')
    expect(r.matter.dateValues).toEqual({ notice_date: '2031-05-06' })
    expect(r.matter.draftLanguage).toBe('hi')
    expect(r.matter.bareFacts).toBe('Invented bare facts.')
  })

  it('is refused at the gate, so nothing is written for a layout this build cannot read', () => {
    const r = parseMatterBody(stored)
    if (!r.ok) throw new Error('the stored body did not open')
    const g = gate({ matter: r.matter, documentId: r.matter.docTypeId })
    expect(g.canExport).toBe(false)
    // The type is the fault, not the template: its own item names it.
    expect(g.blockedBy).toContain('doctype_unknown')
    expect(g.blockedBy).not.toContain('template_invalid')
  })

  it('drops a field of the wrong type and keeps the matter', () => {
    for (const bad of [{ docTypeId: 7 }, { docTypeId: '' }, { docTypeId: 'Not A Key' }, { dateValues: 'x' },
      { dateValues: { notice_date: 5 } }, { draftLanguage: 'fr' }, { draftLanguage: null }]) {
      const body = { ...stored, ...bad } as Record<string, unknown>
      const r = parseMatterBody(body)
      expect(r.ok, JSON.stringify(bad)).toBe(true)
      if (!r.ok) continue
      for (const key of Object.keys(bad)) expect(r.matter, JSON.stringify(bad)).not.toHaveProperty(key)
      expect(r.matter.bareFacts).toBe('Invented bare facts.')
    }
  })

  it('leaves a body saved before any of this exactly as it was', () => {
    const body = { ...emptyMatter(), bareFacts: 'Invented bare facts.' } as Record<string, unknown>
    const r = parseMatterBody(body)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    for (const key of ['docTypeId', 'dateValues', 'draftLanguage']) expect(r.matter).not.toHaveProperty(key)
    expect(r.matter).toEqual(body)
  })

  it('drops a date record that carries a prototype name as a key, and opens the matter', () => {
    // Only a parsed document can hold an own __proto__ key; it is data here, never a written property.
    const body = { ...stored, dateValues: JSON.parse('{"__proto__":"x","notice_date":"2031-05-06"}') }
    const r = parseMatterBody(body as Record<string, unknown>)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.matter).not.toHaveProperty('dateValues')
    expect(r.matter.bareFacts).toBe('Invented bare facts.')
    expect(Object.getPrototypeOf(r.matter)).toBe(Object.prototype)
  })

  it('keeps the date values of a document that asks for them, in a matter without a type', () => {
    const r = parseMatterBody({ ...emptyMatter(), docTypeId: 'condonation_application',
      dateValues: { order_date: '2031-05-06', filing_date: '' } })
    if (!r.ok) throw new Error('the body did not open')
    expect(r.matter.dateValues).toEqual({ order_date: '2031-05-06', filing_date: '' })
  })
})

describe('the numerals of a Hindi draft', () => {
  // The template puts a full stop behind the number of a fact.
  const labels = new Map([['f1', 'A-1'], ['f2', '(ii) 12.']])
  const matterWith = (over: Partial<MatterBodyV1>): MatterBodyV1 =>
    ({ ...emptyMatter(), sections: { facts: sec('facts', [para('f1', 'Invented fact.'), para('f2', 'Invented again.')]) }, ...over })
  const labelsOf = (doc: ReturnType<typeof build>): string[] => doc.sections.flatMap((s) => s.blocks)
    .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.label ?? '']))

  it('are Devanagari when the draft is Hindi and chose Devanagari', () => {
    const doc = build({ m: matterWith({ draftLanguage: 'hi', draftNumerals: 'devanagari' }), document: 'petition', labels })
    const text = labelsOf(doc)
    expect(text).toContain('A-१.')
    // A label that holds no digit keeps its letters and its brackets as they were written.
    expect(text).toContain('(ii) १२..')
  })

  it('are Latin for a Hindi draft that chose Latin: the language alone no longer decides', () => {
    // The shipped Hindi settings file asks for Latin numerals, so this is the ordinary Hindi draft.
    const latin = build({ m: matterWith({ draftLanguage: 'hi', draftNumerals: 'latin' }), document: 'petition', labels })
    expect(labelsOf(latin)).toContain('A-1.')
    // A Hindi draft made before the choice was stored names no numerals: the digits the labels hold, as before.
    const unnamed = build({ m: matterWith({ draftLanguage: 'hi' }), document: 'petition', labels })
    expect(labelsOf(unnamed)).toContain('A-1.')
    expect(labelsOf(unnamed)).not.toContain('A-१.')
  })

  it('change only the ASCII digits: a Devanagari or an Arabic-Indic digit is already what it is', () => {
    const mixed = new Map([['f1', '१२ and 4'], ['f2', '٣ 5']])
    const doc = build({ m: matterWith({ draftLanguage: 'hi', draftNumerals: 'devanagari' }), document: 'petition', labels: mixed })
    const out = labelsOf(doc)
    expect(out).toContain('१२ and ४.')
    expect(out).toContain('٣ ५.')
  })

  it('are Latin when the matter names no language, as every version 1 matter does', () => {
    const doc = build({ m: matterWith({}), document: 'petition', labels })
    const out = doc.sections.flatMap((s) => s.blocks)
      .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.label ?? '']))
    expect(out).toContain('A-1.')
    expect(out).toContain('(ii) 12..')
  })

  it('are Latin when the draft language is English', () => {
    const doc = build({ m: matterWith({ draftLanguage: 'en' }), document: 'petition', labels })
    const out = doc.sections.flatMap((s) => s.blocks)
      .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b.label ?? '']))
    expect(out).toContain('A-1.')
  })

  it('reach a reference in the text too, so a Hindi file names its paragraphs the same way twice', () => {
    const d = fakeDeps()
    build({ m: matterWith({ draftLanguage: 'hi', draftNumerals: 'devanagari' }), document: 'petition', d, labels })
    const seen = d.refs.mock.calls.map((call) => call[1].get('f1'))
    expect(seen).toContain('A-१')
  })
})

describe('an annexure row is read by the gate exactly when the file prints it', () => {
  for (const definition of ALL_DEFINITIONS) {
    it(`holds for ${definition.id}`, () => {
      // An appeal lists only its impugned order or decree (review r21), so its annexure is described as one.
      const suggested = suggestedAnnexuresFor(definition.id)[0]?.description
      const description = suggested === undefined ? 'Copy of order, see (2031) 4 ZQX 912' : `${suggested}, see (2031) 4 ZQX 912`
      const m: MatterBodyV1 = { ...filled(definition), annexures: [{ id: 'x-probe', label: 'Made-up 1', description,
        date: null, attached: true, scanned: false }] }
      const printed = JSON.stringify(build({ m, document: definition.id }).sections).includes(description)
      const warned = build({ m, document: definition.id }).warnings.some((w) => w.code === 'annexures_not_listed')
      expect(warned).toBe(!printed && definition.parent === null)
      const read = gate({ matter: m, documentId: definition.id }).items.find((item) => item.id === 'citations')?.detail ?? []
      expect(read.some((place) => place.startsWith('Annexure list'))).toBe(printed)
    })
  }
})
