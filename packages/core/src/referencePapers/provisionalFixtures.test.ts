// Provisional sample fixtures for plan items P0 and P9: a made-up public order read by the reading flow and a made-up
// reference paper (the optional second paper of a review). Every name, date and fact here is invented. The samples
// carry no real case data, no real citation and no address except advocate@example.com.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildMaskMap, type MaskMap } from '../masking'
import type { ReadDocument } from '../reading/contract'
import { maskDocument } from '../reading/docMask'
import { documentFromParagraphs, unreadRefs } from '../reading/pageText'
import { checkPoints, parseReadingOutput } from '../reading/readingResult'
import { addPaper, paperFromDocument } from './paperList'
import { coverageOf } from './paperCoverage'

interface SampleEntry { id: string; planItem: string; file: string; name: string; source: 'text'; provisional: boolean }
interface Manifest { provisional: boolean; note: string; samples: SampleEntry[] }

const SAMPLES = join(dirname(fileURLToPath(new URL(import.meta.url))), '..', '..', '..', '..', 'samples', 'reference-papers')
const manifest = (): Manifest => JSON.parse(readFileSync(join(SAMPLES, 'manifest.json'), 'utf8')) as Manifest
const entry = (planItem: string): SampleEntry => {
  const found = manifest().samples.find((sample) => sample.planItem === planItem)
  if (found === undefined) throw new Error(`no sample for ${planItem}`)
  return found
}
/** The sample's paragraphs, as the text reader gives them: blank lines split paragraphs. */
const paragraphsOf = (sample: SampleEntry): string[] =>
  readFileSync(join(SAMPLES, sample.file), 'utf8').split(/\r?\n[ \t]*\r?\n/).map((part) => part.trim())
    .filter((part) => part !== '')
const docOf = (sample: SampleEntry): ReadDocument => documentFromParagraphs(sample.name, sample.source, paragraphsOf(sample))

const NAMES = ['Zorvan Quillfeather', 'Mirel Tandakar', 'Mirelda Thornbrook']
const map = buildMaskMap(NAMES)

// A reporter abbreviation, with the optional full stops and spaces that common forms use.
const REPORTER = String.raw`(?:A\.?\s?I\.?\s?R\.?|S\.?\s?C\.?\s?R\.?|S\.?\s?C\.?\s?C\.?|Cr\.?\s?L\.?\s?J\.?|Cri\.?\s?L\.?\s?J\.?|Cr\s+LJ)`
const REPORTER_END = String.raw`(?![A-Za-z])`
const CASE_PREFIX = String.raw`(?:O\.?S\.?|C\.?S\.?|W\.?P\.?(?:\s*\([A-Za-z]+\))?|Crl\.?\s*A\.?|RFA|RSA|SLP(?:\s*\([A-Za-z]+\))?|Criminal\s+Appeal|Civil\s+Appeal|C\.M\.A\.|F\.A\.)`

// Shapes of a real citation or a live case number. The fixtures must match none of them.
const FORBIDDEN_TEXT: { label: string; pattern: RegExp }[] = [
  { label: 'reporter before year', pattern: new RegExp(String.raw`\b${REPORTER}\s*,?\s+\d{4}${REPORTER_END}`) },
  { label: 'year-first reporter citation', pattern: new RegExp(String.raw`\(\d{4}\)\s+\d+\s+${REPORTER}${REPORTER_END}`) },
  { label: 'year then bracket volume then reporter', pattern: new RegExp(String.raw`\b\d{4}\s*\(\d+\)\s*${REPORTER}${REPORTER_END}`) },
  { label: 'online reporter citation', pattern: new RegExp(String.raw`\b\d{4}\s+${REPORTER}\s+OnLine\b`) },
  { label: 'neutral citation', pattern: new RegExp(String.raw`\bMANU\s*/\s*[A-Z]{2,}\s*/\s*\d+\s*/\s*\d{4}\b`) },
  { label: 'ILR citation', pattern: new RegExp(String.raw`\bILR\s*\(\d{4}\)\s+\d+\s+[A-Za-z]+\s+\d+\b`) },
  { label: 'case number', pattern: new RegExp(String.raw`\b${CASE_PREFIX}\s*(?:No\.\s*)?\d+\s*(?:/|of)\s*\d{4}\b`) },
]
const forbiddenTextIn = (text: string): string[] => FORBIDDEN_TEXT.flatMap(({ label, pattern }) => {
  const found = text.match(pattern)
  return found === null ? [] : [`${label}: ${found[0]}`]
})

// Legal, form and date words that may stay readable in the masked samples in any case. Fenniwold is the
// invented place name of the sample order; the sample keeps the place public (only the person names are
// masked), so it is allowed here rather than required to be hidden.
const ALLOWED_LEGAL_OR_FORM_WORDS = new Set(['provisional', 'sample', 'order', 'of', 'the', 'made', 'up',
  'licensing', 'authority', 'no', 'officer', 'suit', 'earlier', 'pleading', 'other', 'side', 'in', 'on',
  'fenniwold', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september',
  'october', 'november', 'december'])
// Ordinary English words that may stay readable in lowercase. A capitalised word outside the legal list
// (a single-word name or place, or an initial) and a lowercase word outside this list both fail.
const ORDINARY_ENGLISH_WORDS = new Set(['a', 'about', 'after', 'again', 'against', 'and', 'apply', 'before',
  'by', 'cancelled', 'case', 'cause', 'citation', 'dated', 'dates', 'days', 'for', 'had', 'hand', 'invented',
  'is', 'january', 'lease', 'licence', 'may', 'names', 'notice', 'only', 'or', 'person', 'plaintiff', 'real',
  'received', 'recorded', 'reply', 'runs', 'says', 'seed', 'served', 'shop', 'show', 'signed', 'text', 'that',
  'thirty', 'today', 'under', 'was'])

// One token, a licence-like reference code, a number, or a word (a possessive keeps its ending).
const WORD_OR_TOKEN = /\[\[PARTY_\d+\]\]|[A-Za-z]-\d+|\d+|[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu

/** Words left readable by the mask that are not a known hidden-name token, a legal or form word, a lowercase
 * ordinary English word or a number: a readable name, place or initial. */
const unexpectedReadableWords = (text: string, maskMap: MaskMap): string[] => {
  const tokens = new Set(maskMap.entries.map((entry) => entry.token))
  const found: string[] = []
  for (const match of text.matchAll(WORD_OR_TOKEN)) {
    const word = match[0]
    if (word.startsWith('[[')) {
      if (!tokens.has(word)) found.push(word)
      continue
    }
    if (/^\d+$/u.test(word) || /^[A-Za-z]-\d+$/u.test(word)) continue
    const base = /^[a-z]+['’]s$/u.test(word) ? word.slice(0, -2) : word
    if (ALLOWED_LEGAL_OR_FORM_WORDS.has(base.toLowerCase())) continue
    if (base === base.toLowerCase() && ORDINARY_ENGLISH_WORDS.has(base)) continue
    found.push(word)
  }
  return found
}

describe('provisional samples for P0 and P9', () => {
  it('has one sample for P0 and one for P9, both marked provisional and both on disk', () => {
    const list = manifest()
    expect(list.provisional).toBe(true)
    expect(list.note).toContain('Provisional')
    expect(list.samples.map((sample) => sample.planItem).sort()).toEqual(['P0', 'P9'])
    for (const sample of list.samples) {
      expect(sample.provisional).toBe(true)
      expect(existsSync(join(SAMPLES, sample.file))).toBe(true)
      expect(paragraphsOf(sample)[0]).toMatch(/^PROVISIONAL SAMPLE:/)
    }
  })

  it('uses no address except advocate@example.com and holds no real citation or case number', () => {
    const list = manifest()
    const texts = [JSON.stringify(list), ...list.samples.map((sample) => readFileSync(join(SAMPLES, sample.file), 'utf8'))]
    const emails = texts.flatMap((text) => text.match(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g) ?? [])
    expect(emails.every((email) => email === 'advocate@example.com')).toBe(true)
    const all = texts.join('\n')
    // Every order number carries the mark "Made-up" and no other order number appears.
    expect(all).toMatch(/Made-up Order No\. 7 of 2099/)
    expect(all).not.toMatch(/(?<!Made-up )Order No\.\s*\d+\s+of\s+\d{4}\b/)
    expect(all).not.toMatch(/(?<!made-up )suit\b/)
    expect(forbiddenTextIn(all)).toEqual([])
  })

  // Built from parts so the privacy checker does not read these probes as citations.
  const CITATION_SHAPES: { label: string; parts: string[]; joiner?: string }[] = [
    { label: 'year-first SCC citation', parts: ['(2019)', '10', 'SCC', '1'] },
    { label: 'year-first SCR citation', parts: ['(2019)', '4', 'SCR', '712'] },
    { label: 'plain AIR citation', parts: ['AIR', '2019', 'SC', '123'] },
    { label: 'dotted AIR citation', parts: ['A.I.R.', '2019', 'SC', '123'] },
    { label: 'online SCC citation', parts: ['2021', 'SCC', 'OnLine', 'Del', '1234'] },
    { label: 'year then bracket volume then SCC reporter', parts: ['2019', '(10)', 'SCC', '1'] },
    { label: 'dotted criminal law journal citation', parts: ['Cr.L.J.', '2019', '123'] },
    { label: 'criminal law journal citation with a space', parts: ['Cr', 'LJ', '2019', '123'] },
    { label: 'MANU neutral citation', parts: ['MANU', 'SC', '0123', '2019'], joiner: '/' },
    { label: 'ILR citation', parts: ['ILR', '(2019)', '2', 'All', '123'] },
    { label: 'suit number with of', parts: ['O.S.', 'No.', '123', 'of', '2019'] },
    { label: 'suit number with a slash', parts: ['O.S.', 'No.', '123/2019'] },
    { label: 'civil suit number', parts: ['C.S.', 'No.', '123', 'of', '2019'] },
    { label: 'civil suit number with a slash', parts: ['C.S.', 'No.', '123/2019'] },
    { label: 'writ petition number', parts: ['W.P.(C)', '1234/2019'] },
    { label: 'writ petition number with No.', parts: ['W.P.(C)', 'No.', '1234/2019'] },
    { label: 'writ petition number without the court letter', parts: ['W.P.', 'No.', '1234/2019'] },
    { label: 'criminal appeal number', parts: ['Crl.A.', '12/2019'] },
    { label: 'criminal appeal number with No.', parts: ['Crl.A.', 'No.', '12/2019'] },
    { label: 'first appeal number', parts: ['RFA', 'No.', '123/2019'] },
    { label: 'second appeal number', parts: ['RSA', 'No.', '123/2019'] },
    { label: 'special leave petition number', parts: ['SLP(C)', '1234/2019'] },
    { label: 'special leave petition number with No.', parts: ['SLP(C)', 'No.', '1234/2019'] },
    { label: 'criminal appeal number in words', parts: ['Criminal', 'Appeal', 'No.', '12/2019'] },
  ]
  const shapeText = ({ parts, joiner }: { parts: string[]; joiner?: string }): string => parts.join(joiner ?? ' ')

  it.each(CITATION_SHAPES)('rejects the $label shape', (shape) => {
    const text = shapeText(shape)
    expect(forbiddenTextIn(text), text).not.toEqual([])
  })

  it('finds no citation or case-number shape in the current samples', () => {
    const list = manifest()
    const texts = [JSON.stringify(list), ...list.samples.map((sample) => readFileSync(join(SAMPLES, sample.file), 'utf8'))]
    for (const text of texts) expect(forbiddenTextIn(text)).toEqual([])
    expect(forbiddenTextIn(texts.join('\n'))).toEqual([])
  })

  it('fails the fixture check when a sample text gains one citation or case-number line', () => {
    const list = manifest()
    const texts = [JSON.stringify(list), ...list.samples.map((sample) => readFileSync(join(SAMPLES, sample.file), 'utf8'))]
    for (const shape of CITATION_SHAPES) {
      const mutant = shapeText(shape)
      const mutated = [...texts, `The order relies on ${mutant}.`]
      expect(forbiddenTextIn(mutated.join('\n')), mutant).not.toEqual([])
    }
  })

  it('P0 reads the public order as numbered paragraphs with nothing unread', () => {
    const doc = docOf(entry('P0'))
    expect(doc.source).toBe('text')
    expect(doc.pages.length).toBe(6)
    expect(doc.pages.every((page) => page.ref.kind === 'para' && page.status === 'read')).toBe(true)
    expect(doc.pages.map((page) => page.ref.n)).toEqual([1, 2, 3, 4, 5, 6])
    expect(unreadRefs(doc)).toEqual([])
  })

  it('P0 masks the invented names and checks a summary point quoted from the order', () => {
    const doc = docOf(entry('P0'))
    const masked = maskDocument(doc, map, [])
    expect(masked.unmaskedHits).toEqual([])
    expect(masked.pages[4]?.text).toContain('served a show-cause notice on [[PARTY_1]]')
    const maskedText = masked.pages.map((page) => page.text).join('\n')
    for (const name of NAMES) expect(maskedText).not.toContain(name)
    // Every word left readable is a known hidden-name token, a legal or form word, a lowercase
    // ordinary English word or a number; a single-word name, place or initial would be reported.
    expect(unexpectedReadableWords(maskedText, map)).toEqual([])
    const raw = { points: [{ heading: 'facts', text: 'A notice was served.', para: 5,
      quote: 'served a show-cause notice on [[PARTY_1]]' }] }
    const parsed = parseReadingOutput('summary', raw)
    expect(parsed).not.toBeNull()
    const result = checkPoints({ task: 'summary', question: null, points: parsed ?? [], doc, map, lookedAt: null })
    expect(result.notFound).toEqual([])
    expect(result.points).toHaveLength(1)
    expect(result.points[0]?.ref).toEqual({ kind: 'para', n: 5 })
    expect(result.points[0]?.quote).toContain('show-cause notice on Zorvan Quillfeather')
    expect(result.unread).toEqual([])
    // A quote the order does not carry goes to notFound, never among the good points.
    const bad = checkPoints({ task: 'summary', question: null, doc, map, lookedAt: null,
      points: [{ heading: 'facts', text: 'A renewal.', ref: { kind: 'para', n: 5 }, quote: 'the licence was renewed in February' }] })
    expect(bad.points).toEqual([])
    expect(bad.notFound).toHaveLength(1)
  })

  it('P9 masks both papers with one map, so a name is the same token in both', () => {
    const order = docOf(entry('P0'))
    const reference = docOf(entry('P9'))
    const maskedOrder = maskDocument(order, map, [])
    const maskedReference = maskDocument(reference, map, [])
    expect(maskedOrder.unmaskedHits).toEqual([])
    expect(maskedReference.unmaskedHits).toEqual([])
    expect(maskedOrder.pages[4]?.text).toContain('[[PARTY_1]]')
    expect(maskedReference.pages[2]?.text).toContain('[[PARTY_1]]')
    expect(maskedReference.pages[3]?.text).toContain('notice was served on [[PARTY_1]] on 3 January 2099')
    const maskedOrderText = maskedOrder.pages.map((page) => page.text).join('\n')
    const maskedReferenceText = maskedReference.pages.map((page) => page.text).join('\n')
    for (const name of NAMES) {
      expect(maskedOrderText).not.toContain(name)
      expect(maskedReferenceText).not.toContain(name)
    }
    expect(unexpectedReadableWords(maskedOrderText, map)).toEqual([])
    expect(unexpectedReadableWords(maskedReferenceText, map)).toEqual([])
  })

  it('flags a readable single-word name, place, initial or lowercase name in the masked P0 and P9 text', () => {
    const maskedText = (planItem: string): string =>
      maskDocument(docOf(entry(planItem)), map, []).pages.map((page) => page.text).join('\n')
    const p0 = maskedText('P0')
    const p9 = maskedText('P9')
    // The probes are the review inputs: a one-word name or place, initials, and a lowercase name.
    const probes: { line: string; flagged: string[] }[] = [
      { line: 'The order names Suresh today.', flagged: ['Suresh'] },
      { line: 'The order names Kolkata today.', flagged: ['Kolkata'] },
      { line: 'The order names S. Ramachandran today.', flagged: ['S', 'Ramachandran'] },
      { line: 'The order names K.M. Joseph today.', flagged: ['K', 'M', 'Joseph'] },
      { line: 'The order names suresh kumar today.', flagged: ['suresh', 'kumar'] },
    ]
    for (const { line, flagged } of probes) {
      expect(unexpectedReadableWords(`${p0}\n${line}`, map), line).toEqual(flagged)
      expect(unexpectedReadableWords(`${p9}\n${line}`, map), line).toEqual(flagged)
    }
    expect(unexpectedReadableWords(`${p9}\nThe plaintiff says Eleanor Whitcombe signed.`, map))
      .toEqual(['Eleanor', 'Whitcombe'])
  })

  it('P9 checks a review point and its quote against the place named in the reference paper', () => {
    const order = docOf(entry('P0'))
    const reference = docOf(entry('P9'))
    expect(unreadRefs(reference)).toEqual([])
    const raw = { points: [{ heading: 'contradiction', text: 'The notice is disputed.', para: 5,
      quote: 'served a show-cause notice on [[PARTY_1]]', refPara: 4,
      refQuote: 'a notice was served on [[PARTY_1]] on 3 January 2099' }] }
    const parsed = parseReadingOutput('review', raw)
    expect(parsed).not.toBeNull()
    const result = checkPoints({ task: 'review', question: null, points: parsed ?? [], doc: order, map,
      lookedAt: null, refDoc: reference })
    expect(result.notFound).toEqual([])
    expect(result.points).toHaveLength(1)
    expect(result.points[0]?.refAt).toEqual({ kind: 'para', n: 4 })
    expect(result.points[0]?.refQuote).toContain('Zorvan Quillfeather on 3 January 2099')
    // The same quote on the wrong paragraph of the reference paper moves the whole point to notFound.
    const badRaw = { points: [{ heading: 'contradiction', text: 'The notice is disputed.', para: 5,
      quote: 'served a show-cause notice on [[PARTY_1]]', refPara: 1,
      refQuote: 'a notice was served on [[PARTY_1]] on 3 January 2099' }] }
    const badParsed = parseReadingOutput('review', badRaw)
    const bad = checkPoints({ task: 'review', question: null, points: badParsed ?? [], doc: order, map,
      lookedAt: null, refDoc: reference })
    expect(bad.points).toEqual([])
    expect(bad.notFound).toHaveLength(1)
  })

  it('P9 stores the reference paper as a list entry with every paragraph sent', () => {
    const reference = docOf(entry('P9'))
    const fingerprint = 'b'.repeat(64)
    const made = paperFromDocument({ doc: reference, fingerprint, id: '00000000-0000-4000-8000-000000000009',
      at: '2031-03-01T10:00:00.000Z' })
    expect(made.ok).toBe(true)
    if (!made.ok) return
    expect(made.paper.name).toBe(entry('P9').name)
    expect(made.paper.unitKind).toBe('para')
    expect(made.paper.unitCount).toBe(reference.pages.length)
    expect(made.paper.unread).toEqual([])
    const listed = addPaper([], made.paper)
    expect(listed.ok).toBe(true)
    const coverage = coverageOf(made.paper)
    expect(coverage.notRead).toEqual([])
    expect(coverage.sentCount).toBe(coverage.total)
  })
})
