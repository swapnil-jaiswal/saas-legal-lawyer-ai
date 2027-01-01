// Review2-core findings 1-5 and 9: printedTexts returns exactly what buildDocument prints, a paragraph reference in a
// heading is a marker that blocks, and a date before the year 1000 keeps its stored year, month and numerals.
import { withChequeDemandConfirmed } from './chequeSum'
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { exportGate } from './exportGate'
import { formatPaperDate } from './paperChoices'
import { holdsWrittenDate, printedTexts } from './printedTexts'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { ALL_DEFINITIONS } from './doctypes'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import { partySideReport } from './partySides'
import type { ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { DocTypeDefinition } from './doctype'
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionDraft } from './matter'

const AT = '2099-01-01T00:00:00.000Z'
const PLACE = '{ court }'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string, basis: Basis | null = 'records'): Paragraph =>
  ({ id, text, factIds: [], basis })
const sec = (sectionId: string, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs, instruction: null, model: null, promptVersion: null }],
})

type Variant = 'parties' | 'no-parties' | 'invisible'

const matterFor = (definition: DocTypeDefinition, variant: Variant = 'parties'): MatterBodyV1 => {
  const sections: Record<string, SectionDraft> = {}
  for (const section of definition.sections) {
    if (section.source !== 'model') continue
    const text = variant === 'invisible' ? '\u200B' : `Invented ${section.key} text.`
    // A cheque notice waits until the advocate has compared its demand (chequeSum.test.ts): confirmed at the gate below.
    const words = definition.id === 'notice_ni_138' && variant !== 'invisible'
      ? 'You are hereby called upon to pay Rs. 5,000 within 15 days of receipt of this notice.' : text
    sections[section.key] = sec(section.key, [para(`${section.key}-1`, words, 'records')])
  }
  const docAnswers: Record<string, string | boolean> = {}
  for (const q of definition.questions) {
    if (q.required === true) docAnswers[q.key] = q.kind === 'yes_no' ? true : q.key === 'cheque_amount' ? '5,000' : `Invented ${q.label}`
  }
  if (definition.causeTitleQuestions !== undefined) {
    docAnswers[definition.causeTitleQuestions.court] = 'In the Court of the Civil Judge, Lucknow'
    docAnswers[definition.causeTitleQuestions.suitNumber] = 'Invented Suit No. 17 of 2031'
  }
  if (definition.id === 'injunction_application') {
    docAnswers.filed_under = 'Order XXXIX Rules 1 and 2 read with Section 151'
    docAnswers.ex_parte_ad_interim = false
  }
  const dateValues: Record<string, string> = {}
  for (const field of definition.dateFields) dateValues[field.key] = '2030-01-10'
  const parties = variant === 'no-parties' ? [] : [
    { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Zorvan Quillfeather', address: 'Invented Address One',
      age: '40', parentage: 'son of Invented Father', aliases: [], description: 'Invented description one.' },
    { id: 'r1', role: 'respondent' as const, order: 2, name: 'Mirel Tandakar', address: 'Invented Address Two',
      aliases: [], description: 'Invented description two.' },
    // The deponent's particulars the sworn opening line prints, so this fixture does not count as a blank opening.
    { id: 'd1', role: 'deponent' as const, order: 3, name: 'Zorvan Quillfeather', age: '40',
      parentage: 'son of Invented Father', address: 'Invented Address One', aliases: [], description: '' },
  ]
  return {
    ...emptyMatter(), paperLayout: 2,
    docTypeId: definition.id,
    parties,
    sections: sections as MatterBodyV1['sections'],
    docAnswers: docAnswers as MatterBodyV1['docAnswers'],
    interview: [
      { key: 'filed_under', answer: 'Section 1 of the Invented Act', notApplicable: false, answeredAt: AT },
      { key: 'maintainability_alternative_remedy', answer: 'An invented alternative remedy answer.',
        notApplicable: false, answeredAt: AT },
      { key: 'earlier_proceedings', answer: 'Invented earlier proceeding answer.',
        notApplicable: false, answeredAt: AT },
    ],
    fieldValues: definition.family === 'appeal' ? { court_fee: 'Rs 5,000' } : {},
    dateValues,
    earlierProceedingRefs: ['Invented earlier case No. 3'],
    caseDetails: {
      court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented No. 1',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner',
      deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: '2030-01-10',
      earlierPetition: 'filed',
    },
    annexures: definition.family === 'appeal'
      ? [{ id: 'an-1', label: 'A-1', description: 'Invented impugned order', date: null, attached: true,
        scanned: false, impugned: true }]
      : [],
  } as MatterBodyV1
}

const build = (m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, document, template.numbering), values: {
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2030-01-10', caseNumber: 'Invented No. 1', deponent: 'Zorvan Quillfeather',
    }, now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const textOf = (b: DocBlock): string[] => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') {
    return b.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))
  }
  return [b.runs.map((run) => run.text).join('')]
}
const builtTexts = (doc: CaseDocument): string[] =>
  doc.sections.flatMap((section) => section.blocks.flatMap(textOf))

const gateOf = (m: MatterBodyV1, document: DocumentId, template: CourtTemplateV1) => exportGate({
  matter: m, documentId: document, template, unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [],
} as ExportGateInput)
const item = (g: ReturnType<typeof gateOf>, id: string) => g.items.find((one) => one.id === id)

const definitions = ALL_DEFINITIONS
const variants: readonly Variant[] = ['parties', 'no-parties', 'invisible']

describe('printedTexts returns exactly the texts the builder prints', () => {
  it('reads a placeholder in every template heading and the index title exactly when it prints', () => {
    for (const definition of definitions) {
      for (const variant of variants) {
        const base = matterFor(definition, variant)
        const headings: { label: string; apply: (t: CourtTemplateV1) => void }[] = [
          { label: 'index title', apply: (t) => { t.index.title = `${PLACE} INDEX` } },
          { label: 'list of dates title', apply: (t) => { t.listOfDates.title = `${PLACE} DATES` } },
        ]
        const sectionKeys = Object.keys(tpl().sectionTitles) as (keyof CourtTemplateV1['sectionTitles'])[]
        for (const key of sectionKeys) {
          headings.push({ label: `sectionTitles.${String(key)}`, apply: (t) => {
            t.sectionTitles = { ...t.sectionTitles, [key]: `${PLACE} ${String(t.sectionTitles[key] ?? key)}` }
          } })
        }
        const partKeys = Object.keys(tpl().parts) as (keyof CourtTemplateV1['parts'])[]
        for (const key of partKeys) {
          headings.push({ label: `parts.${String(key)}.heading`, apply: (t) => {
            const spec = t.parts[key]
            if (spec !== undefined) t.parts = { ...t.parts, [key]: { ...spec, heading: `${PLACE} ${String(key)}` } }
          } })
        }
        for (const heading of headings) {
          const template = tpl()
          heading.apply(template)
          const built = builtTexts(build(base, definition.id, template))
          const prints = built.some((text) => text.includes(PLACE))
          const printed = printedTexts(base, definition.id, template)
          const read = printed.some((one) => one.text.includes(PLACE))
          const gate = gateOf(withChequeDemandConfirmed(base, true), definition.id, template)
          const placeholders = item(gate, 'placeholder_left')
          const where = `${definition.id} ${variant} ${heading.label}`
          expect(read, `${where}: printedTexts must read it exactly when it prints (prints=${String(prints)})`).toBe(prints)
          expect(placeholders?.status, `${where}: placeholder_left`).toBe(prints ? 'block' : 'pass')
          // A counter affidavit with no party on the register has no respondent to name, so the download is blocked
          // on purpose whatever the heading holds (exportGate's details_missing rule); every other file exports
          // exactly when its heading placeholder does not print it.
          const noCounterRespondent = definition.id === 'counter_affidavit' && variant === 'no-parties'
          if (variant !== 'invisible') {
            // With no party register the gate blocks the missing first or second party (party_side_missing, e7ef79ae),
            // or for a notice the missing sender and addressee details: neither is the heading. A counter affidavit
            // with no printed respondent is blocked too.
            const missingParties = variant === 'no-parties'
              && (definition.family === 'notice' || partySideReport(base, definition).missing.length > 0)
            expect(gate.canExport, `${where}: canExport`).toBe(!prints && !missingParties && !noCounterRespondent)
          }
        }
      }
    }
  }, 60000)

  it('reads each party address and description exactly when the memo of parties prints it', () => {
    for (const definition of definitions) {
      for (const field of ['address', 'description'] as const) {
        for (const at of [0, 1]) {
          const base = matterFor(definition, 'parties')
          const party = base.parties[at]
          if (party === undefined) continue
          base.parties = base.parties.map((one, index) => (index === at ? { ...one, [field]: PLACE } : one))
          const template = tpl()
          const built = builtTexts(build(base, definition.id, template))
          const prints = built.some((text) => text.includes(PLACE))
          const printed = printedTexts(base, definition.id, template)
          const read = printed.some((one) => one.text.includes(PLACE))
          const gate = gateOf(withChequeDemandConfirmed(base, true), definition.id, template)
          const where = `${definition.id} party ${String(at)} ${field}`
          expect(read, `${where}: printedTexts must read it exactly when it prints (prints=${String(prints)})`).toBe(prints)
          expect(item(gate, 'placeholder_left')?.status, where).toBe(prints ? 'block' : 'pass')
          expect(gate.canExport, `${where}: canExport`).toBe(!prints)
        }
      }
    }
  }, 30000)

  it('reads the title heading of a type that prints its own title', () => {
    for (const definition of definitions.filter((one) => one.titleHeading === true)) {
      const m = matterFor(definition)
      const printed = printedTexts(m, definition.id, tpl())
      expect(printed.some((one) => one.text === definition.title), definition.id).toBe(true)
    }
  })

  it('reads a party name of a notice when it prints and blocks the placeholder in it', () => {
    const notice = definitions.find((one) => one.id === 'notice_tpa_106')
    if (notice === undefined) throw new Error('notice definition missing')
    const m = matterFor(notice)
    m.parties = m.parties.map((one, index) => (index === 0 ? { ...one, name: 'Sender { name }' } : one))
    const template = tpl()
    expect(builtTexts(build(m, 'notice_tpa_106', template)).some((text) => text.includes('{ name }'))).toBe(true)
    expect(printedTexts(m, 'notice_tpa_106', template).some((one) => one.text.includes('{ name }'))).toBe(true)
    expect(item(gateOf(m, 'notice_tpa_106', template), 'placeholder_left')?.status).toBe('block')
  })

  it('does not read the memo heading when no party is named, and does not block on it', () => {
    const petition = definitions.find((one) => one.id === 'petition')
    if (petition === undefined) throw new Error('petition definition missing')
    const m = matterFor(petition, 'no-parties')
    const template = tpl()
    template.parts = { ...template.parts, memoOfParties: { ...template.parts.memoOfParties, heading: `${PLACE} MEMO` } }
    expect(builtTexts(build(m, 'petition', template)).some((text) => text.includes(PLACE))).toBe(false)
    expect(printedTexts(m, 'petition', template).some((one) => one.text.includes(PLACE))).toBe(false)
    expect(item(gateOf(m, 'petition', template), 'placeholder_left')?.status).toBe('pass')
  })
})

describe('a paragraph reference in a heading is a marker that blocks', () => {
  it('reports a heading holding a paragraph reference as a marker while the paragraph exists', () => {
    const template = tpl()
    template.sectionTitles = { ...template.sectionTitles, facts: '{{para:facts-1}} FACTS' }
    const base = matterFor(definitions.find((one) => one.id === 'petition') ?? definitions[0]!)
    base.sections = { ...base.sections, facts: sec('facts', [para('facts-1', 'Invented fact.', 'records')]) } as MatterBodyV1['sections']
    expect(builtTexts(build(base, 'petition', template))).toContain('{{para:facts-1}} FACTS')
    const printed = printedTexts(base, 'petition', template)
    expect(printed.some((one) => one.text === '{{para:facts-1}} FACTS')).toBe(true)
    const gate = gateOf(base, 'petition', template)
    expect(item(gate, 'placeholder_left')?.status).toBe('block')
    expect(item(gate, 'refs_missing')?.status).toBe('pass')
    expect(gate.canExport).toBe(false)
  })
})

describe('a date before the year 1000 keeps its stored form', () => {
  it('keeps the Hindi month, Devanagari digits and the stored four-digit year', () => {
    expect(formatPaperDate('0050-01-01', 'dmy_words', 'hi', 'devanagari')).toBe('१ जनवरी ००५०')
    expect(formatPaperDate('0050-01-01', 'dmy_dot', 'hi', 'devanagari')).toBe('०१.०१.००५०')
    expect(formatPaperDate('0050-01-01', 'dmy_slash', 'hi', 'devanagari')).toBe('०१/०१/००५०')
    for (const style of ['dmy_dot', 'dmy_words', 'dmy_slash'] as const) {
      const written = formatPaperDate('0050-01-01', style, 'hi', 'devanagari')
      expect(holdsWrittenDate(written, '0050-01-01' as never), `${style}: ${written}`).toBe(true)
    }
  })
})
