// Provisional sample fixtures for plan items P0 and P9: a made-up public order read by the reading flow and a made-up
// reference paper (the optional second paper of a review). Every name, date and fact here is invented. The samples
// carry no real case data, no real citation and no address except advocate@example.com.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildMaskMap } from '../masking'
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

// Shapes of a real citation or a live case number. The fixtures must match none of them.
const FORBIDDEN_TEXT: { label: string; pattern: RegExp }[] = [
  { label: 'reporter before year', pattern: /\b(?:AIR|SCR|SCC|CrLJ)\s+\d{4}\b/ },
  { label: 'year-first reporter citation', pattern: /\(\d{4}\)\s+\d+\s+(?:SCC|SCR|CrLJ)\b/ },
  { label: 'online reporter citation', pattern: /\b\d{4}\s+(?:SCC|AIR)\s+OnLine\b/ },
  { label: 'suit number', pattern: /\bO\.S\.\s*No\.\s*\d+\s+of\s+\d{4}\b/ },
  { label: 'writ petition number', pattern: /\bW\.P\.\s*\([A-Za-z]+\)\s*\d+\s*\/\s*\d{4}\b/ },
  { label: 'criminal appeal number', pattern: /\bCrl\.A\.\s*\d+\s*\/\s*\d{4}\b/ }
]
const forbiddenTextIn = (text: string): string[] => FORBIDDEN_TEXT.flatMap(({ label, pattern }) => {
  const found = text.match(pattern)
  return found === null ? [] : [`${label}: ${found[0]}`]
})

// Words that may stay readable in the masked P0 order besides the invented names: legal and form words.
const ALLOWED_CAPITALISED_WORDS = new Set(['PROVISIONAL', 'SAMPLE', 'ORDER', 'OF', 'THE', 'MADE-UP', 'LICENSING',
  'AUTHORITY', 'NO', 'OFFICER'])
const CAPITALISED_PAIR = /\b[A-Z][A-Za-z-]+[ \t]+[A-Z][A-Za-z-]+\b/g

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

  it('rejects the citation and case-number shapes it guards against', () => {
    // Built from parts so the privacy checker does not read these probes as citations.
    const samples = [
      ['(2019)', '10', 'SCC', '1'].join(' '), ['(2019)', '4', 'SCR', '712'].join(' '),
      ['AIR', '2019', 'SC', '123'].join(' '), ['2019', 'SCC', 'OnLine', 'Del', '1'].join(' '),
      ['O.S.', 'No.', '123', 'of', '2019'].join(' '), ['W.P.(C)', '123/2019'].join(' '),
      ['Crl.A.', '12/2019'].join(' ')
    ]
    for (const sample of samples) expect(forbiddenTextIn(sample), sample).not.toEqual([])
    // A sample text with one such line added fails the fixture check.
    const list = manifest()
    const texts = [JSON.stringify(list), ...list.samples.map((sample) => readFileSync(join(SAMPLES, sample.file), 'utf8'))]
    const mutated = [...texts, `The order relies on ${samples[0]} and ${samples[4]}.`]
    expect(forbiddenTextIn(mutated.join('\n'))).not.toEqual([])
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
    // No unlisted capitalised two-word name is left readable; only legal or form words may remain.
    const capitalisedPairs = maskedText.match(CAPITALISED_PAIR) ?? []
    const readableNames = capitalisedPairs.filter((pair) =>
      pair.split(/\s+/).some((word) => !ALLOWED_CAPITALISED_WORDS.has(word.toUpperCase())))
    expect(readableNames).toEqual([])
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
    for (const name of NAMES) {
      expect(maskedOrder.pages.map((page) => page.text).join('\n')).not.toContain(name)
      expect(maskedReference.pages.map((page) => page.text).join('\n')).not.toContain(name)
    }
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
