// The answers the bench's stand-in services give. Pure functions only: no sockets, no clock, no files, so a unit
// test can hold every case of them. upstream.mjs puts these behind a local HTTP server, and relay-entry.ts sends
// the relay's two provider calls there.
//
// Nothing here is real: every judgment, name, citation and amount is invented for the bench. The model answers
// use the facts, the authority ids and the paragraph ids of the request they were given, so a screen that shows
// them is showing what came back rather than text written into the app.

/** The words an advocate types in the draft to make one case happen. Lost by masking? No: only names are masked. */
export const MAGIC = Object.freeze({
  error401: 'TB401',
  error429: 'TB429',
  error500: 'TB500',
  timeout: 'TBTIMEOUT',
  refusal: 'TBREFUSE',
  cut: 'TBCUT',
  sum: 'TBSUM',
  citation: 'TBCITE',
  quotation: 'TBQUOTE',
  fake: 'TBFAKE',
  question: 'TBQUESTION',
  notFound: 'TBNOTFOUND',
  down: 'TBDOWN',
})

/** How long the stand-in waits before answering TBTIMEOUT: longer than the relay's own timeout. */
export const TIMEOUT_DELAY_MS = 4000

/** The invented judgments the stand-in search knows, by document id. */
export const JUDGMENTS = Object.freeze([
  {
    docId: '4711',
    title: 'Invented Council v. Invented Resident',
    court: 'Invented High Court',
    date: '2003-05-05',
    citation: '(2003) 4 INV 44',
    passage: 'A dismissal without notice is void.',
    body: 'The question before us is whether the notice was given at all.',
  },
  {
    docId: '4712',
    title: 'Invented Board v. Invented Clerk',
    court: 'Invented High Court',
    date: '2007-09-19',
    citation: '(2007) 2 INV 91',
    passage: 'A reason given after the order is no reason at all.',
    body: 'It is settled that reasons must travel with the order that rests on them.',
  },
])

const json = (status, body) => ({ status, body })

/** An Anthropic-style error reply. The relay maps its status, never its text. */
const errorReply = (status, type) => json(status, { type: 'error', error: { type, message: 'an invented answer' } })

/** A complete Messages reply: one text block holding the JSON the schema asked for. */
const messageReply = (model, output, { stopReason = 'end_turn', cut = false } = {}) => {
  const text = cut ? cutText(output) : JSON.stringify(output)
  return json(200, {
    id: 'msg_bench',
    type: 'message',
    role: 'assistant',
    model: typeof model === 'string' ? model : 'bench-model',
    content: [{ type: 'text', text }],
    stop_reason: stopReason,
    stop_details: null,
    usage: { input_tokens: 240, output_tokens: 48 },
  })
}

/** A refusal: HTTP 200, no output, and the category that says why. The relay bills nothing for it. */
const refusalReply = (model) =>
  json(200, {
    id: 'msg_bench',
    type: 'message',
    role: 'assistant',
    model: typeof model === 'string' ? model : 'bench-model',
    content: [],
    stop_reason: 'refusal',
    stop_details: { type: 'refusal', category: 'cyber' },
    usage: { input_tokens: 240, output_tokens: 0 },
  })

/** One string cut at about three fifths, on a word boundary, so it reads as a sentence that stopped. */
const cutOne = (text) => {
  const limit = Math.max(24, Math.floor(text.length * 0.6))
  const at = text.lastIndexOf(' ', limit)
  return text.slice(0, at > 8 ? at : limit)
}

/** The same answer with its last string cut short, left as readable JSON so only the text is short. */
const cutText = (output) => {
  const copy = JSON.parse(JSON.stringify(output))
  for (const paragraph of copy.paragraphs ?? []) {
    if (typeof paragraph.text !== 'string') continue
    paragraph.text = cutOne(paragraph.text)
  }
  for (const point of copy.points ?? []) {
    if (typeof point?.text !== 'string') continue
    point.text = cutOne(point.text)
  }
  return JSON.stringify(copy)
}

/** The reading task the schema names, by the headings its points allow; null when it is not a reading schema. */
const readingTaskOf = (properties) => {
  const points = properties?.points
  const items = typeof points === 'object' && points !== null ? points.items : undefined
  const first = Array.isArray(items?.anyOf) ? items.anyOf[0] : undefined
  const headings = first?.properties?.heading?.enum
  if (!Array.isArray(headings)) return null
  const key = headings.join(',')
  if (key === ['facts', 'issues', 'findings', 'order'].join(',')) return 'reading_summary'
  if (key === ['admitted', 'denied', 'unanswered', 'contradiction', 'missing_document', 'citation_to_check'].join(',')) {
    return 'reading_review'
  }
  if (key === 'answer') return 'reading_followup'
  if (key === ['facts', 'issues', 'findings', 'order', 'admitted', 'denied', 'unanswered', 'contradiction',
    'missing_document', 'citation_to_check'].join(',')) return 'reading_join'
  return null
}

/** The task, read from the schema the relay sent rather than from any sentence of the request. */
export const taskOf = (request) => {
  const schema = request?.output_config?.format?.schema
  const properties = schema?.properties
  if (typeof properties !== 'object' || properties === null) return 'unknown'
  if ('verdict' in properties) return 'support_check'
  if ('facts' in properties) return 'extract'
  if ('paragraphs' in properties) return 'paragraphs'
  const reading = readingTaskOf(properties)
  if (reading !== null) return reading
  return 'unknown'
}

/** The user text of the one message the relay sends. */
const userText = (request) => {
  const content = request?.messages?.[0]?.content
  return typeof content === 'string' ? content : ''
}

/** The parsed user text, or null: the relay sends the request's own fields as JSON. */
const userJson = (request) => {
  try {
    const parsed = JSON.parse(userText(request))
    return typeof parsed === 'object' && parsed !== null ? parsed : null
  } catch {
    return null
  }
}

/** Sentences of the advocate's own text, each kept whole so its quote is found in the text it came from. */
const sentences = (text) =>
  (String(text).match(/[^.!?\n]+[.!?]*/g) ?? [String(text)])
    .map((line) => line.trim())
    .filter((line) => line !== '')

/** The fact list of a draft request, as the browser sent it (already masked). */
const factsOf = (request) => {
  const body = userJson(request)
  const facts = body?.matter?.facts
  return Array.isArray(facts) ? facts.filter((fact) => typeof fact?.id === 'string' && typeof fact?.text === 'string') : []
}

/** The first marked passage of the first authority, which is the one a paragraph may cite. */
const firstCitation = (request) => {
  const body = userJson(request)
  const authorities = Array.isArray(body?.authorities) ? body.authorities : []
  for (const authority of authorities) {
    const passage = Array.isArray(authority?.passages) ? authority.passages[0] : undefined
    if (typeof authority?.id === 'string' && typeof passage?.id === 'string') return `${authority.id}#${passage.id}`
  }
  return null
}

/** The text of the first marked passage, or '' when the request carried none. */
const firstPassageText = (request) => {
  const body = userJson(request)
  const authorities = Array.isArray(body?.authorities) ? body.authorities : []
  for (const authority of authorities) {
    const passage = Array.isArray(authority?.passages) ? authority.passages[0] : undefined
    if (typeof passage?.id === 'string' && typeof passage?.text === 'string') return passage.text
  }
  return ''
}

/** A quotation in quotation marks that does not say what the marked passage says. */
const differingQuote = (passage) => {
  let quote = 'A dismissal without notice is always entirely lawful in this invented matter.'
  let guard = 0
  while (String(passage).toLowerCase().includes(quote.toLowerCase()) && guard < 5) {
    quote = `${quote} Indeed.`
    guard += 1
  }
  return quote
}

// The form the relay's reading prompt really sends (apps/relay/src/routes/reading.ts): each page or paragraph is
// "Page n:\n" or "Para n:\n" followed by its text, blocks joined by a blank line, and only a follow-up adds
// "\n\nQuestion: " after the last block. A page that was not read is left out, so the borders rise but may skip
// a number, and a line inside a page is joined with one newline, so it is words of the page and not a border.
const questionMarker = '\n\nQuestion: '
const readingBody = (text, followup) => {
  const whole = String(text)
  if (!followup) return { body: whole, question: '' }
  const at = whole.lastIndexOf(questionMarker)
  if (at < 0) return { body: whole, question: '' }
  return { body: whole.slice(0, at), question: whole.slice(at + questionMarker.length) }
}

/** The page and paragraph blocks of a reading request's own text, in the order they were sent. */
const readingPages = (text, limit) => {
  const body = String(text)
  const pattern = /^(Page|Para) ([1-9]\d*):\n/gm
  const found = []
  let match
  while ((match = pattern.exec(body)) !== null) {
    // A real block begins at the start or right after the blank line the relay puts between two blocks.
    if (match.index !== 0 && body.slice(match.index - 2, match.index) !== '\n\n') continue
    found.push({ index: match.index, start: match.index + match[0].length,
      kind: match[1] === 'Page' ? 'page' : 'para', n: Number(match[2]) })
  }
  // A page that was not read (a scanned page) is left out of the request, so the page numbers of the blocks that
  // were sent can skip while they still rise. The border is the relay's own block boundary: a "Page n:" or "Para
  // n:" line at the start of the text or right after the blank line between two blocks. Lines inside a page are
  // joined with one newline, so a printed page number is words of the page and not a border. A second border with
  // the same number replaces the first, preferring a later border when a printed line before the real page shares
  // its number. A border that falls below the one before it is not a later page: if it is above the page before
  // that one, it overtakes the jumped border, which was a printed line.
  const kept = []
  const cap = Number.isInteger(limit) && limit >= 0 ? limit : Number.POSITIVE_INFINITY
  for (const block of found) {
    if (kept.length === 0) {
      if (cap > 0) kept.push(block)
      continue
    }
    const last = kept[kept.length - 1]
    if (block.n === last.n) {
      if (kept.length <= cap) kept[kept.length - 1] = block
      continue
    }
    if (block.n > last.n) {
      if (kept.length < cap) kept.push(block)
      continue
    }
    const before = kept.length >= 2 ? kept[kept.length - 2] : null
    if (before !== null && block.n > before.n) kept[kept.length - 1] = block
  }
  return kept.map((block, index) => {
    const end = index + 1 < kept.length ? kept[index + 1].index : body.length
    return { kind: block.kind, n: block.n, text: body.slice(block.start, end).trim() }
  })
}

/** How many pages the request itself names, when it carries that list beside the message text. */
const namedPageCount = (request) => {
  const pages = request?.pages ?? request?.metadata?.pages ?? request?.reading?.pages
  if (Array.isArray(pages)) return pages.length
  for (const value of [pages, request?.pageCount, request?.pagesCount, request?.metadata?.pageCount,
    request?.metadata?.pagesCount]) {
    if (Number.isInteger(value) && value >= 0) return value
  }
  return undefined
}

/** The words of a question that can pick a page: three letters or more, lowered, without party tokens. */
const questionWordsOf = (question) => {
  const words = new Set()
  const text = String(question).replace(/\[\[PARTY_\d+\]\]/g, ' ')
  for (const word of text.match(/[\p{L}][\p{L}\p{M}]*/gu) ?? []) {
    if ((word.match(/\p{L}/gu) ?? []).length >= 3) words.add(word.toLowerCase())
  }
  return words
}

/** The page whose words fit the question best, the first page when nothing fits or on a tie. */
const pageForQuestion = (pages, question) => {
  const asked = questionWordsOf(question)
  if (asked.size === 0) return 0
  let best = 0
  let bestScore = 0
  for (let index = 0; index < pages.length; index += 1) {
    const words = new Set()
    const text = String(pages[index].text ?? '').replace(/\[\[PARTY_\d+\]\]/g, ' ')
    for (const word of text.match(/[\p{L}][\p{L}\p{M}]*/gu) ?? []) words.add(word.toLowerCase())
    let score = 0
    for (const word of asked) if (words.has(word)) score += 1
    if (score > bestScore) {
      best = index
      bestScore = score
    }
  }
  return best
}

/** A quotation taken word for word from one page or paragraph of the request. */
const quoteFromPage = (page) => {
  const text = String(page?.text ?? '').trim()
  if (text.length <= 400) return text
  const limit = text.lastIndexOf(' ', 400)
  return text.slice(0, limit > 0 ? limit : 400).trim()
}

/** A quotation that no page of the request holds, so its point lands in notFound. */
const absentQuote = (pages) => {
  const all = pages.map((page) => String(page.text).toLowerCase().replace(/\s+/g, ' ')).join('\n')
  let quote = 'These words were never written anywhere in this document.'
  let guard = 0
  while (all.includes(quote.toLowerCase()) && guard < 5) {
    quote = `${quote} Indeed.`
    guard += 1
  }
  return quote
}

const placeOf = (page) => (page.kind === 'page' ? { page: page.n } : { para: page.n })

/** The part results a reading_join carries, or an empty list when they cannot be read. */
const joinParts = (text) => {
  const marker = 'Part results:\n'
  const at = String(text).indexOf(marker)
  if (at < 0) return []
  try {
    const value = JSON.parse(String(text).slice(at + marker.length).trim())
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

const READING_HEADINGS = {
  reading_summary: ['facts', 'issues', 'findings', 'order'],
  reading_review: ['admitted', 'denied', 'unanswered', 'contradiction', 'missing_document', 'citation_to_check'],
  reading_followup: ['answer'],
  reading_join: ['facts', 'issues', 'findings', 'order', 'admitted', 'denied', 'unanswered', 'contradiction',
    'missing_document', 'citation_to_check'],
}

/**
 * One answer to one Messages call. The cases the advocate can ask for come first, so a marked draft always gets
 * the marked outcome; everything else gets an answer built from the request's own facts and ids.
 * @param {Record<string, any>} request the Messages body the relay sent
 * @returns {{ status: number, body: unknown, delayMs?: number }}
 */
export const modelAnswer = (request) => {
  const whole = JSON.stringify(request ?? {})
  const model = request?.model
  const has = (word) => whole.includes(word)

  if (has(MAGIC.error401)) return errorReply(401, 'authentication_error')
  if (has(MAGIC.error429)) return errorReply(429, 'rate_limit_error')
  if (has(MAGIC.error500)) return errorReply(500, 'api_error')
  if (has(MAGIC.timeout)) return { ...messageReply(model, { paragraphs: [], questions: [] }), delayMs: TIMEOUT_DELAY_MS }
  if (has(MAGIC.refusal)) return refusalReply(model)

  const task = taskOf(request)

  if (task.startsWith('reading_')) {
    const headings = READING_HEADINGS[task]
    const cut = has(MAGIC.cut)
    const options = { stopReason: cut ? 'max_tokens' : 'end_turn', cut }
    const points = []
    if (task === 'reading_join') {
      for (const part of joinParts(userText(request))) {
        for (const point of Array.isArray(part?.points) ? part.points : []) {
          if (!point || typeof point !== 'object') continue
          if (!headings.includes(point.heading) || typeof point.text !== 'string' || typeof point.quote !== 'string') continue
          if (typeof point.page === 'number') points.push({ heading: point.heading, text: point.text, page: point.page,
            quote: point.quote })
          else if (typeof point.para === 'number') points.push({ heading: point.heading, text: point.text,
            para: point.para, quote: point.quote })
        }
      }
      // A join carries a summary's headings and a review's headings together: every heading the join schema allows
      // gets a point. A heading the parts did not name borrows the place and quote of the first part point; with no
      // part point there is no place or quote to give, so nothing is added.
      const seed = points[0]
      if (seed !== undefined) {
        const place = seed.page !== undefined ? { page: seed.page } : { para: seed.para }
        for (const heading of headings) {
          if (points.some((point) => point.heading === heading)) continue
          points.push({ heading, text: `The joined answer records a point under ${heading.replace(/_/g, ' ')}.`,
            ...place, quote: seed.quote })
        }
      }
      if (has(MAGIC.quotation)) {
        const first = points[0]
        const place = first?.page !== undefined ? { page: first.page } : first?.para !== undefined ? { para: first.para }
          : { page: 1 }
        points.push({ heading: headings[0], text: 'One point quotes words the document does not contain.',
          ...place, quote: 'These words were never written anywhere in this document.' })
      }
    } else {
      const followup = task === 'reading_followup'
      const { body: readingText, question } = readingBody(userText(request), followup)
      const pages = readingPages(readingText, namedPageCount(request))
      const chosen = followup && pages.length > 0 ? pageForQuestion(pages, question) : 0
      if (task === 'reading_review') {
        // A review answers under every promised heading: one point for each of the six, quoting the first page or
        // paragraph it was given.
        const firstPage = pages[0]
        if (firstPage !== undefined) {
          for (const heading of headings) {
            points.push({ heading, text: `The document records a point under ${heading.replace(/_/g, ' ')}.`,
              ...placeOf(firstPage), quote: quoteFromPage(firstPage) })
          }
        }
      } else if (pages.length > 0 && followup) {
        const page = pages[chosen]
        const missing = has(MAGIC.notFound)
        points.push({ heading: 'answer',
          text: missing ? 'The document does not answer this question.' : 'The document answers the question here.',
          ...placeOf(page), quote: missing ? absentQuote(pages) : quoteFromPage(page) })
      } else {
        for (let index = 0; index < pages.length; index += 1) {
          const page = pages[index]
          const heading = headings[index % headings.length]
          points.push({ heading, text: `The document records a point under ${heading.replace(/_/g, ' ')}.`,
            ...placeOf(page), quote: quoteFromPage(page) })
        }
      }
      if (has(MAGIC.quotation) && pages.length > 0) {
        const first = pages[chosen]
        points.push({ heading: headings[0], text: 'One point quotes words the document does not contain.',
          ...placeOf(first), quote: absentQuote(pages) })
      }
    }
    return messageReply(model, { points }, options)
  }

  if (task === 'extract') {
    const text = userText(request)
    const quoted = has(MAGIC.quotation)
    const sentencesOut = sentences(text)
      .filter((sentence) => sentence !== MAGIC.question)
      .map((sentence, index) => ({
        // Only the sentence that holds the word gets a wrong quotation; the other sentences keep good ones.
        text: sentence,
        quote: quoted && sentence.includes(MAGIC.quotation) ? `${sentence} It was not said like that.` : sentence,
        id: `f${index + 1}`,
      }))
    const questions = has(MAGIC.question)
      ? [{ text: 'When was the notice served on the party?' }, { text: 'Was a reply sent to the notice?' }]
      : []
    return messageReply(model, {
      facts: sentencesOut.map(({ text: t, quote }) => ({ text: t, quote })),
      chronology: [],
      questions,
    })
  }

  if (task === 'support_check') {
    return messageReply(model, { verdict: 'supports', reason: 'The passage says it in the words the point uses.' })
  }

  if (task === 'paragraphs') {
    const body = userJson(request)
    const revising = typeof body?.instruction === 'string'
    if (revising) {
      const current = Array.isArray(body?.current?.paragraphs) ? body.current.paragraphs : []
      const paragraphs = current.map((paragraph) => ({
        id: String(paragraph?.id ?? 'p1'),
        text: `${String(paragraph?.text ?? '')} ${body.instruction}`.trim(),
        factIds: Array.isArray(paragraph?.factIds) ? paragraph.factIds : [],
      }))
      return messageReply(model, { paragraphs, questions: [] }, { stopReason: has(MAGIC.cut) ? 'max_tokens' : 'end_turn', cut: has(MAGIC.cut) })
    }
    const facts = factsOf(request)
    if (facts.length === 0) return messageReply(model, { paragraphs: [], questions: [] })
    const fact = facts[0]
    const cite = has(MAGIC.citation) ? 'invented-source#p1' : firstCitation(request)
    const sum = has(MAGIC.sum) ? ' The amount claimed is Rs 9,99,999.' : ''
    const fake = has(MAGIC.fake) ? ` "${differingQuote(firstPassageText(request))}"` : ''
    const text = `${fact.text}${fake}${cite === null ? '' : ` {{cite:${cite}}}`}${sum}`
    const output = { paragraphs: [{ id: 'p1', text, factIds: [fact.id] }], questions: [] }
    return messageReply(model, output, { stopReason: has(MAGIC.cut) ? 'max_tokens' : 'end_turn', cut: has(MAGIC.cut) })
  }

  return errorReply(400, 'invalid_request_error')
}

/** The judgment a document id names, or the first one: an unknown id is still an invented judgment. */
const judgmentFor = (docId) =>
  JUDGMENTS.find((judgment) => judgment.docId === String(docId)) ?? JUDGMENTS[0]

/** One search hit, in the shape the relay's adapter reads. The query itself appears in the snippet. */
const hitOf = (judgment, query) => ({
  tid: Number(judgment.docId),
  title: judgment.title,
  docsource: judgment.court,
  publishdate: judgment.date,
  headline: `<p>The words <b>${escapeHtml(query)}</b> appear in ${escapeHtml(judgment.title)}.</p>`,
})

const escapeHtml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * One answer to one Indian Kanoon call. `pathname` is the path the relay asked for on the real host, `form` the
 * form fields it sent and `docId` the id in the path (null for a search). A search for TBEMPTY finds nothing,
 * which is the definite miss the relay reports as found: false.
 * @param {{ pathname?: string, form?: Record<string, string>, docId?: string | null }} [call]
 * @returns {{ status: number, body: unknown }}
 */
export const ikAnswer = ({ pathname = '', form = {}, docId = null } = {}) => {
  const operation = String(pathname)
  const query = typeof form.formInput === 'string' ? form.formInput : ''

  if (operation === '/search') {
    if (query.includes(MAGIC.down)) return json(500, { error: 'an invented service failure' })
    if (query.includes('TBEMPTY') || query.trim() === '') return json(200, { docs: [] })
    const hits = JUDGMENTS.slice(0, 2).map((judgment) => hitOf(judgment, query))
    return json(200, { docs: hits, found: String(query) })
  }
  if (operation.startsWith('/docmeta/')) {
    const judgment = judgmentFor(docId)
    return json(200, {
      title: judgment.title,
      docsource: judgment.court,
      publishdate: judgment.date,
      citations: [judgment.citation],
    })
  }
  if (operation.startsWith('/doc/')) {
    const judgment = judgmentFor(docId)
    return json(200, {
      title: judgment.title,
      docsource: judgment.court,
      publishdate: judgment.date,
      citations: [judgment.citation],
      doc: `<p>${escapeHtml(judgment.body)}</p><p>${escapeHtml(judgment.passage)}</p>`,
    })
  }
  if (operation.startsWith('/docfragment/')) {
    const judgment = judgmentFor(docId)
    return json(200, { headline: [`<p>${escapeHtml(judgment.passage)} The words <b>${escapeHtml(query)}</b> are here.</p>`] })
  }
  return json(404, { error: 'no such operation' })
}
