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

/** The same answer with its last string cut short, left as readable JSON so only the text is short. */
const cutText = (output) => {
  const copy = JSON.parse(JSON.stringify(output))
  for (const paragraph of copy.paragraphs ?? []) {
    if (typeof paragraph.text !== 'string') continue
    // Cut at about three fifths, on a word boundary, so the answer reads as a sentence that stopped.
    const limit = Math.max(24, Math.floor(paragraph.text.length * 0.6))
    const at = paragraph.text.lastIndexOf(' ', limit)
    paragraph.text = paragraph.text.slice(0, at > 8 ? at : limit)
  }
  return JSON.stringify(copy)
}

/** The task, read from the schema the relay sent rather than from any sentence of the request. */
export const taskOf = (request) => {
  const schema = request?.output_config?.format?.schema
  const properties = schema?.properties
  if (typeof properties !== 'object' || properties === null) return 'unknown'
  if ('verdict' in properties) return 'support_check'
  if ('facts' in properties) return 'extract'
  if ('paragraphs' in properties) return 'paragraphs'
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
  (String(text).match(/[^.!?\n]+[.!?]/g) ?? [String(text)])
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

  if (task === 'extract') {
    const text = userText(request)
    const quoted = has(MAGIC.quotation)
    const facts = sentences(text).map((sentence, index) => ({
      // A wrong quotation: the words the app is asked to check are not the words it sent.
      text: sentence,
      quote: quoted ? `${sentence} It was not said like that.` : sentence,
      id: `f${index + 1}`,
    }))
    return messageReply(model, { facts: facts.map(({ text: t, quote }) => ({ text: t, quote })), chronology: [], questions: [] })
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
    const cite = has(MAGIC.citation) ? '{{cite:invented-source#p1}}' : firstCitation(request)
    const sum = has(MAGIC.sum) ? ' The amount claimed is Rs 9,99,999.' : ''
    const text = `${fact.text}${cite === null ? '' : ` {{cite:${cite}}}`}${sum}`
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
