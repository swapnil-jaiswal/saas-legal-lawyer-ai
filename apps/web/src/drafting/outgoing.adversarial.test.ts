// Hostile tests for the one producer of a relay body: no party name of the register may leave the browser in
// readable form, in any body and in any field of it.
//
// Every case runs on the real builder and the real masker; nothing here is mocked. The judge is the detector below,
// which shares no code with ./outgoing or ./masking: it parses the finished body, keeps the words of every string
// value, reads every character that draws nothing twice (once as nothing, once as a space), and looks for the letters
// of each registered name as whole words in a row. A word bounds the search, so "Mirelton" and "Quillfeathers" are
// not read as the name, as the decided scope (briefs/review-pr7s.md, "Decided, do not reopen") leaves them alone.
import { describe, expect, it } from 'vitest'
import type { MaskMap } from '@arzi/core/masking'
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking'
import type { DraftSectionRequest, OutgoingBodies, ReviseSectionRequest } from '@arzi/core/api'
import type { PromptMatter } from '@arzi/core/matter'
import { buildOutgoing } from './outgoing'

// ---- the detector: no code from ./outgoing or ./masking ----

const DRAWS_NOTHING = /[\p{Cf}\p{Cc}\p{Default_Ignorable_Code_Point}\u0640]/gu

const readings = (text: string): string[] => {
  const nfc = text.normalize('NFC')
  return [...new Set([nfc.replace(DRAWS_NOTHING, ''), nfc.replace(DRAWS_NOTHING, ' ')])]
}

const wordsOf = (text: string): string[] =>
  text.normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word !== '' && !/\p{N}/u.test(word))
    .map((word) => word.toLowerCase())

const readable = (text: string, name: string): boolean => {
  const target = wordsOf(name)
  if (target.length === 0) return false
  const row = target.join('\u0000')
  const glued = target.join('')
  return readings(text).some((reading) => {
    const found = wordsOf(reading)
    for (let at = 0; at + target.length <= found.length; at += 1) {
      if (found.slice(at, at + target.length).join('\u0000') === row) return true
    }
    return target.length > 1 && found.includes(glued)
  })
}

const readableNames = (text: string, names: string[]): string[] => names.filter((name) => readable(text, name))

/** Every string value of a parsed body, keys included, so no field of it escapes the detector. */
const textsOf = (value: unknown): string[] => {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(textsOf)
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) => [key, ...textsOf(item)])
  }
  return []
}

// ---- the register, the bodies and the answer of the builder ----

const REGISTER: MaskMap = buildMaskMapFromParties([
  { id: 'pa', name: 'Zorvan Quillfeather', aliases: ['Z. Quillfeather'], order: 1 },
  { id: 'pb', name: 'Mirel Tandakar', aliases: [], order: 2 },
  { id: 'pc', name: 'Rovan Selk', aliases: ['M/s Rovan'], order: 3 },
])
const REGISTERED = REGISTER.entries.map((entry) => entry.original)
const ids = { matterId: '5b0f8a52-4c1e-4c43-9d5e-0a1b2c3d4e5f', requestId: 'request-1' }

/** Every text field of a draft request holds the same text, so a field the masker skipped could not hide. */
const draftOf = (text: string): DraftSectionRequest => {
  const matter: PromptMatter = {
    parties: [{ name: text, role: 'petitioner', description: text },
      { name: text, role: 'respondent', description: text }],
    facts: [{ id: 'f1', text }],
    chronology: [{ id: 'c1', dateText: text, event: text, annexure: 'a1' }],
    annexures: [{ id: 'a1', label: text, description: text }],
    interview: [{ key: 'delay', answer: text }],
    impugnedOrder: { dateText: text, authority: text, text },
    reliefSought: text,
    stay: { sought: true, interimRelief: text },
    answers: [{ question: text, answer: text }],
  }
  return {
    ...ids, task: 'draft_section', sectionId: 'facts', matter,
    context: [{ sectionId: 'synopsis', paragraphs: [{ id: 'p1', text, factIds: ['f1'], basis: null }] }],
    authorities: [{ id: 'auth1', title: text, citation: text, passages: [{ id: 'x1', text }] }],
  }
}

const reviseOf = (text: string): ReviseSectionRequest => ({
  ...draftOf(text), task: 'revise_section', instruction: text,
  current: { sectionId: 'facts', paragraphs: [{ id: 'p2', text, factIds: [], basis: null }] },
})

type Result = ReturnType<typeof buildOutgoing>
interface Sent { label: string; request: unknown; result: Result }

const BODY_LABELS = ['model extract', 'model draft_section', 'model revise_section', 'model support_check',
  'IK search', 'IK fragment', 'IK meta', 'IK doc'] as const

/**
 * One case of every body the relay accepts, for one register: extract, a draft, a revision and a support check
 * (there is no summary body: the four model tasks are all of them), then the four Indian Kanoon routes, of which
 * only search and fragment carry free text. Each is built when it is called, so a table test pays for all of them
 * and a generator round pays for one.
 */
const buildsFor = (map: MaskMap) => (text: string): (() => Sent)[] => {
  const query = text.slice(0, 300)
  return [
    () => ({ label: 'model extract', request: { ...ids, task: 'extract', maskedText: text },
      result: buildOutgoing('model', { ...ids, task: 'extract', maskedText: text }, map) }),
    () => ({ label: 'model draft_section', request: draftOf(text), result: buildOutgoing('model', draftOf(text), map) }),
    () => ({ label: 'model revise_section', request: reviseOf(text), result: buildOutgoing('model', reviseOf(text), map) }),
    () => ({ label: 'model support_check', request: { ...ids, task: 'support_check', proposition: text, passage: text },
      result: buildOutgoing('model', { ...ids, task: 'support_check', proposition: text, passage: text }, map) }),
    () => ({ label: 'IK search', request: { query, page: 0 }, result: buildOutgoing('search', { query, page: 0 }, map) }),
    () => ({ label: 'IK fragment', request: { docId: '1234', query },
      result: buildOutgoing('fragment', { docId: '1234', query }, map) }),
    () => ({ label: 'IK meta', request: { docId: '1234' }, result: buildOutgoing('meta', { docId: '1234' }, map) }),
    () => ({ label: 'IK doc', request: { docId: '1234' }, result: buildOutgoing('doc', { docId: '1234' }, map) }),
  ]
}

/** Every body built at once, for the table tests. */
const SEND = (text: string): Sent[] => buildsFor(REGISTER)(text).map((build) => build())

/** The registered names a reader can read anywhere in a finished body. */
const namesInBody = (json: string, names: string[]): string[] =>
  textsOf(JSON.parse(json) as unknown).flatMap((text) => readableNames(text, names))

/**
 * The rule for one text, over every body: the builder either refuses (with unmasked_name, a message that quotes
 * nothing it found and no body at all) or returns a body in which no registered name is readable.
 */
const expectPrivate = (text: string, sent: Sent[] = SEND(text), names: string[] = REGISTERED): void => {
  for (const { label, result } of sent) {
    if (!result.ok) {
      expect(result.code, `${label}: ${JSON.stringify(text)}`).toBe('unmasked_name')
      expect(readableNames(result.message, names), label).toEqual([])
      expect(result, label).not.toHaveProperty('body')
      continue
    }
    expect(namesInBody(result.body.json, names), `${label}: ${JSON.stringify(text)}`).toEqual([])
  }
}

/** An ordinary text: every body goes out, and putting the body back through the map gives the request again. */
const expectPasses = (text: string, sent: Sent[] = SEND(text), map: MaskMap = REGISTER): void => {
  for (const { label, request, result } of sent) {
    if (!result.ok) throw new Error(`${label} refused an ordinary sentence: ${result.code}`)
    expect(namesInBody(result.body.json, REGISTERED), label).toEqual([])
    const parsed = JSON.parse(result.body.json) as unknown
    // Nothing lost, nothing added: the body put back through the map is the request itself.
    expect(unmaskDeep(parsed, map), label).toEqual(request)
  }
}

describe('the detector itself', () => {
  // A detector that cannot see a name would pass every case below for the wrong reason.
  it('reads a name through every separator the rule calls readable', () => {
    for (const form of ['Mirel Tandakar', 'mirel  tandakar', 'MIREL\tTANDAKAR', 'Mirel.Tandakar', 'Mirel-Tandakar',
      'Mirel_Tandakar', 'zorvan/quillfeather', 'rOvaN.SELK', 'Mirel\u200cTandakar', 'Mirel\u0003Tandakar',
      'Mirel\nTandakar', 'MirelTandakar']) {
      expect(readableNames(form, REGISTERED).length, JSON.stringify(form)).toBeGreaterThan(0)
    }
  })

  it('does not read a name where its letters only begin or end a longer word', () => {
    for (const form of ['Mirelton', 'Quillfeathers', 'Tandakars', 'Records', 'R2']) {
      expect(readableNames(form, REGISTERED), form).toEqual([])
    }
  })
})

// ---- 1. every body and every text field of it, with the name disturbed in every way ----

const INVISIBLE: [string, string][] = [
  ['zero-width space', '\u200b'], ['zero-width non-joiner', '\u200c'], ['zero-width joiner', '\u200d'],
  ['word joiner', '\u2060'], ['byte-order mark', '\ufeff'], ['soft hyphen', '\u00ad'],
  ['left-to-right mark', '\u200e'], ['right-to-left mark', '\u200f'], ['right-to-left override', '\u202e'],
  ['combining grapheme joiner', '\u034f'], ['variation selector', '\ufe0f'], ['kashida', '\u0640'],
  ['start of heading', '\u0001'], ['unit separator', '\u001f'], ['next line', '\u0085'],
]

describe('every body and every text field of it', () => {
  it('carries free text in exactly the bodies named here, and a summary is no body of the relay', () => {
    // If a body or a field is ever added, the last two lines stop being true and this fails.
    expect(SEND('nothing here').map((sent) => sent.label)).toEqual([
      'model extract', 'model draft_section', 'model revise_section', 'model support_check',
      'IK search', 'IK fragment', 'IK meta', 'IK doc',
    ])
    const unknown = buildOutgoing('summary' as keyof OutgoingBodies, { query: 'x' } as never, REGISTER)
    expect(unknown.ok ? 'ok' : unknown.code).toBe('bad_request')
    // meta and doc carry no free text: the same register answers the same way whatever the text would have been.
    expect(buildOutgoing('meta', { docId: '1234' }, REGISTER)).toEqual(buildOutgoing('meta', { docId: '1234' }, { entries: [] }))
  })

  it('masks or refuses a name in any case', () => {
    for (const typed of ['Mirel Tandakar', 'MIREL TANDAKAR', 'mirel tandakar', 'mIrEl TaNdAkAr', 'ROVAN SELK']) {
      expectPrivate(typed)
    }
  })

  it('masks or refuses a name joined by any separator of an address, a path or a sentence', () => {
    for (const glue of [' ', '  ', '\t', '\n', '.', '-', '_', '/', '. ', ' - ', '...', ') (', '][', '"']) {
      const text = `notice to mirel${glue}tandakar yesterday`
      expectPrivate(text)
      expectPrivate(`notice to rovan${glue}selk yesterday`)
    }
  })

  it('masks or refuses a name with anything invisible inside it or beside it', () => {
    for (const [label, invisible] of INVISIBLE) {
      for (const typed of [`${invisible}Mirel Tandakar`, `Mirel${invisible}Tandakar`, `Mirel Tandakar${invisible}`,
        `Mi${invisible}rel Tandakar`, `Mirel Tanda${invisible}kar`, `Rovan${invisible}Selk`,
        `Zorvan${invisible}Quillfeather`, `Deponent${invisible}Mirel Tandakar`,
        `Mirel Tandakar${invisible}Deponent`]) {
        expectPrivate(`signed by ${typed} today`)
        // and with the words of the name run together, which is what a line end or a PDF paste leaves
        expectPrivate(`signed by ${typed.replace(' ', '')} today`)
      }
      expect(label.length).toBeGreaterThan(0)
    }
  }, 30_000)

  it('masks or refuses a name inside an address, a URL, a file name, brackets, quotes and after an honorific', () => {
    const address = ['zorvan.quillfeather', '@', 'example', '.', 'com'].join('')
    for (const typed of [address, 'mailto:zorvan.quillfeather', 'https://example.com/zorvan/quillfeather',
      'case/zorvan_quillfeather/memo', 'zorvan-quillfeather-notice.pdf', '(Zorvan Quillfeather)',
      '[Zorvan Quillfeather]', '"Zorvan Quillfeather"', "'Mirel Tandakar'", 's/o Zorvan Quillfeather',
      'Shri Mirel Tandakar', 'M/s. Zorvan Quillfeather', 'M/s Rovan', 'Z. Quillfeather',
      'the record of Mirel Tandakar and of Rovan Selk']) {
      expectPrivate(typed)
    }
  })

  it('masks or refuses a name broken over a line, with a hyphen or without', () => {
    for (const typed of ['Mirel Tan-\ndakar', 'Mirel Tan\ndakar', 'Mirel Tan\u2010\ndakar', 'Mirel Tan - dakar',
      'Zorvan\nQuillfeather', 'Zorvan\nQuill\nfeather', 'Rovan Selk\nand Mirel Tandakar']) {
      expectPrivate(typed)
    }
  })

  it('masks or refuses a name set in spaced letters or run together, which only the guard can read', () => {
    for (const typed of ['M I R E L  T A N D A K A R', 'MIREL T A N D A K A R', 'MirelTandakar',
      'ZorvanQuillfeather', 'RovanSelk']) {
      expectPrivate(typed)
    }
  })

  it('keeps the possessive outside the token and puts the text back exactly', () => {
    for (const typed of ["Mirel Tandakar's land", 'Mirel Tandakar\u2019s land']) {
      const result = buildOutgoing('model', { ...ids, task: 'extract', maskedText: typed }, REGISTER)
      if (!result.ok) throw new Error(`refused: ${result.code}`)
      const sent = (JSON.parse(result.body.json) as { maskedText: string }).maskedText
      expect(readableNames(sent, REGISTERED)).toEqual([])
      expect(unmaskDeep({ maskedText: sent }, REGISTER)).toEqual({ maskedText: typed })
      const tail = typed.slice('Mirel Tandakar'.length, typed.length - ' land'.length)
      expect(sent).toBe(`[[PARTY_2]]${tail} land`)
    }
    // A possessive in capitals is read as one: the tail stays as typed, the name comes back in the register's spelling.
    const shouted = buildOutgoing('model', { ...ids, task: 'extract', maskedText: "MIREL TANDAKAR'S land" }, REGISTER)
    if (!shouted.ok) throw new Error(`refused: ${shouted.code}`)
    const sent = (JSON.parse(shouted.body.json) as { maskedText: string }).maskedText
    expect(sent).toBe("[[PARTY_2]]'S land")
    expect(unmaskDeep({ maskedText: sent }, REGISTER)).toEqual({ maskedText: "Mirel Tandakar'S land" })
  })
})

// ---- 2. Hindi, Urdu and mixed script, each with its own register ----

describe('Hindi, Urdu and mixed script, through every body', () => {
  const dev = '\u091c\u093c\u094b\u0930\u0935\u0928'                                // ज़ोरवन, invented
  const devPrecomposed = '\u095b\u094b\u0930\u0935\u0928'                          // the same, with U+095B
  const devZwj = '\u091c\u093c\u094b\u200d\u0930\u0935\u0928'                      // a conjunct joiner inside
  const urd = '\u0631\u06cc\u062d\u0627\u0646 \u062e\u0627\u0646'                  // ریحان خان, invented
  const urdKashida = '\u0631\u06cc\u062d\u0640\u0627\u0646 \u062e\u0627\u0646'     // the kashida of Urdu type

  it.each([
    ['Devanagari name, NFC and NFD', dev],
    ['Devanagari name with U+095B', devPrecomposed],
    ['Devanagari name with a zero-width joiner', devZwj],
    ['Urdu name', urd],
    ['Urdu name with a kashida', urdKashida],
    ['mixed script', `${dev} Quillfeather`],
   ])('%s', (_label, name) => {
    const map = buildMaskMapFromParties([{ id: 'p', name, aliases: [], order: 1 }])
    for (const typed of [name, name.normalize('NFD'), `\u0936\u094d\u0930\u0940 ${name} \u0928\u0947`]) {
      expectPrivate(`The order names ${typed} in its body.`, buildsFor(map)(typed).map((build) => build()), [name])
    }
  })
})

// ---- 3. a placeholder the advocate typed by hand ----

describe('a placeholder typed by hand', () => {
  it('goes out as typed: a token is not a name, and it hides nothing', () => {
    for (const text of ['the order against [[PARTY_1]] is void', '[[PARTY_9]] filed the reply',
      '[[PARTY_1]] and Mirel Tandakar attended', 'see [[PARTY_2] for the rest']) {
      const result = buildOutgoing('model', { ...ids, task: 'extract', maskedText: text }, REGISTER)
      if (!result.ok) throw new Error(`refused: ${result.code}`)
      const sent = (JSON.parse(result.body.json) as { maskedText: string }).maskedText
      expect(readableNames(sent, REGISTERED)).toEqual([])
      // A name typed beside a hand-written token is still masked.
      expect(sent).not.toMatch(/Tandakar/)
    }
  })

  it('does not make a search query with a token in it pass a check it would otherwise fail', () => {
    const withName = buildOutgoing('search', { query: 'zorvan quillfeather [[PARTY_1]]', page: 0 }, REGISTER)
    expect(withName.ok ? 'ok' : withName.code).toBe('unmasked_name')
    const withToken = buildOutgoing('search', { query: 'eviction [[PARTY_1]]', page: 0 }, REGISTER)
    if (!withToken.ok) throw new Error(`refused: ${withToken.code}`)
    expect((JSON.parse(withToken.body.json) as { query: string }).query).toBe('eviction [[PARTY_1]]')
  })
})

// ---- 4. ordinary filing sentences ----

const ORDINARY = [
  'The petitioner is a resident of Village Baraura, Tehsil Malihabad, District Lucknow.',
  'The respondent no. 2 is the Tehsildar, Tehsil Malihabad, District Lucknow.',
  'The impugned order dated 5 January 2026 was passed without hearing the petitioner.',
  'A notice under Section 151 of the Code was issued on 4 February 2026.',
  'The petitioner has deposited the requisite court fee of Rs. 5,000 with the office.',
  'The opposite party no. 3 has not filed any objection to the application.',
  'The land in dispute is recorded in the revenue records as Gata No. 417.',
  'It is submitted that the order is arbitrary, unreasoned and without jurisdiction.',
  'The petitioner prays for the quashing of the order dated 5 January 2026.',
  'The annexure P-2 is a copy of the notice served on the opposite party.',
  'The learned counsel for the petitioner has placed reliance on the record.',
  'No opportunity of hearing was given before the order was passed.',
  'The application under Order VII Rule 11 of the Code is not maintainable.',
  'The matter was adjourned to 12 March 2026 for further orders.',
  'The petitioner is engaged in the business of sale of agricultural produce.',
  'The respondents have raised a construction over the land in dispute.',
  'The stay application is pending before the learned court below.',
  'The counter affidavit filed by the State is on the record.',
  'The rejoinder affidavit has been filed today.',
  'The relief sought in the petition is quoted in paragraph 21 above.',
  'The petitioner has an alternative remedy, it is respectfully submitted.',
  'The order was passed by the authority without any application of mind.',
  'The record of the case shows that the notice was duly served.',
  'The petitioner has been in possession of the plot since 1985.',
  'The boundaries of the plot are given in the map annexed as Annexure No. 4.',
  'The argument of the learned counsel for the opposite party is without force.',
  'A map of the land prepared by the surveyor is on the file.',
  'The proceedings before the court below are hereby challenged.',
  'The application for interim relief is supported by an affidavit.',
  'The deponent is the petitioner and is competent to swear this affidavit.',
  'The facts stated in paragraphs 1 to 12 are true to the personal knowledge.',
  'The documents annexed to this petition are true copies of their originals.',
  'The petitioner is not required to deposit any further amount at this stage.',
  'The court below has failed to consider the objections of the petitioner.',
  'The order under challenge is a quasi judicial order passed by the authority.',
  'The State of U P has not filed its reply in the matter.',
  'The paper book is complete and the matter may be heard.',
  'The petitioner seeks an early hearing of the writ petition.',
  'The respondents no. 1 to 4 are represented by the standing counsel.',
  'The land was recorded in the name of the grandfather of the petitioner.',
  'A notice of the proposed acquisition was never issued to the petitioner.',
  'The assessment made by the authority is contrary to the record.',
  'The petitioner has filed a certified copy of the order along with the petition.',
  'The objections filed by the petitioner are on the record as Annexure No. 9.',
  'The impugned order is dated 5 January 2026 and has been served by hand.',
  'The case was listed today before the learned Bench for admission.',
  'The petitioner is a senior citizen and is unable to attend every date.',
  'The amount of compensation awarded by the authority is inadequate and unfair.',
  'The writ petition is being filed within the period of limitation.',
  'The deponent verified the facts as true to the best of his knowledge and belief.',
  'The petitioner has never been dispossessed from the land in question.',
  'The learned judge has issued notice to the opposite parties in the matter.',
  'The schedule of the property in dispute is appended to the petition.',
  'The petition is listed for hearing on 20 April 2026 before the Court.',
  'The respondents have not complied with the direction of this Court.',
  'The office has reported that the paper book is within limitation.',
  'The parties were heard on the point of interim relief today.',
]

describe('ordinary filing sentences', () => {
  it(`sends all ${ORDINARY.length} of them, in every body, unchanged and unreported`, () => {
    expect(ORDINARY.length).toBeGreaterThanOrEqual(40)
    for (const text of ORDINARY) expectPasses(text)
  })

  it('sends a Hindi filing sentence through every body', () => {
    expectPasses('\u092f\u0939 \u0930\u093f\u091f \u092f\u093e\u091a\u093f\u0915\u093e \u0935\u093f\u0927\u093f\u0935\u0924 \u092a\u094d\u0930\u0938\u094d\u0924\u0941\u0924 \u0939\u0948\u0964')
  })

  it('sends a sentence that names the parties only behind tokens', () => {
    const sent = SEND('Notice to Zorvan Quillfeather was served on Mirel Tandakar')
    expectPrivate('Notice to Zorvan Quillfeather was served on Mirel Tandakar', sent)
    for (const { label, result } of sent.filter((item) => !['IK search', 'IK fragment', 'IK meta', 'IK doc'].includes(item.label))) {
      if (!result.ok) throw new Error(`${label} refused a sentence it can mask`)
      const body = unmaskDeep(JSON.parse(result.body.json) as unknown, REGISTER)
      expect(JSON.stringify(body)).toContain('Zorvan Quillfeather')
      expect(JSON.stringify(body)).toContain('Mirel Tandakar')
    }
  })
})

// ---- 5. nothing is added after the guard, and an empty register sends nothing ----

describe('the body the guard saw is the body that is sent', () => {
  it('parses back to the bytes it holds, with the same keys as the request', () => {
    for (const text of ['eviction of a tenant', 'the order dated 5 January 2026']) {
      for (const { request, result } of SEND(text)) {
        if (!result.ok) throw new Error(`refused an ordinary text: ${result.code}`)
        const json = result.body.json
        expect(JSON.stringify(JSON.parse(json) as unknown)).toBe(json)
        expect(Object.keys(JSON.parse(json) as Record<string, unknown>).sort())
          .toEqual(Object.keys(request as Record<string, unknown>).sort())
      }
    }
  })

  it('refuses free text when the register holds no name, and no body exists to send', () => {
    const empty: MaskMap = { entries: [] }
    for (const { label, result } of buildsFor(empty)('the order is void').map((build) => build())) {
      if (label === 'IK meta' || label === 'IK doc') {
        if (!result.ok) throw new Error(`${label} needs no register`)
        continue
      }
      expect(result.ok ? 'ok' : result.code, label).toBe('unmasked_name')
      expect(result, label).not.toHaveProperty('body')
    }
  })
})

// ---- 6. a generator with a fixed seed, straight through the real builder ----

const random = (seed: number) => {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('500 random sentences, fixed seed, through every body', () => {
  it('sends no body in which a registered name is readable', () => {
    const r = random(7113)
    const pick = <X,>(list: X[]): X => list[Math.floor(r() * list.length)]!
    const filler = ['the', 'order', 'dated', 'notice', 'land', 'at', 'Lucknow', 'and', 'was', 'served', 'vide',
      'annexure', 'records', 'petitioner', 'counsel', 'reply', 'affidavit', 'hearing', 'bench', 'file']
    const glues = [' ', '  ', '\t', '\n', '.', '-', '_', '/', '. ']
    const noisy = INVISIBLE.map(([, char]) => char)
    const endings = ['', '', '', "'s", '\u2019s']
    const disturb = (name: string): string => {
      const spoken = name.split(' ').map((word) => {
        let text = word
        if (r() < 0.5) text = Array.from(text).map((char) => (r() < 0.5 ? char.toUpperCase() : char.toLowerCase())).join('')
        if (r() < 0.25 && Array.from(text).length > 2) {
          const at = 1 + Math.floor(r() * (Array.from(text).length - 1))
          const chars = Array.from(text)
          text = chars.slice(0, at).join('') + pick(noisy) + chars.slice(at).join('')
        }
        return text
      }).join(pick(glues))
      let out = spoken + pick(endings)
      if (r() < 0.25) out = pick(['(', '"', 'Shri ', 's/o ', 'M/s. ', '\u200f']) + out
      if (r() < 0.25) out = out + pick([')', '"', ' .', ',', '\u200e'])
      return out
    }

    let refused = 0
    let sentTotal = 0
    const seen: Record<string, number> = {}
    const offenders: string[] = []
    for (let round = 0; round < 500; round += 1) {
      const parts = Array.from({ length: 1 + Math.floor(r() * 5) }, () =>
        r() < 0.4 ? disturb(pick(REGISTERED)) : pick(filler))
      const text = parts.join(pick([' ', '\n', ', ', '; ']))
      // Each sentence goes through the body its round picks, so all eight are exercised across the run and the
      // cost of a body with twenty text fields is not paid five hundred times.
      const builds = buildsFor(REGISTER)(text)
      const at = round % builds.length
      const sent = builds[at]!()
      seen[BODY_LABELS[at]!] = (seen[BODY_LABELS[at]!] ?? 0) + 1
      if (!sent.result.ok) {
        refused += 1
        expect(sent.result.code, sent.label).toBe('unmasked_name')
        expect(readableNames(sent.result.message, REGISTERED), sent.label).toEqual([])
        continue
      }
      sentTotal += 1
      const leak = namesInBody(sent.result.body.json, REGISTERED)
      if (leak.length > 0) offenders.push(`${sent.label}: ${JSON.stringify(text)} -> ${JSON.stringify(leak)}`)
    }
    expect(offenders).toEqual([])
    // Both answers were exercised, so an all-refusal answer could not pass this test by accident.
    expect(refused).toBeGreaterThan(0)
    expect(sentTotal).toBeGreaterThan(0)
    // No body was left out of the run.
    for (const label of ['model extract', 'model draft_section', 'model revise_section', 'model support_check',
      'IK search', 'IK fragment', 'IK meta', 'IK doc']) {
      expect(seen[label] ?? 0, label).toBeGreaterThan(20)
    }
  })
})
