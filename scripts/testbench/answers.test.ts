// The stand-in services' answers, held to the shapes the relay's adapters read. No sockets: answers.mjs is pure
// so every case can be asked for directly, including the ones a screen would need a fault to show.
import { describe, expect, it } from 'vitest'
import { ikAnswer, MAGIC, modelAnswer, TIMEOUT_DELAY_MS } from './answers.mjs'

type Json = Record<string, unknown>

/** A Messages call whose schema names the fields of the task, as the relay builds it. */
const call = (fields: string[], user: unknown): Json => ({
  model: 'bench-model',
  max_tokens: 700,
  system: 'placeholder',
  messages: [{ role: 'user', content: typeof user === 'string' ? user : JSON.stringify(user) }],
  output_config: { format: { schema: { type: 'object', properties: Object.fromEntries(fields.map((f) => [f, { type: 'string' }])) } } },
})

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

  it('extracts facts that quote the text it was given, and a wrong quotation when asked', () => {
    const source = 'The order was passed. No notice was given.'
    const good = outputOf(modelAnswer(call(['facts', 'chronology', 'questions'], source)))
    const facts = good.facts as { text: string; quote: string }[]
    expect(facts.map((fact) => fact.quote)).toEqual(['The order was passed.', 'No notice was given.'])
    expect(source).toContain(facts[0]?.quote ?? '')
    const bad = outputOf(modelAnswer(call(['facts', 'chronology', 'questions'], `${source} ${MAGIC.quotation}`)))
    const wrong = (bad.facts as { quote: string }[])[0]?.quote ?? ''
    expect(source).not.toContain(wrong)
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
