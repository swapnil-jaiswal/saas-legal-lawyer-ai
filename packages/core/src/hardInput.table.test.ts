// Hard but honest input typed into every free-text field of every paper, as a new draft (paperLayout 2), English
// and Hindi. Script-like: for each paper, field and invented input it builds the paper and its Word XML and
// checks the text comes out once where it belongs, spaces or a zero-width mark alone count as empty, an ordinary
// answer that says nil, none or no is not empty, save and reopen changes nothing, and the Word XML is well-formed.
// Every name, address, court, figure and date here is invented for the test.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { paragraphLabels } from './paragraphLabels'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { exportGate } from './exportGate'
import { languageSettingsFor } from './draftLanguage'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter, parseMatterBody } from './matterOps'
import { hasDraftText } from './visibleText'
import { cleanPastedText } from './pastedText'
import { neededCaseDetailsFor } from './neededCaseDetails'
import { ALL_DEFINITIONS } from './doctypes'
import { buildDocxParts } from '../../../apps/web/src/export/docxXml'
import type { ExportGateInput } from './export'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { DocTypeDefinition } from './doctype'
import type { InterviewKey, MatterBodyV1, Paragraph, SectionDraft } from './matter'
import type { PartValues } from './export'

const NOW = '2030-01-10T10:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' })
const sec = (sectionId: string, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }],
})
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case No. 1', deponent: 'Deponent Quill' }
const INTERVIEW_KEYS: readonly InterviewKey[] = [
  'territorial_jurisdiction', 'maintainability_alternative_remedy', 'delay', 'earlier_proceedings',
  'necessary_parties', 'urgency', 'deponent_authority', 'filed_under', 'appeal_late',
]

// Allowed change: trimmed ends, joined runs of space, pasted signs folded (cleanPastedText).
const fold = (text: string): string => cleanPastedText(text).replace(/\s+/gu, ' ').trim()

const ZW = '\u200B'
const LONG_ADDRESS = 'Quillfeather Street '.repeat(30).trim().slice(0, 300)

interface HardInput { readonly id: string; readonly text: string; readonly lang?: 'en' | 'hi'
  readonly ordinary?: boolean; readonly amountOrDate?: boolean }
const INPUTS: readonly HardInput[] = [
  { id: 'apostrophe-hyphen', text: "O'Neill-D'Souza" },
  { id: 'initial-dot', text: 'R. Vaidyanathan' },
  { id: 'all-caps', text: 'MIRA QUILLFEATHER' },
  { id: 'devanagari-in-english', text: '\u0930\u093E\u092E \u0915\u0941\u092E\u093E\u0930 \u0936\u0930\u094D\u092E\u093E', lang: 'en' },
  { id: 'latin-in-hindi', text: 'Zorvan Quillfeather', lang: 'hi' },
  { id: 'two-spaces-break', text: 'Two  Spaces\nBreak' },
  { id: 'lead-trail', text: '  Lead and trail  ' },
  { id: 'symbols', text: 'A & B "quoted" <tag> / slash' },
  { id: 'long-address-300', text: LONG_ADDRESS },
  { id: 'deponent-court-no-nil', text: 'The deponent states the court has no record; nil, none and not applicable', ordinary: true },
  { id: 'nil-alone', text: 'nil', ordinary: true },
  { id: 'none-alone', text: 'none', ordinary: true },
  { id: 'no-alone', text: 'no', ordinary: true },
  { id: 'starts-number', text: '42 flats were listed' },
  { id: 'starts-bracket', text: '(a) the first point' },
  { id: 'rs-amount', text: 'Rs. 5,000/- paid', amountOrDate: true },
  { id: 'lakh-amount', text: '1,00,000 rupees claimed', amountOrDate: true },
  { id: 'date-slash', text: 'on 5/4/2031 the notice', amountOrDate: true },
  { id: 'date-words', text: 'on 5th April 2031 the notice', amountOrDate: true },
  { id: 'zero-width-alone', text: ZW },
  { id: 'spaces-alone', text: '   ' },
]

interface Target {
  readonly table: string
  readonly field: string
  readonly set: (m: MatterBodyV1, value: string) => void
  readonly get: (m: MatterBodyV1) => string
  // Label the check must name when the field holds nothing visible; null: the check does not name this field.
  readonly emptyKind: 'detail' | 'side-petitioner' | 'side-respondent' | 'question' | 'section' | 'none'
  readonly detailField?: string
  readonly questionKey?: string
  readonly sectionKey?: string
}

function targetsFor(def: DocTypeDefinition): Target[] {
  const t: Target[] = []
  const detail = (field: 'court' | 'bench' | 'caseNumber' | 'place'): Target => ({
    table: 'case detail', field, emptyKind: 'detail', detailField: field,
    set: (m, v) => { m.caseDetails = { ...(m.caseDetails ?? {}), [field]: v } },
    get: (m) => m.caseDetails?.[field] ?? '',
  })
  t.push({
    table: 'party', field: 'petitioner name', emptyKind: 'side-petitioner',
    set: (m, v) => { m.parties[0]!.name = v }, get: (m) => m.parties[0]!.name,
  }, {
    table: 'party', field: 'respondent name', emptyKind: 'side-respondent',
    set: (m, v) => { m.parties[1]!.name = v }, get: (m) => m.parties[1]!.name,
  }, {
    table: 'party', field: 'deponent name', emptyKind: 'detail', detailField: 'deponent',
    set: (m, v) => { m.parties[2]!.name = v; m.caseDetails = { ...(m.caseDetails ?? {}), deponent: v } },
    get: (m) => m.parties[2]!.name,
  }, {
    table: 'party', field: 'petitioner address', emptyKind: 'none',
    set: (m, v) => { m.parties[0]!.address = v }, get: (m) => m.parties[0]!.address ?? '',
  }, {
    table: 'party', field: 'petitioner description', emptyKind: 'none',
    set: (m, v) => { m.parties[0]!.description = v }, get: (m) => m.parties[0]!.description,
  }, {
    table: 'party', field: 'deponent parentage', emptyKind: 'none',
    set: (m, v) => { m.parties[2]!.parentage = v }, get: (m) => m.parties[2]!.parentage ?? '',
  }, {
    table: 'party', field: 'deponent age', emptyKind: 'none',
    set: (m, v) => { m.parties[2]!.age = v }, get: (m) => m.parties[2]!.age ?? '',
  }, {
    table: 'party', field: 'deponent address', emptyKind: 'none',
    set: (m, v) => { m.parties[2]!.address = v }, get: (m) => m.parties[2]!.address ?? '',
  })
  for (const field of ['court', 'bench', 'caseNumber', 'place'] as const) t.push(detail(field))
  for (const q of def.questions) {
    if (q.kind === 'yes_no') continue
    t.push({
      table: 'document question', field: q.key, emptyKind: 'question', questionKey: q.key,
      set: (m, v) => { m.docAnswers = { ...(m.docAnswers ?? {}), [q.key]: v } },
      get: (m) => { const a = m.docAnswers?.[q.key]; return typeof a === 'string' ? a : '' },
    })
  }
  for (const key of INTERVIEW_KEYS) {
    t.push({
      table: 'interview answer', field: key, emptyKind: 'none',
      set: (m, v) => { const a = m.interview.find((one) => one.key === key); if (a !== undefined) a.answer = v },
      get: (m) => m.interview.find((one) => one.key === key)?.answer ?? '',
    })
  }
  for (const s of def.sections) {
    if (s.source !== 'model') continue
    t.push({
      table: 'paragraph', field: s.key, emptyKind: s.required === true ? 'section' : 'none', sectionKey: s.key,
      set: (m, v) => { const p = m.sections[s.key as keyof MatterBodyV1['sections']]?.revisions[0]?.paragraphs[0]
        if (p !== undefined) p.text = v },
      get: (m) => m.sections[s.key as keyof MatterBodyV1['sections']]?.revisions[0]?.paragraphs[0]?.text ?? '',
    })
  }
  t.push({
    table: 'fact', field: 'facts[0]', emptyKind: 'none',
    set: (m, v) => { m.facts[0]!.text = v }, get: (m) => m.facts[0]!.text,
  }, {
    table: 'annexure', field: 'description', emptyKind: 'none',
    set: (m, v) => { m.annexures[0]!.description = v }, get: (m) => m.annexures[0]!.description,
  })
  return t
}

function baseMatter(def: DocTypeDefinition, lang: 'en' | 'hi'): MatterBodyV1 {
  const sections: Record<string, SectionDraft> = {}
  for (const s of def.sections) {
    if (s.source === 'model') sections[s.key] = sec(s.key, [para(`${s.key}-1`, `Invented ${s.key} text.`)])
  }
  const docAnswers: Record<string, string | boolean> = {}
  for (const q of def.questions) docAnswers[q.key] = q.kind === 'yes_no' ? true : `Invented ${q.key} answer`
  const dateValues: Record<string, string> = {}
  for (const field of def.dateFields) dateValues[field.key] = '2030-01-10'
  const base = emptyMatter()
  return {
    ...base, paperLayout: 2, entryMode: 'full_form', docTypeId: def.id, draftLanguage: lang,
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Petitioner Quill', address: 'Invented address one.',
        aliases: [], description: 'Invented description one.' },
      { id: 'r1', role: 'respondent', order: 2, name: 'Respondent Vale', address: 'Invented address two.',
        aliases: [], description: 'Invented description two.' },
      { id: 'd1', role: 'deponent', order: 3, name: 'Deponent Quill', address: 'Invented address three.',
        aliases: [], description: '', parentage: 'son of Invented Father', age: '40' },
    ],
    facts: [{ id: 'fact-1', text: 'Invented fact one.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: NOW }],
    sections: sections as MatterBodyV1['sections'],
    docAnswers: docAnswers as MatterBodyV1['docAnswers'],
    interview: INTERVIEW_KEYS.map((key) => ({ key,
      answer: key === 'filed_under' ? '' : `Invented interview ${key} answer.`, notApplicable: false, answeredAt: NOW })),
    dateValues,
    fieldValues: def.family === 'appeal' ? { court_fee: 'Rs 5,000' } : {},
    earlierProceedingRefs: ['Invented earlier case No. 3'],
    annexures: [{ id: 'an-1', label: 'A-1', description: 'Invented annexure title.', date: null, attached: true, scanned: false }],
    caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Case No. 1',
      advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'petitioner', deponent: 'Deponent Quill',
      place: 'Invented Town', date: '2030-01-10', applicationNumber: 'Invented App No. 1', earlierPetition: 'none_filed' },
  } as MatterBodyV1
}

const build = (m: MatterBodyV1, docId: DocTypeDefinition['id'], t: CourtTemplateV1): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document: docId, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels: paragraphLabels(m, docId, t.numbering), values: VALUES, now: NOW,
    newId: () => `id-${++n}`, hindiLines: m.draftLanguage === 'hi',
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}

const textOf = (b: DocBlock): string[] => {
  if (b.kind === 'pageBreak') return []
  if (b.kind === 'table') return b.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))
  return [b.runs.map((run) => run.text).join('')]
}
const printed = (doc: CaseDocument): string =>
  doc.sections.flatMap((section) => section.blocks.flatMap(textOf)).join('\n')

const gateOf = (m: MatterBodyV1, docId: DocTypeDefinition['id'], t: CourtTemplateV1) => exportGate({
  matter: m, documentId: docId, template: t, unconfirmed: [],
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
  importPending: false, defects: [],
} as ExportGateInput)
const gateItem = (g: ReturnType<typeof gateOf>, id: string) => g.items.find((one) => one.id === id)

const decodeXml = (s: string): string => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&')

const xmlText = (xml: string): string => {
  let out = ''
  const re = /<w:t[^>]*>([^<]*)<\/w:t>|<w:(?:br|tab)\s*\/>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) !== null) out += m[1] !== undefined ? decodeXml(m[1]) : (m[0].startsWith('<w:br') ? '\n' : '\t')
  return out
}

// A small strict reader: every tag closed in order, no stray '<', no bare '&', no forbidden control character.
function xmlProblems(xml: string): string[] {
  const problems: string[] = []
  // eslint-disable-next-line no-control-regex -- XML 1.0 forbids these control characters
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(xml)) problems.push('control character')
  if (!xml.startsWith('<?xml')) problems.push('no xml declaration')
  const body = xml.replace(/^<\?xml[^>]*\?>/, '')
  const tag = /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[^<>]*?)?)(\/?)>/g
  const stack: string[] = []
  let at = 0
  let m: RegExpExecArray | null
  while ((m = tag.exec(body)) !== null) {
    const between = body.slice(at, m.index)
    if (between.includes('<')) problems.push('stray <')
    if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/u.test(between)) problems.push('bare &')
    at = tag.lastIndex
    const closing = m[1]
    const name = m[2] ?? ''
    const selfClose = m[4] === '/'
    if (closing === '/') {
      const open = stack.pop()
      if (open !== name) problems.push(`tag mismatch ${String(open)} / ${name}`)
    } else if (!selfClose) stack.push(name)
  }
  const rest = body.slice(at)
  if (rest.includes('<')) problems.push('stray < at end')
  if (stack.length > 0) problems.push(`unclosed ${stack.join(',')}`)
  return problems
}

const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`
  }
  return JSON.stringify(v) ?? 'undefined'
}
const isEqual = (a: unknown, b: unknown): boolean => stable(a) === stable(b)

const SIDE_WORDS = ['petitioner', 'respondent', 'applicant', 'appellant', 'opposite party', 'plaintiff', 'defendant',
  'accused', 'complainant', 'sender', 'addressee', 'non-applicant']

const questions = ALL_DEFINITIONS
const results = new Map<string, string>()
let cases = 0
let printedCases = 0

function record(key: string, message: string): void {
  if (!results.has(key)) results.set(key, message)
  else if (!results.get(key)!.includes(message)) results.set(key, `${results.get(key)!}; ${message}`)
}

for (const def of questions) {
  const targets = targetsFor(def)
  for (const lang of ['en', 'hi'] as const) {
    const base = baseMatter(def, lang)
    const t = template()
    const baseDoc = build(base, def.id, t)
    const baseNorm = fold(printed(baseDoc))
    for (const target of targets) {
      const baseValue = target.get(base)
      const baseFold = fold(baseValue)
      const printsBase = baseFold !== '' && baseNorm.includes(baseFold)
      for (const input of INPUTS) {
        if (input.lang !== undefined && input.lang !== lang) continue
        const where = `${target.table}|${def.id}|${lang}|${target.field}|${input.id}`
        cases += 1
        if (printsBase) printedCases += 1
        const m = structuredClone(base) as MatterBodyV1
        target.set(m, input.text)
        const expected = fold(input.text)
        try {
          const doc = build(m, def.id, t)
          const p = fold(printed(doc))
          if (expected === '') {
            // Only spaces or a zero-width mark: counts as empty and the check names the field where it names it.
            if (target.emptyKind !== 'none') {
              const g = gateOf(m, def.id, t)
              const details = [
                ...(gateItem(g, 'details_missing')?.detail ?? []),
                ...(gateItem(g, 'required_answer_missing')?.detail ?? []),
                ...(gateItem(g, 'filed_under_missing')?.detail ?? []),
              ]
              const missingSections = gateItem(g, 'sections_missing')?.detail ?? []
              let named = false
              if (target.emptyKind === 'detail') {
                const label = neededCaseDetailsFor(def.id, m).find((one) => one.field === target.detailField)?.label
                if (label === undefined) continue
                // A replication's signature prints its named plaintiff as the deponent, so the blank is filled.
                if (target.detailField === 'deponent' && def.id === 'replication') continue
                named = details.some((d) => d.includes(label))
              } else if (target.emptyKind === 'question') {
                const q = def.questions.find((one) => one.key === target.questionKey)
                const mustAnswer = q !== undefined && (q.required === true || q.requiredInNewDraftsOnly === true)
                if (!mustAnswer) continue
                named = q !== undefined && details.some((d) => d.includes(q.label) || q.label.toLowerCase().includes(d.toLowerCase()))
              } else if (target.emptyKind === 'section') {
                const s = def.sections.find((one) => one.key === target.sectionKey)
                if (s === undefined || s.required !== true) continue
                const verificationDetail = gateItem(g, 'verification_missing')?.detail ?? []
                named = missingSections.some((d) => d === s.title || d === s.key)
                  || verificationDetail.some((d) => d.toLowerCase().includes(s.title.toLowerCase()) || d.includes('Verification is empty'))
              } else {
                named = gateItem(g, 'details_missing')?.detail.some((d) => SIDE_WORDS.some((w) => d.toLowerCase().includes(w))) ?? false
              }
              if (!named) record(`${where}|empty-not-named`, `gate did not name ${target.field} holding only ${input.id}`)
            }
            continue
          }
          if (input.ordinary && !hasDraftText(m, input.text)) {
            record(`${where}|ordinary-as-empty`, `${target.field} holding "${input.text}" read as empty`)
          }
          if (printsBase) {
            if (!p.includes(expected)) record(`${where}|missing`, `printed text lacks "${expected}"`)
            if (!input.ordinary && (p.includes(`${expected} ${expected}`) || p.includes(`${expected}${expected}`))) {
              record(`${where}|doubled`, `printed text doubles "${expected}"`)
            }
            if (!p.includes('{{') && (p.includes('undefined') || p.includes('[object'))) record(`${where}|token`, 'error token printed')
          }
          // Save and reopen through the same readers: nothing changes, the layout mark stays.
          const parsed = parseMatterBody(JSON.parse(JSON.stringify(m)) as Record<string, unknown>)
          if (!parsed.ok) record(`${where}|roundtrip`, `save and reopen refused: ${parsed.errors.join(', ')}`)
          else {
            if (!isEqual(parsed.matter, JSON.parse(JSON.stringify(m)))) record(`${where}|roundtrip`, 'save and reopen changed the saved body')
            if (parsed.matter.paperLayout !== 2) record(`${where}|roundtrip`, 'save and reopen lost the new layout mark')
          }
        } catch (error) {
          record(`${where}|throw`, `threw: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
    }
  }
  // Word XML: every input at once in every field of the paper, English and Hindi, must give well-formed XML.
  for (const lang of ['en', 'hi'] as const) {
    const t = template()
    for (const input of INPUTS) {
      if (input.lang !== undefined && input.lang !== lang) continue
      const m = baseMatter(def, lang)
      for (const target of targets) target.set(m, input.text)
      try {
        const doc = build(m, def.id, t)
        const parts = buildDocxParts(doc, t, languageSettingsFor(m))
        const xml = parts.get('word/document.xml') as string | undefined
        if (typeof xml !== 'string') { record(`xml|${def.id}|${lang}|${input.id}|missing`, 'no document.xml'); continue }
        const problems = xmlProblems(xml)
        if (problems.length > 0) record(`xml|${def.id}|${lang}|${input.id}|malformed`, problems.join('; '))
        const expected = fold(input.text)
        if (expected !== '' && !input.ordinary && !fold(xmlText(xml)).includes(expected)) {
          record(`xml|${def.id}|${lang}|${input.id}|missing`, `Word XML lacks "${expected}"`)
        }
      } catch (error) {
        record(`xml|${def.id}|${lang}|${input.id}|throw`, `threw: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
}

// Known failing cases at this commit, with the reason. A key is matched exactly or as a prefix ending in '*'.
const KNOWN: readonly { readonly match: string; readonly reason: string }[] = []

describe('hard input in every free-text field of every paper', () => {
  it('prints each field as expected, or matches the known list with its reason', () => {
    const keys = [...results.keys()].sort()
    const unlisted = keys.filter((key) => !KNOWN.some((k) => k.match === key || (k.match.endsWith('*') && key.startsWith(k.match.slice(0, -1)))))
    if (unlisted.length > 0) console.log(`HARD-INPUT findings (${String(unlisted.length)}) of ${String(cases)} cases, ${String(printedCases)} checked for printing:\n` + unlisted.map((k) => `${k} :: ${results.get(k)}`).join('\n'))
    expect(unlisted).toEqual([])
  })
})
