// Parsers for the three model tasks, plus grounding: nothing ungrounded reaches a draft.
// Pure: no I/O, no clock, no platform imports. `now` and `newId` always arrive as parameters.
import type {
  ChronologyEntry, ExtractOutput, Fact, GroundingResult, Paragraph, Question, SectionOutput, SupportOutput,
} from './matter'
import type {
  EnforceGroundingFn, GroundExtractionFn, ParseExtractOutputFn, ParseSectionOutputFn, ParseSupportOutputFn,
} from './signatures'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFilled = (value: string): boolean => value.trim() !== ''

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item): item is string => typeof item === 'string')

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim()

// Whitespace only: a quote must be verbatim, so case and punctuation are left alone.
const holdsQuote = (input: string, quote: string): boolean => {
  const wanted = collapse(quote)
  if (wanted === '') return false
  return collapse(input).includes(wanted)
}

// A raw value may arrive as the model's text or as JSON already read once.
const asObject = (raw: unknown): Record<string, unknown> | null => {
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
    const body = fenced ? (fenced[1] ?? '') : trimmed
    try {
      const parsed: unknown = JSON.parse(body)
      return isRecord(parsed) ? parsed : null
    } catch {
      return null
    }
  }
  return isRecord(raw) ? raw : null
}

interface RawQuestion { text: string; factKey: string | null }

// The list must be there and whole: a missing or damaged entry rejects the whole output.
const readQuestions = (raw: unknown): RawQuestion[] | null => {
  if (!Array.isArray(raw)) return null
  const questions: RawQuestion[] = []
  for (const item of raw) {
    if (!isRecord(item)) return null
    const text = item.text
    if (typeof text !== 'string' || !isFilled(text)) return null
    const key = item.factKey
    if (key !== undefined && key !== null && typeof key !== 'string') return null
    questions.push({ text, factKey: typeof key === 'string' && isFilled(key) ? key : null })
  }
  return questions
}

export const parseSectionOutput: ParseSectionOutputFn = (raw) => {
  const value = asObject(raw)
  if (value === null) return null
  const rawParagraphs = value.paragraphs
  if (!Array.isArray(rawParagraphs)) return null
  const paragraphs: SectionOutput['paragraphs'] = []
  for (const item of rawParagraphs) {
    if (!isRecord(item)) return null
    if (typeof item.id !== 'string' || !isFilled(item.id)) return null
    if (typeof item.text !== 'string' || !isFilled(item.text)) return null
    if (!isStringList(item.factIds)) return null
    paragraphs.push({ id: item.id.trim(), text: item.text, factIds: [...item.factIds] })
  }
  const questions = readQuestions(value.questions)
  if (questions === null) return null
  return { paragraphs, questions }
}

const readRawQuestions = (raw: unknown): { text: string }[] | null => {
  if (!Array.isArray(raw)) return null
  const questions: { text: string }[] = []
  for (const item of raw) {
    if (!isRecord(item)) return null
    if (typeof item.text !== 'string' || !isFilled(item.text)) return null
    questions.push({ text: item.text })
  }
  return questions
}

export const parseExtractOutput: ParseExtractOutputFn = (raw) => {
  const value = asObject(raw)
  if (value === null) return null

  const rawFacts = value.facts
  if (!Array.isArray(rawFacts)) return null
  const facts: ExtractOutput['facts'] = []
  for (const item of rawFacts) {
    if (!isRecord(item)) return null
    if (typeof item.text !== 'string' || !isFilled(item.text)) return null
    if (typeof item.quote !== 'string' || !isFilled(item.quote)) return null
    facts.push({ text: item.text, quote: item.quote })
  }

  const rawChronology = value.chronology
  if (!Array.isArray(rawChronology)) return null
  const chronology: ExtractOutput['chronology'] = []
  for (const item of rawChronology) {
    if (!isRecord(item)) return null
    if (typeof item.dateText !== 'string' || !isFilled(item.dateText)) return null
    if (typeof item.event !== 'string' || !isFilled(item.event)) return null
    if (typeof item.quote !== 'string' || !isFilled(item.quote)) return null
    chronology.push({ dateText: item.dateText, event: item.event, quote: item.quote })
  }

  const questions = readRawQuestions(value.questions)
  if (questions === null) return null
  return { facts, chronology, questions }
}

const VERDICTS: readonly SupportOutput['verdict'][] = ['supports', 'does_not_support', 'unclear']

export const parseSupportOutput: ParseSupportOutputFn = (raw) => {
  const value = asObject(raw)
  if (value === null) return null
  const verdict = value.verdict
  if (typeof verdict !== 'string') return null
  const known = VERDICTS.find((item) => item === verdict)
  if (known === undefined) return null
  if (typeof value.reason !== 'string') return null
  return { verdict: known, reason: value.reason.trim() }
}

// ---- grounding -------------------------------------------------------------------------------------

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

const isoDay = (text: string): string | null => {
  const match = ISO_DAY.exec(text.trim())
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utc = new Date(Date.UTC(year, month - 1, day))
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null
  return match[0]
}

const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december'

// Date shapes a drafted paragraph may use. Only their presence is read, never their meaning.
const DATE_SOURCES: readonly string[] = [
  '\\b\\d{4}-\\d{2}-\\d{2}\\b',
  '\\b\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}\\b',
  `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\b(?:,?\\s+\\d{4})?`,
  `\\b(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+\\d{4})?`,
  `\\b(?:${MONTHS})\\s+\\d{4}\\b`,
]

const normaliseDate = (text: string): string => collapse(text).replace(/\s*,\s*/g, ' ').toLowerCase()

const datesIn = (text: string): string[] => {
  const found = new Set<string>()
  for (const source of DATE_SOURCES) {
    for (const match of text.matchAll(new RegExp(source, 'gi'))) found.add(normaliseDate(match[0]))
  }
  return [...found]
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const hasBadToken = (text: string, known: ReadonlySet<string>): boolean => {
  // Every '[[…' must be a whole token the map holds; anything else is unknown or damaged.
  const outside: string[] = []
  let cursor = 0
  let open = text.indexOf('[[', cursor)
  while (open !== -1) {
    const close = text.indexOf(']]', open + 2)
    if (close === -1) return true
    const token = text.slice(open, close + 2)
    if (!known.has(token)) return true
    outside.push(text.slice(cursor, open))
    cursor = close + 2
    open = text.indexOf('[[', cursor)
  }
  outside.push(text.slice(cursor))
  const rest = outside.join(' ')
  // A bare form of a known token ('PARTY_2' outside [[ ]]) is a damaged token too.
  for (const token of known) {
    const inner = token.replace(/^\[\[/, '').replace(/\]\]$/, '')
    const stem = inner.replace(/\d+$/, '')
    if (stem === '' || stem === inner) continue
    if (new RegExp(`${escapeRegExp(stem)}\\d+`).test(rest)) return true
  }
  return false
}

const DROP_MESSAGES: Record<GroundingResult['dropped'][number]['reason'], string> = {
  no_fact: 'It gave no fact to stand on.',
  unknown_fact: 'It relied on a fact that is not confirmed in this matter.',
  unsupported_date: 'It gave a date that its facts do not carry.',
  unknown_token: 'It used a placeholder that this matter does not define.',
}

const questionText = (paragraphText: string, reason: GroundingResult['dropped'][number]['reason']): string =>
  `A drafted paragraph was left out: "${collapse(paragraphText)}". ${DROP_MESSAGES[reason]} Please amend the facts or write this paragraph yourself.`

export const enforceGrounding: EnforceGroundingFn = (out, ctx) => {
  const paragraphs: Paragraph[] = []
  const questions: Question[] = out.questions.map((entry) => ({
    id: ctx.newId(),
    origin: 'model',
    sectionId: ctx.sectionId,
    text: entry.text,
    factKey: entry.factKey,
    status: 'open',
    answer: null,
    createdAt: ctx.now,
    answeredAt: null,
  }))
  const dropped: GroundingResult['dropped'] = []
  const usedIds = new Set<string>()

  for (const para of out.paragraphs) {
    let reason: GroundingResult['dropped'][number]['reason'] | null = null
    const factTexts: string[] = []
    if (ctx.requiresFacts && para.factIds.length === 0) reason = 'no_fact'
    if (reason === null) {
      for (const factId of para.factIds) {
        const text = ctx.facts.get(factId)
        if (text === undefined) {
          reason = 'unknown_fact'
          break
        }
        factTexts.push(text)
      }
    }
    if (reason === null && para.factIds.length > 0 && !hasBadToken(para.text, ctx.knownTokens)) {
      const factsText = normaliseDate(factTexts.join(' \n '))
      for (const date of datesIn(para.text)) {
        if (!factsText.includes(date)) {
          reason = 'unsupported_date'
          break
        }
      }
    }
    if (reason === null && hasBadToken(para.text, ctx.knownTokens)) reason = 'unknown_token'

    if (reason !== null) {
      dropped.push({ paragraphId: para.id, reason })
      questions.push({
        id: ctx.newId(),
        origin: 'grounding',
        sectionId: ctx.sectionId,
        text: questionText(para.text, reason),
        factKey: null,
        status: 'open',
        answer: null,
        createdAt: ctx.now,
        answeredAt: null,
      })
      continue
    }

    // A paragraph keeps its id only when the section already holds it; 'new-*' and unknown ids are replaced.
    const keepId = !para.id.startsWith('new-') && ctx.existingIds.has(para.id) && !usedIds.has(para.id)
    const id = keepId ? para.id : ctx.newId()
    usedIds.add(id)
    paragraphs.push({ id, text: para.text, factIds: [...para.factIds], basis: null })
  }

  return { paragraphs, questions, dropped }
}

export const groundExtraction: GroundExtractionFn = (out, maskedInput, now, newId) => {
  const facts: Fact[] = []
  const chronology: ChronologyEntry[] = []
  const questions: Question[] = out.questions.map((entry) => ({
    id: newId(),
    origin: 'extraction',
    sectionId: null,
    text: entry.text,
    factKey: null,
    status: 'open',
    answer: null,
    createdAt: now,
    answeredAt: null,
  }))

  for (const fact of out.facts) {
    if (holdsQuote(maskedInput, fact.quote)) {
      facts.push({ id: newId(), text: fact.text, source: 'bare_facts', status: 'proposed', quote: fact.quote, createdAt: now })
      continue
    }
    questions.push({
      id: newId(),
      origin: 'extraction',
      sectionId: null,
      text: `The extracted fact "${collapse(fact.text)}" is not in the pasted text. Please confirm it or leave it out.`,
      factKey: null,
      status: 'open',
      answer: null,
      createdAt: now,
      answeredAt: null,
    })
  }

  for (const entry of out.chronology) {
    if (holdsQuote(maskedInput, entry.quote)) {
      chronology.push({
        id: newId(),
        date: isoDay(entry.dateText),
        dateText: entry.dateText,
        event: entry.event,
        factIds: [],
        annexureId: null,
        quote: entry.quote,
        status: 'proposed',
      })
      continue
    }
    questions.push({
      id: newId(),
      origin: 'extraction',
      sectionId: null,
      text: `The extracted entry "${collapse(entry.event)}" is not in the pasted text. Please confirm it or leave it out.`,
      factKey: null,
      status: 'open',
      answer: null,
      createdAt: now,
      answeredAt: null,
    })
  }

  return { facts, chronology, questions }
}
