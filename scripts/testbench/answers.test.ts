// The stand-in services' answers, held to the shapes the relay's adapters read. No sockets: answers.mjs is pure
// so every case can be asked for directly, including the ones a screen would need a fault to show.
import { describe, expect, it } from 'vitest'
import { ikAnswer, MAGIC, modelAnswer, TIMEOUT_DELAY_MS } from './answers.mjs'
import { readingTool } from '../../apps/relay/src/upstream/readingSchema'

type Json = Record<string, unknown>

/** A Messages call whose schema names the fields of the task, as the relay builds it. */
const call = (fields: string[], user: unknown): Json => ({
  model: 'bench-model',
  max_tokens: 700,
  system: 'placeholder',
  messages: [{ role: 'user', content: typeof user === 'string' ? user : JSON.stringify(user) }],
  output_config: { format: { schema: { type: 'object', properties: Object.fromEntries(fields.map((f) => [f, { type: 'string' }])) } } },
})

/** A Messages call carrying the schema the relay's reading tool sends. */
const readingCall = (task: 'reading_summary' | 'reading_review' | 'reading_followup' | 'reading_join', user: string): Json => ({
  model: 'bench-model',
  max_tokens: 700,
  system: 'placeholder',
  messages: [{ role: 'user', content: user }],
  output_config: { format: { type: 'json_schema', schema: readingTool(task, 'placeholder').inputSchema } },
})

const HEADINGS = {
  reading_summary: ['facts', 'issues', 'findings', 'order'],
  reading_review: ['admitted', 'denied', 'unanswered', 'contradiction', 'missing_document', 'citation_to_check'],
  reading_followup: ['answer'],
  reading_join: ['facts', 'issues', 'findings', 'order', 'admitted', 'denied', 'unanswered', 'contradiction',
    'missing_document', 'citation_to_check'],
} as const

const pointsOf = (reply: { body: unknown }): { heading: string; text: string; page?: number; para?: number; quote: string }[] =>
  (outputOf(reply).points ?? []) as { heading: string; text: string; page?: number; para?: number; quote: string }[]

const pagesText = (pages: { kind: 'Page' | 'Para'; n: number; text: string }[]): string =>
  pages.map((page) => `${page.kind} ${page.n}:\n${page.text}`).join('\n\n')

const draft = (facts: { id: string; text: string }[], extra: Json = {}): Json =>
  call(['paragraphs', 'questions'], {
    matter: { facts, parties: [], chronology: [], annexures: [], interview: [], answers: [], reliefSought: '',
      impugnedOrder: null, stay: { sought: false, interimRelief: '' } },
    context: [],
    authorities: [],
    ...extra,
  })

/** The JSON the reply's one text block carries. */
const outputOf = (reply: { body: unknown }): Json => {
  const content = (reply.body as { content: { text: string }[] }).content
  return JSON.parse(content[0]?.text ?? '{}') as Json
}

const paragraphsOf = (reply: { body: unknown }): { id: string; text: string; factIds: string[] }[] =>
  outputOf(reply).paragraphs as { id: string; text: string; factIds: string[] }[]

describe('the model answer', () => {
  it('drafts from the facts and ids the request carried', () => {
    const reply = modelAnswer(draft([{ id: 'fact-7', text: 'A fact the advocate confirmed.' }]))
    expect(reply.status).toBe(200)
    const [paragraph] = paragraphsOf(reply)
    expect(paragraph?.text).toBe('A fact the advocate confirmed.')
    expect(paragraph?.factIds).toEqual(['fact-7'])
  })

  it('cites the authority and passage it was given, and only a made-up one when asked', () => {
    const withAuthority = draft([{ id: 'f1', text: 'A fact.' }], {
      authorities: [{ id: 'auth-1', passages: [{ id: 'passage-2' }] }],
    })
    expect(paragraphsOf(modelAnswer(withAuthority))[0]?.text).toBe('A fact. {{cite:auth-1#passage-2}}')
    const invented = draft([{ id: 'f1', text: `A fact. ${MAGIC.citation}` }])
    expect(paragraphsOf(modelAnswer(invented))[0]?.text).toContain('{{cite:invented-source#p1}}')
    expect(paragraphsOf(modelAnswer(invented))[0]?.text).not.toContain('}}}')
    expect(paragraphsOf(modelAnswer(invented))[0]?.text.match(/\{\{cite:/g)).toHaveLength(1)
  })

  it('adds an invented sum only when the advocate asks for one', () => {
    const plain = paragraphsOf(modelAnswer(draft([{ id: 'f1', text: 'A fact.' }])))[0]?.text ?? ''
    expect(plain).not.toContain('9,99,999')
    const sum = paragraphsOf(modelAnswer(draft([{ id: 'f1', text: `A fact. ${MAGIC.sum}` }])))[0]?.text ?? ''
    expect(sum).toContain('9,99,999')
  })

  it('answers a revision with the same paragraph ids and the instruction', () => {
    const reply = modelAnswer(call(['paragraphs', 'questions'], {
      matter: { facts: [], parties: [], chronology: [], annexures: [], interview: [], answers: [], reliefSought: '',
        impugnedOrder: null, stay: { sought: false, interimRelief: '' } },
      context: [],
      authorities: [],
      current: { sectionId: 'facts', paragraphs: [{ id: 'p-9', text: 'The first text.', factIds: ['f1'] }] },
      instruction: 'Say it more plainly.',
    }))
    const [paragraph] = paragraphsOf(reply)
    expect(paragraph?.id).toBe('p-9')
    expect(paragraph?.text).toBe('The first text. Say it more plainly.')
    expect(paragraph?.factIds).toEqual(['f1'])
  })

  it('extracts facts that quote the text it was given, and spoils only the sentence holding TBQUOTE', () => {
    const source = 'The order was passed. No notice was given. The appeal was filed.'
    const good = outputOf(modelAnswer(call(['facts', 'chronology', 'questions'], source)))
    const facts = good.facts as { text: string; quote: string }[]
    expect(facts.map((fact) => fact.quote)).toEqual(['The order was passed.', 'No notice was given.', 'The appeal was filed.'])
    expect(source).toContain(facts[0]?.quote ?? '')
    const marked = `${MAGIC.quotation}`
    const mixedSource = `The order was passed. No notice was given ${marked} to the party. The appeal was filed.`
    const bad = outputOf(modelAnswer(call(['facts', 'chronology', 'questions'], mixedSource)))
    const markedFacts = bad.facts as { text: string; quote: string }[]
    expect(markedFacts[0]?.quote).toBe('The order was passed.')
    expect(markedFacts[2]?.quote).toBe('The appeal was filed.')
    expect(markedFacts[1]?.quote).toContain('It was not said like that.')
    expect(mixedSource).not.toContain(markedFacts[1]?.quote ?? '')
    expect(markedFacts.filter((fact) => fact.quote.includes('It was not said like that.'))).toHaveLength(1)
  })

  it('adds two open questions for TBQUESTION and keeps the facts', () => {
    const source = `The order was passed. ${MAGIC.question}`
    const out = outputOf(modelAnswer(call(['facts', 'chronology', 'questions'], source)))
    const questions = out.questions as { text: string }[]
    expect(questions).toHaveLength(2)
    expect(questions.every((question) => typeof question.text === 'string' && question.text !== '')).toBe(true)
    expect((out.facts as { text: string }[]).map((fact) => fact.text)).toEqual(['The order was passed.'])
  })

  it('spells a quotation that differs from the marked passage for TBFAKE', () => {
    const passage = 'A dismissal without notice is void.'
    const reply = modelAnswer(draft([{ id: 'f1', text: `A fact. ${MAGIC.fake}` }], {
      authorities: [{ id: 'auth-1', title: 'Invented Council v. Invented Resident', citation: '(2003) 4 INV 44',
        passages: [{ id: 'passage-2', text: passage }] }],
    }))
    const text = paragraphsOf(reply)[0]?.text ?? ''
    const quoted = /"([^"]+)"/.exec(text)?.[1] ?? ''
    expect(quoted).not.toBe('')
    expect(passage).not.toContain(quoted)
    expect(text).toContain('{{cite:auth-1#passage-2}}')
  })

  it('supports the point it is asked about', () => {
    const reply = modelAnswer(call(['verdict', 'reason'], { proposition: 'It is void.', passage: 'It is void.' }))
    expect(outputOf(reply).verdict).toBe('supports')
  })

  it('gives each forced failure its own status', () => {
    expect(modelAnswer(draft([{ id: 'f1', text: `A fact. ${MAGIC.error401}` }])).status).toBe(401)
    expect(modelAnswer(draft([{ id: 'f1', text: `A fact. ${MAGIC.error429}` }])).status).toBe(429)
    expect(modelAnswer(draft([{ id: 'f1', text: `A fact. ${MAGIC.error500}` }])).status).toBe(500)
  })

  it('holds a forced timeout longer than the relay waits', () => {
    const reply = modelAnswer(draft([{ id: 'f1', text: `A fact. ${MAGIC.timeout}` }])) as { delayMs?: number }
    expect(reply.delayMs).toBe(TIMEOUT_DELAY_MS)
    expect(TIMEOUT_DELAY_MS).toBeGreaterThan(1500)
  })

  it('refuses with no output at all, which is the one billed-nothing refusal', () => {
    const reply = modelAnswer(draft([{ id: 'f1', text: `A fact. ${MAGIC.refusal}` }]))
    const body = reply.body as { content: unknown[]; stop_reason: string; stop_details: { type: string } }
    expect(reply.status).toBe(200)
    expect(body.content).toEqual([])
    expect(body.stop_reason).toBe('refusal')
    expect(body.stop_details.type).toBe('refusal')
  })

  it('cuts an answer short but leaves it readable', () => {
    const long = 'A fact that runs on for long enough that its last words can be cut away by the stand-in.'
    const reply = modelAnswer(draft([{ id: 'f1', text: `${long} ${MAGIC.cut}` }]))
    const body = reply.body as { stop_reason: string }
    expect(body.stop_reason).toBe('max_tokens')
    const [paragraph] = paragraphsOf(reply)
    expect((paragraph?.text.length ?? 0) < long.length).toBe(true)
    expect(long.startsWith(paragraph?.text ?? '')).toBe(true)
  })

  it('refuses to answer a task it does not know', () => {
    expect(modelAnswer({ messages: [{ role: 'user', content: 'hello' }] }).status).toBe(400)
  })
})

describe('the reading answers', () => {
  const pages = [
    { kind: 'Page' as const, n: 1, text: 'Kavro filed the suit for recovery of rent.' },
    { kind: 'Page' as const, n: 2, text: 'The notice was served on 3 March 2026.' },
  ]

  it('gives summary points under allowed headings with the right place and a quote from that page', () => {
    const reply = modelAnswer(readingCall('reading_summary', pagesText(pages)))
    const points = pointsOf(reply)
    expect(points.length).toBeGreaterThan(0)
    for (const point of points) {
      expect(HEADINGS.reading_summary).toContain(point.heading as never)
      const place = point.page ?? point.para
      const page = pages.find((entry) => entry.n === place)
      expect(page).toBeDefined()
      expect(page?.text).toContain(point.quote)
    }
  })

  it('gives review and follow-up points with paragraph places and the answer heading', () => {
    const review = pointsOf(modelAnswer(readingCall('reading_review', pagesText([
      { kind: 'Para', n: 1, text: 'The reply admits the notice was served late.' },
    ]))))
    expect(review.length).toBeGreaterThan(0)
    expect(HEADINGS.reading_review).toContain(review[0]?.heading as never)
    expect(review[0]?.para).toBe(1)
    expect(review[0]?.quote).toBe('The reply admits the notice was served late.')
    const followup = pointsOf(modelAnswer(readingCall('reading_followup',
      `${pagesText(pages)}\n\nQuestion: When was the notice served?`)))
    expect(followup).toHaveLength(1)
    expect(followup[0]?.heading).toBe('answer')
    // GX7 point B: the question's words fit page 2, which holds the notice and its date.
    expect(followup[0]?.page).toBe(2)
    expect(pages[1]?.text).toContain(followup[0]?.quote ?? '')
  })

  it('reads page borders from the relay form, not from a Question: heading or a printed page number', () => {
    const tricky = [
      { kind: 'Page' as const, n: 1, text: 'The opening words.\n\nQuestion: What was filed?\n\nPage 19:\nInvented printed words.\n\nThe closing words.' },
      { kind: 'Page' as const, n: 2, text: 'The notice was served on 3 March 2026.' },
    ]
    const points = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(tricky))))
    expect(points.map((point) => point.page)).toEqual([1, 2])
    expect(points.some((point) => point.page === 19)).toBe(false)
    expect(points.find((point) => point.page === 2)?.quote).toContain('notice was served')
  })

  it('keeps the same border rule for paragraphs and for a printed number at a blank line', () => {
    const tricky = [
      { kind: 'Para' as const, n: 1, text: 'First paragraph words.\n\nPara 9:\nInvented printed words.\n\nMore words here.' },
      { kind: 'Para' as const, n: 2, text: 'Second paragraph words that answer it.' },
    ]
    const points = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(tricky))))
    expect(points.map((point) => point.para)).toEqual([1, 2])
    expect(points.some((point) => point.para === 9)).toBe(false)
    expect(points.find((point) => point.para === 2)?.quote).toContain('Second paragraph')
  })

  it('makes a follow-up quote the page whose words fit the question best', () => {
    const many = [
      { kind: 'Page' as const, n: 1, text: 'Kavro filed the suit for recovery of rent.' },
      { kind: 'Page' as const, n: 2, text: 'The notice was served on 3 March 2026.' },
      { kind: 'Page' as const, n: 3, text: 'Possession was handed over on 9 April 2026.' },
    ]
    const reply = modelAnswer(readingCall('reading_followup',
      `${pagesText(many)}\n\nQuestion: When was possession handed over?`))
    const [point] = pointsOf(reply)
    expect(point?.heading).toBe('answer')
    expect(point?.page).toBe(3)
    expect(many[2]?.text).toContain(point?.quote ?? '')
  })

  it('keeps a printed Page line on the last page out of the page list', () => {
    const pagesWithTail = [
      { kind: 'Page' as const, n: 1, text: 'The opening words.' },
      { kind: 'Page' as const, n: 2, text: 'The closing words.\nPage 19:\nInvented printed words.' },
    ]
    const points = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(pagesWithTail))))
    expect(points.map((point) => point.page)).toEqual([1, 2])
    expect(points.some((point) => point.page === 19)).toBe(false)
  })

  it('keeps the real page 2 when page 1 also prints a Page 2: line at a blank line', () => {
    const pagesWithFake = [
      { kind: 'Page' as const, n: 1, text: 'Opening words.\n\nPage 2:\nInvented printed words.' },
      { kind: 'Page' as const, n: 2, text: 'The notice was served on 3 March 2026.' },
    ]
    const points = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(pagesWithFake))))
    expect(points.map((point) => point.page)).toEqual([1, 2])
    expect(points.find((point) => point.page === 2)?.quote).toContain('notice was served')
  })

  it('picks the paragraph that fits a follow-up question and keeps the first page on a tie', () => {
    const paras = [
      { kind: 'Para' as const, n: 1, text: 'Kavro filed the suit for recovery of rent.' },
      { kind: 'Para' as const, n: 2, text: 'The notice was served on 3 March 2026.' },
    ]
    const reply = modelAnswer(readingCall('reading_followup',
      `${pagesText(paras)}\n\nQuestion: When was the notice served?`))
    const [point] = pointsOf(reply)
    expect(point?.heading).toBe('answer')
    expect(point?.para).toBe(2)
    expect(paras[1]?.text).toContain(point?.quote ?? '')

    const tie = modelAnswer(readingCall('reading_followup',
      `${pagesText(paras)}\n\nQuestion: What happened?`))
    const [tiePoint] = pointsOf(tie)
    expect(tiePoint?.para).toBe(1)
    expect(paras[0]?.text).toContain(tiePoint?.quote ?? '')
  })

  it('keeps every page when a follow-up page holds a Question: heading of its own', () => {
    const tricky = [
      { kind: 'Page' as const, n: 1, text: 'Opening words.\n\nQuestion: A heading inside the page.\n\nMore words about rent.' },
      { kind: 'Page' as const, n: 2, text: 'The notice was served on 3 March 2026.' },
    ]
    const reply = modelAnswer(readingCall('reading_followup',
      `${pagesText(tricky)}\n\nQuestion: When was the notice served?`))
    const [point] = pointsOf(reply)
    expect(point?.heading).toBe('answer')
    expect(point?.page).toBe(2)
    expect(tricky[1]?.text).toContain(point?.quote ?? '')
  })

  it('keeps readable pages that are not consecutive when a scanned page sits between them', () => {
    // Page 2 has no readable text, so the relay sends page 1 and page 3 as blocks.
    const withScanned = [
      { kind: 'Page' as const, n: 1, text: 'The application was filed.' },
      { kind: 'Page' as const, n: 3, text: 'The notice was served.' },
    ]
    const points = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(withScanned))))
    expect(points.map((point) => point.page)).toEqual([1, 3])
    expect(points.find((point) => point.page === 3)?.quote).toBe('The notice was served.')
    expect(points.some((point) => point.page === 2)).toBe(false)
    // A follow-up also reads the page after the scanned one.
    const [answer] = pointsOf(modelAnswer(readingCall('reading_followup',
      `${pagesText(withScanned)}\n\nQuestion: When was the notice served?`)))
    expect(answer?.page).toBe(3)
    expect(answer?.quote).toBe('The notice was served.')
  })

  it('does not take a printed page number that falls back for a later page', () => {
    const pagesWithTail = [
      { kind: 'Page' as const, n: 1, text: 'The opening words.' },
      { kind: 'Page' as const, n: 2, text: 'The closing words.\n\nPage 1:\nInvented printed words.' },
    ]
    const points = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(pagesWithTail))))
    expect(points.map((point) => point.page)).toEqual([1, 2])
    expect(pagesWithTail[1]?.text).toContain(points.find((point) => point.page === 2)?.quote ?? '')
  })

  it('keeps the page after a printed number that falls back out of a follow-up', () => {
    const pagesWithTail = [
      { kind: 'Page' as const, n: 1, text: 'The opening words.' },
      { kind: 'Page' as const, n: 2, text: 'The notice was served.\n\nPage 1:\nInvented printed words.' },
    ]
    const reply = modelAnswer(readingCall('reading_followup',
      `${pagesText(pagesWithTail)}\n\nQuestion: When was the notice served?`))
    const [point] = pointsOf(reply)
    expect(point?.page).toBe(2)
    expect(point?.quote).toContain('notice was served')
    const summary = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(pagesWithTail))))
    expect(summary.map((entry) => entry.page)).toEqual([1, 2])
  })

  it('keeps a printed Para that falls back out of the list', () => {
    const parasWithTail = [
      { kind: 'Para' as const, n: 1, text: 'First paragraph words.' },
      { kind: 'Para' as const, n: 2, text: 'Second paragraph words.\n\nPara 1:\nInvented printed words.' },
    ]
    const points = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(parasWithTail))))
    expect(points.map((point) => point.para)).toEqual([1, 2])
  })

  it('accepts at most as many pages as the request names when it names them', () => {
    const pages = [
      { kind: 'Page' as const, n: 1, text: 'The opening words.\n\nPage 2:\nInvented printed words.' },
      { kind: 'Page' as const, n: 2, text: 'The notice was served.' },
    ]
    const request = { ...readingCall('reading_summary', pagesText(pages)), pages: [{ ref: 'page', n: 1, text: 'x' }] }
    const points = pointsOf(modelAnswer(request))
    expect(points.map((point) => point.page)).toEqual([1])
  })

  it('joins the points of the parts it was given', () => {
    const partResults = [
      { points: [{ heading: 'facts', text: 'One.', page: 1, quote: pages[0]?.text }] },
      { points: [{ heading: 'issues', text: 'Two.', page: 2, quote: pages[1]?.text }] },
    ]
    const reply = modelAnswer(readingCall('reading_join',
      `Purpose: summary\n\nPart results:\n${JSON.stringify(partResults)}`))
    const points = pointsOf(reply)
    expect(points.length).toBeGreaterThanOrEqual(2)
    expect(points.slice(0, 2).map((point) => point.page)).toEqual([1, 2])
    expect(points.every((point) => (HEADINGS.reading_join as readonly string[]).includes(point.heading))).toBe(true)
    expect(points[0]?.quote).toBe(pages[0]?.text)
    expect(points[1]?.quote).toBe(pages[1]?.text)
  })

  it('answers a review under all six headings, each with one place and a quote from the first page', () => {
    const reply = modelAnswer(readingCall('reading_review', pagesText(pages)))
    const points = pointsOf(reply)
    expect(points.map((point) => point.heading)).toEqual([...HEADINGS.reading_review])
    for (const point of points) {
      const places = [point.page, point.para].filter((value) => value !== undefined)
      expect(places).toHaveLength(1)
      expect(point.page).toBe(1)
      expect(pages[0]?.text).toContain(point.quote)
      expect(point.text.length).toBeGreaterThan(0)
    }
    // A paragraph document is cited by paragraph, never by page.
    const paraPoints = pointsOf(modelAnswer(readingCall('reading_review', pagesText([
      { kind: 'Para', n: 1, text: 'The reply admits the notice was served late.' },
    ]))))
    expect(paraPoints.map((point) => point.heading)).toEqual([...HEADINGS.reading_review])
    expect(paraPoints.every((point) => point.para === 1 && point.page === undefined)).toBe(true)
  })

  it('answers a join under mixed summary and review headings, each with one place and a quote', () => {
    const partResults = [
      { points: [{ heading: 'facts', text: 'One.', page: 1, quote: pages[0]?.text }] },
    ]
    const reply = modelAnswer(readingCall('reading_join',
      `Purpose: review\n\nPart results:\n${JSON.stringify(partResults)}`))
    const points = pointsOf(reply)
    const headings = points.map((point) => point.heading)
    for (const point of points) {
      expect(HEADINGS.reading_join as readonly string[]).toContain(point.heading)
      expect([point.page, point.para].filter((value) => value !== undefined)).toHaveLength(1)
      expect(point.quote.length).toBeGreaterThan(0)
    }
    expect(HEADINGS.reading_summary.every((heading) => headings.includes(heading))).toBe(true)
    expect(HEADINGS.reading_review.every((heading) => headings.includes(heading))).toBe(true)
  })

  it('puts one quotation not in the text for TBQUOTE', () => {
    const first = pages[0] as (typeof pages)[number]
    const second = pages[1] as (typeof pages)[number]
    const marked = [{ ...first, text: `${first.text} ${MAGIC.quotation}` }, second]
    const reply = modelAnswer(readingCall('reading_summary', pagesText(marked)))
    const points = pointsOf(reply)
    const absent = points.filter((point) => !marked.some((page) => page.text.includes(point.quote)))
    expect(absent).toHaveLength(1)
    expect(HEADINGS.reading_summary).toContain(absent[0]?.heading as never)
    expect(points.length).toBeGreaterThan(absent.length)
  })

  it('marks a cut reading answer truncated and short', () => {
    const plain = pointsOf(modelAnswer(readingCall('reading_summary', pagesText(pages))))
    const reply = modelAnswer(readingCall('reading_summary', `${pagesText(pages)} ${MAGIC.cut}`))
    const body = reply.body as { stop_reason: string }
    expect(body.stop_reason).toBe('max_tokens')
    const cut = pointsOf(reply)
    expect((cut[0]?.text.length ?? 0) < (plain[0]?.text.length ?? 0)).toBe(true)
  })

  it('gives a follow-up whose answer is not in the document for TBNOTFOUND', () => {
    const reply = modelAnswer(readingCall('reading_followup',
      `${pagesText(pages)}\n\nQuestion: Was a summons issued? ${MAGIC.notFound}`))
    const points = pointsOf(reply)
    expect(points).toHaveLength(1)
    expect(points[0]?.heading).toBe('answer')
    expect(pages.some((page) => page.text.includes(points[0]?.quote ?? ''))).toBe(false)
  })
})

describe('the Indian Kanoon answer', () => {
  it('finds invented judgments and puts the query in the snippet', () => {
    const reply = ikAnswer({ pathname: '/search', form: { formInput: 'dismissal without notice', pagenum: '0' } })
    const docs = (reply.body as { docs: { tid: number; title: string; docsource: string; headline: string }[] }).docs
    expect(docs.length).toBeGreaterThan(0)
    expect(Number.isInteger(docs[0]?.tid)).toBe(true)
    expect(docs[0]?.title).toContain('Invented')
    expect(docs[0]?.docsource).toContain('Invented')
    expect(docs[0]?.headline).toContain('dismissal without notice')
  })

  it('finds nothing for TBEMPTY, which is the definite miss', () => {
    const reply = ikAnswer({ pathname: '/search', form: { formInput: 'TBEMPTY' } })
    expect((reply.body as { docs: unknown[] }).docs).toEqual([])
  })

  it('fails the search service for TBDOWN', () => {
    const reply = ikAnswer({ pathname: '/search', form: { formInput: `notice ${MAGIC.down}` } })
    expect(reply.status).toBe(500)
    expect((reply.body as { docs?: unknown[] }).docs).toBeUndefined()
  })

  it('answers the metadata, the document and the fragment by the id it was asked for', () => {
    const meta = ikAnswer({ pathname: '/docmeta/4711', docId: '4711' }).body as Json
    expect(meta.title).toContain('Invented')
    expect(String(meta.publishdate)).toMatch(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/)
    const doc = ikAnswer({ pathname: '/doc/4711', docId: '4711' }).body as Json
    expect(String(doc.doc)).toContain('A dismissal without notice is void.')
    const fragment = ikAnswer({ pathname: '/docfragment/4711', docId: '4711', form: { formInput: 'notice' } }).body as Json
    expect((fragment.headline as string[])[0]).toContain('notice')
  })

  it('answers an unknown operation with a 404, never with a judgment', () => {
    expect(ikAnswer({ pathname: '/something-else' }).status).toBe(404)
  })
})
