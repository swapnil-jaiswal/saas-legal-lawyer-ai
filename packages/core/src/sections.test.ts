// Expects ./sections to export SECTION_CATALOGUE, toPromptMatter, buildSectionRequest, appendRevision, numberingInput (types in ./signatures)
import { describe, expect, it } from 'vitest'
import type * as S from './signatures'
import type { MatterBodyV1, ModelSectionId, Paragraph, SectionDraft, SectionId, SectionRevision, SectionSpec } from './matter'
import type { AuthorityEntry } from './citations'
import { buildMaskMapFromParties, findUnmasked, mask, maskDeep } from './masking'
import { readFileSync } from 'node:fs'
import { HIDDEN_WORD_DESCRIPTION } from './hiddenWords'
import { DEFAULT_TEMPLATE, type CourtTemplate } from './template'

interface SectionsModule {
  SECTION_CATALOGUE: readonly SectionSpec[]; toPromptMatter: S.ToPromptMatterFn; buildSectionRequest: S.BuildSectionRequestFn
  appendRevision: S.AppendRevisionFn; numberingInput: S.NumberingInputFn
}
const modulePath = './sections'
const load = async () => (await import(/* @vite-ignore */ modulePath)) as SectionsModule

const NOW = '2030-02-01T10:00:00Z'
// A made-up citation, put together from its parts at run time so this file holds no citation text.
const cite = (year: number, volume: number, reporter: string, page: number): string =>
  `(${year}) ${volume} ${reporter} ${page}`
const ALL: SectionId[] = ['cause_title', 'synopsis', 'list_of_dates', 'facts', 'grounds', 'prayer', 'affidavit', 'verification',
  'stay_application', 'stay_affidavit']
const para = (id: string, basis: Paragraph['basis'] = null): Paragraph => ({ id, text: `text ${id}`, factIds: ['f1'], basis })
const section = (sectionId: SectionId, paragraphs: Paragraph[], status: SectionDraft['status'] = 'drafted'): SectionDraft =>
  ({ sectionId, status, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const meta = { instruction: null, model: 'm', promptVersion: 'v1', at: NOW }
const entry: AuthorityEntry = { source: 'search', addedAt: NOW, identity: 'found',
  authority: { id: 'a1', ikDocId: '101', title: 'Zorvan Quillfeather v. State', citation: cite(2031, 4, 'SCC', 777), court: 'SC', date: null, fetchedAt: NOW },
  passages: [{ id: 's1', start: 0, end: 5, sha256: 'a'.repeat(64) }, { id: 's2', start: 6, end: 9, sha256: 'b'.repeat(64) }] }

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'raw', reliefSought: 'quash the order',
  stay: { sought: true, interimRelief: 'stay' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'teacher' }],
  facts: [{ id: 'f1', text: 'Confirmed fact', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW },
    { id: 'f2', text: 'Proposed fact', source: 'bare_facts', status: 'proposed', quote: 'x', createdAt: NOW }],
  chronology: [{ id: 'c1', date: '2030-01-15', dateText: '15.01.2030', event: 'Order passed', factIds: ['f1'], annexureId: null, quote: null, status: 'confirmed' },
    { id: 'c2', date: '2030-01-20', dateText: '20.01.2030', event: 'Proposed event', factIds: [], annexureId: null, quote: null, status: 'proposed' }],
  annexures: [], interview: [], sections: {}, earlierProceedingRefs: [], authorities: [entry], confirmations: [],
  questions: [{ id: 'q1', origin: 'model', sectionId: 'facts', text: 'Notice date?', factKey: null, status: 'answered', answer: '03.02.2030',
    createdAt: NOW, answeredAt: NOW },
  { id: 'q2', origin: 'model', sectionId: 'facts', text: 'Open question?', factKey: null, status: 'open', answer: null, createdAt: NOW, answeredAt: null }],
  ...over,
})
const req = (m: MatterBodyV1, sectionId: ModelSectionId,
  instruction: string | null = null) => ({ m, matterId: 'mat-1', sectionId, instruction, requestId: 'req-1',
  passageText: (a: string, p: string) => (a === 'a1' && p === 's1' ? 'fetched passage' : null) })

describe('SECTION_CATALOGUE', () => {
  it('lists every section exactly once', async () => {
    const { SECTION_CATALOGUE } = await load()
    expect(SECTION_CATALOGUE.map((s) => s.id).sort()).toEqual([...ALL].sort())
  })

  it('builds the cause title and list of dates in code and the rest by model', async () => {
    const { SECTION_CATALOGUE } = await load()
    for (const s of SECTION_CATALOGUE) expect(s.source).toBe(s.id === 'cause_title' || s.id === 'list_of_dates' ? 'code' : 'model')
  })

  it('puts stay sections in the stay document and only names known sections as context', async () => {
    const { SECTION_CATALOGUE } = await load()
    for (const s of SECTION_CATALOGUE) {
      expect(s.document).toBe(s.id.startsWith('stay_') ? 'stay' : 'petition')
      for (const c of s.contextFrom) { expect(ALL).toContain(c); expect(c).not.toBe(s.id) }
      expect(Object.keys(s).sort()).toEqual(['contextFrom', 'document', 'id', 'requiresFacts', 'source', 'title'])
    }
  })
})

describe('toPromptMatter', () => {
  it('holds confirmed facts and chronology only', async () => {
    const pm = (await load()).toPromptMatter(matter())
    expect(pm.facts).toEqual([{ id: 'f1', text: 'Confirmed fact' }])
    expect(pm.chronology.map((c) => c.id)).toEqual(['c1'])
    expect(JSON.stringify(pm)).not.toContain('Proposed')
  })

  it('carries answered questions only and keeps real names (masking happens later)', async () => {
    const pm = (await load()).toPromptMatter(matter())
    expect(pm.answers).toEqual([{ question: 'Notice date?', answer: '03.02.2030' }])
    expect(pm.parties[0]).toEqual({ name: 'Zorvan Quillfeather', role: 'petitioner', description: 'teacher' })
  })

  it('leaves out a party row with no name instead of sending an empty party', async () => {
    const m = matter({ parties: [
      { id: 'p0', role: 'other_person', order: 1, name: '', aliases: [], description: '', roleChosen: false },
      { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
    ] })
    const pm = (await load()).toPromptMatter(m)
    expect(pm.parties).toEqual([{ name: 'Mirel Tandakar', role: 'respondent', description: 'officer' }])
  })

  it('sends a nameless party row under its first non-blank alias with its role and description', async () => {
    const m = matter({ parties: [
      { id: 'p0', role: 'other_person', order: 1, name: '  ', aliases: ['', '   ', 'Zorvan Quillfeather', 'Orlin Bhai'],
        description: 'Shopkeeper', roleChosen: false },
      { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
    ] })
    const pm = (await load()).toPromptMatter(m)
    expect(pm.parties).toEqual([
      { name: 'Zorvan Quillfeather', role: 'other_person', description: 'Shopkeeper' },
      { name: 'Mirel Tandakar', role: 'respondent', description: 'officer' },
    ])
  })

  it('drops a party row only when its name and every alias are blank', async () => {
    const m = matter({ parties: [
      { id: 'p0', role: 'other_person', order: 1, name: '', aliases: ['', '   '], description: '', roleChosen: false },
      { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
    ] })
    const pm = (await load()).toPromptMatter(m)
    expect(pm.parties).toEqual([{ name: 'Mirel Tandakar', role: 'respondent', description: 'officer' }])
  })

  // Finding M: an alias made only of zero-width characters or punctuation is not a name, so it never becomes the
  // sent name of a nameless row: the row is sent under its first alias that holds at least one letter.
  it('skips an alias made only of zero-width characters or punctuation when it picks the name of a nameless row', async () => {
    const m = matter({ parties: [
      { id: 'p0', role: 'other_person', order: 1, name: '', aliases: ['\u200b', '\u200c\u200d\u2060\ufeff\u00ad', '...', '—', 'Orlin Bhai'],
        description: 'agent', roleChosen: false },
      { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
    ] })
    const pm = (await load()).toPromptMatter(m)
    expect(pm.parties).toEqual([
      { name: 'Orlin Bhai', role: 'other_person', description: 'agent' },
      { name: 'Mirel Tandakar', role: 'respondent', description: 'officer' },
    ])
  })

  it('drops a row whose name and every alias are zero-width or punctuation only', async () => {
    const m = matter({ parties: [
      { id: 'p0', role: 'other_person', order: 1, name: '\u200b', aliases: ['---', '\u00ad', '\u2060'], description: '', roleChosen: false },
      { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
    ] })
    const pm = (await load()).toPromptMatter(m)
    expect(pm.parties).toEqual([{ name: 'Mirel Tandakar', role: 'respondent', description: 'officer' }])
  })

  it('accepts a Devanagari alias with nukta as a name, because it holds letters', async () => {
    const m = matter({ parties: [
      { id: 'p0', role: 'other_person', order: 1, name: '', aliases: ['\u200b', 'ज़ोरवन क्विल्फ़ेदर'], description: 'agent', roleChosen: false },
    ] })
    const pm = (await load()).toPromptMatter(m)
    expect(pm.parties).toEqual([{ name: 'ज़ोरवन क्विल्फ़ेदर', role: 'other_person', description: 'agent' }])
  })

  // Finding L: a nameless row whose first alias is another party's name is sent under that alias and the mask shares
  // that party's token, so the name never reaches the model and no new token is invented.
  it('shares the token of the party named by the first alias of a nameless row, with no leak', async () => {
    const { toPromptMatter } = await load()
    const m = matter({ parties: [
      { id: 'p0', role: 'other_person', order: 1, name: '', aliases: ['Orlin Bhai', 'Zorvan Quillfeather'],
        description: 'agent', roleChosen: false },
      { id: 'p1', role: 'respondent', order: 2, name: 'Orlin Bhai', aliases: [], description: 'owner' },
    ] })
    const map = buildMaskMapFromParties(m.parties)
    const masked = maskDeep(toPromptMatter(m), map)
    const json = JSON.stringify(masked)
    expect(json).not.toContain('Orlin')
    expect(json).not.toContain('Zorvan')
    expect(findUnmasked(json, map)).toEqual([])
    expect(masked.parties).toEqual([
      { name: '[[PARTY_2]]', role: 'other_person', description: 'agent' },
      { name: '[[PARTY_2]]', role: 'respondent', description: 'owner' },
    ])
  })

  it('masks the alias of a nameless row to its placeholder and lists the placeholder with its role', async () => {
    const { toPromptMatter } = await load()
    const m = matter({ parties: [
      { id: 'p0', role: 'respondent', order: 1, name: '', aliases: ['', '  ', 'Zorvan Quillfeather'], description: 'officer' },
    ] })
    const map = buildMaskMapFromParties(m.parties)
    const masked = maskDeep(toPromptMatter(m), map)
    const json = JSON.stringify(masked)
    expect(json).not.toContain('Zorvan')
    expect(json).not.toContain('Quillfeather')
    expect(findUnmasked(json, map)).toEqual([])
    expect(masked.parties).toEqual([{ name: '[[PARTY_1]]', role: 'respondent', description: 'officer' }])
  })

  // Finding M1: a hidden word that is a number (a phone, Aadhaar or account number is allowed by hiddenWords.ts) is
  // still listed in the prompt under its token with the hidden-word description, as at 6f4bbe19, and so is a
  // non-hidden row whose name or alias is only digits that masking still gives a token.
  it('lists a hidden word that is a number under its token with the hidden-word description', async () => {
    const { toPromptMatter } = await load()
    // Built from its parts at run time so this file holds no digits that read as a telephone number.
    const phone = ['98765', '43210'].join('')
    const m = matter({
      parties: [
        { id: 'p9', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
        { id: 'h1', role: 'other_person', order: 2, name: phone, aliases: [], description: '', hidden: true },
      ],
      facts: [{ id: 'f1', text: `The phone ${phone} was used by Mirel Tandakar.`, source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }],
    })
    const map = buildMaskMapFromParties(m.parties)
    const prompt = toPromptMatter(m)
    expect(prompt.parties).toEqual([
      { name: 'Mirel Tandakar', role: 'respondent', description: 'officer' },
      { name: phone, role: 'other_person', description: HIDDEN_WORD_DESCRIPTION },
    ])
    const masked = maskDeep(prompt, map)
    expect(masked.parties).toEqual([
      { name: '[[PARTY_1]]', role: 'respondent', description: 'officer' },
      { name: '[[PARTY_2]]', role: 'other_person', description: HIDDEN_WORD_DESCRIPTION },
    ])
    expect(masked.facts).toEqual([{ id: 'f1', text: 'The phone [[PARTY_2]] was used by [[PARTY_1]].' }])
    expect(findUnmasked(JSON.stringify(masked), map)).toEqual([])
  })

  it('keeps a party row whose name or alias is only digits, under the token masking gives it', async () => {
    const { toPromptMatter } = await load()
    const rows = [
      { name: '123', aliases: [], shown: '123' },
      { name: '१२३', aliases: [], shown: '१२३' },
      { name: '', aliases: ['123'], shown: '123' },
    ]
    for (const row of rows) {
      const m = matter({ parties: [
        { id: 'p0', role: 'other_person', order: 1, name: row.name, aliases: row.aliases, description: 'agent', roleChosen: false },
        { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
      ] })
      const map = buildMaskMapFromParties(m.parties)
      const prompt = toPromptMatter(m)
      expect(prompt.parties[0]).toEqual({ name: row.shown, role: 'other_person', description: 'agent' })
      const masked = maskDeep(prompt, map)
      expect(masked.parties[0]?.name).toBe('[[PARTY_1]]')
      expect(findUnmasked(JSON.stringify(masked), map)).toEqual([])
    }
  })

  // Finding M3: an alias wrapped in brackets, quotes or dashes cannot be masked (the mask map holds the wrapping
  // punctuation as part of the name), so it is treated like a blank alias: a nameless row whose only alias is
  // wrapped is left out rather than refused, and a readable alias after it is still chosen. Base sent these inputs;
  // they must still send.
  it('sends when a nameless row has an alias wrapped in brackets or quotes, without showing it raw', async () => {
    const { toPromptMatter } = await load()
    for (const alias of ['(Orlin Bhai)', '[Orlin Bhai]', '"Orlin Bhai"', "'Orlin Bhai'", '—Orlin Bhai—', '(ii)']) {
      const m = matter({ parties: [
        { id: 'p0', role: 'other_person', order: 1, name: '', aliases: ['\u200b', alias], description: 'agent', roleChosen: false },
        { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
      ], facts: [{ id: 'f1', text: 'Mirel Tandakar was heard.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }] })
      const map = buildMaskMapFromParties(m.parties)
      const prompt = toPromptMatter(m)
      expect(prompt.parties).toEqual([{ name: 'Mirel Tandakar', role: 'respondent', description: 'officer' }])
      const masked = maskDeep(prompt, map)
      expect(JSON.stringify(masked)).not.toContain('Orlin')
      expect(findUnmasked(JSON.stringify(masked), map)).toEqual([])
    }
  })

  it('chooses a readable alias after a wrapped one and masks it', async () => {
    const { toPromptMatter } = await load()
    const m = matter({ parties: [
      { id: 'p0', role: 'other_person', order: 1, name: '', aliases: ['\u200b', '(Orlin Bhai)', 'Orlin Bhai'], description: 'agent', roleChosen: false },
      { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
    ], facts: [{ id: 'f1', text: 'Orlin Bhai was heard.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }] })
    const map = buildMaskMapFromParties(m.parties)
    const prompt = toPromptMatter(m)
    expect(prompt.parties[0]).toEqual({ name: 'Orlin Bhai', role: 'other_person', description: 'agent' })
    const masked = maskDeep(prompt, map)
    expect(masked.parties[0]?.name).toBe('[[PARTY_1]]')
    expect(findUnmasked(JSON.stringify(masked), map)).toEqual([])
  })
})

// Finding for the section builder: the usable-name check is local to sections.ts, which imports no masker. The
// table below compares the names the prompt lists with the answer masking itself gives for each candidate:
// a name is listed when masking can replace it whole by its placeholder and nothing of it stays readable, and
// a hidden number word is listed like any other name.
// A made-up number put together from its parts so this file holds no digits that read as a telephone number.
const digitsOf = (...parts: string[]): string => parts.join('')

describe('usable name of a party row', () => {
  const sources = () => readFileSync(new URL('./sections.ts', import.meta.url), 'utf8')

  it('reads no masker from masking.ts', () => {
    const text = sources()
    expect(text).not.toMatch(/from\s+['"]\.\/masking['"]/)
    expect(text).not.toMatch(/\b(?:buildMaskMapFromParties|findUnmasked|maskDeep|mask)\s*\(/)
  })

  it('lists a row exactly when masking can replace the name whole by its placeholder', async () => {
    const { toPromptMatter } = await load()
    const oldUsable = (text: string): boolean => {
      const trimmed = text.trim()
      if (trimmed === '') return false
      const map = buildMaskMapFromParties([{ id: 'name', name: trimmed, aliases: [], order: 1 }])
      const masked = mask(trimmed, map)
      return masked !== trimmed && findUnmasked(masked, map).length === 0
    }
    const candidates = [
      'Orlin Bhai', '  Orlin Bhai  ', 'O', 'Orl', 'Smt. Orlin Bhai', 'Late Orlin Bhai', 'M/s. Orlin Bhai',
      'Orlin Bhai alias OB', 'Orlin Bhai r/o Lucknow', 'Orlin Bhai through the Collector', 'Orlin Bhai, aged 40',
      'Orlin Bhai & another', 'Orlin Bhai w/o Rovan Selk', 'Orlin Bhai (O.B.)', 'Orlin Bhai (minor)',
      'Orlin Bhai(dead)', '(dead) Orlin', 'Orlin Bhai.', 'Orlin Bhai,', 'Orlin-Bhai', 'Orlin/Bhai', 'O.B.',
      '123', '12', '11', '2', digitsOf('98765', '43210'), digitsOf('98765', '43210', ' '), '1234-5678-9012', '१२३', 'Rs. 12', 'no. 12', '12A', '1A',
      '', '   ', '\u200b', '\u200c\u200d\u2060\ufeff\u00ad', '...', '--', '-', '—', '–', '…', '(ii)', '(Orlin Bhai)',
      '[Orlin Bhai]', '"Orlin Bhai"', "'Orlin Bhai'", '—Orlin Bhai—', 'Orlin Bhai!', 'Orlin Bhai?', 'Orlin Bhai;',
      'Orlin Bhai…', "Orlin 'Bhai'", 'Orlin "Bhai"', '1)', '(1)', '12%', '। Orlin', 'Party', 'party',
      'PARTY_1', '[[PARTY_1]]', 'Zorvan Party',
      // End joiners, a soft hyphen and a trailing alias mark are hidden whole by masking.
      'राव\u200c', 'राव\u200d', 'Orlin Bhai\u00ad', 'O.B.\u00ad', 'Orlin Bhai@', 'Mirel\u00ad',
      '\u200cOrlin Bhai\u200d', '\u200dOrlin\u00ad', 'अनिल राव@', 'x y z@',
      // A no-break space or a second space before a trailing stop cannot be replaced whole.
      'Orlin Bhai\u00a0.', 'Orlin Bhai  .', 'O.B.\u00a0.', 'Smt. Orlin Bhai\u00a0.', 'Mirel  .',
    ]
    for (const candidate of candidates) {
      const m = matter({ parties: [
        { id: 'p0', role: 'other_person', order: 1, name: candidate, aliases: [], description: 'agent', roleChosen: false },
        { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
      ] })
      const listed = toPromptMatter(m).parties.length === 2
      expect({ candidate, listed }).toEqual({ candidate, listed: oldUsable(candidate) })
    }
  })

  it('lists a hidden number word given with spaces, dashes or Devanagari digits under its token', async () => {
    const { toPromptMatter } = await load()
    for (const phone of [digitsOf('98765', '43210', ' '), '1234-5678-9012', '१२३४५६७८९०']) {
      const m = matter({ parties: [
        { id: 'p9', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
        { id: 'h1', role: 'other_person', order: 2, name: phone, aliases: [], description: '', hidden: true },
      ] })
      const prompt = toPromptMatter(m)
      expect(prompt.parties[1]).toEqual({ name: phone, role: 'other_person', description: HIDDEN_WORD_DESCRIPTION })
      const masked = maskDeep(prompt, buildMaskMapFromParties(m.parties))
      expect(masked.parties[1]?.name.trim()).toBe('[[PARTY_2]]')
    }
  })

  // Findings M1: a joiner (ZWNJ, ZWJ, word joiner), a soft hyphen or a trailing alias mark at the ends is part of
  // what masking replaces whole, so the row is listed and its name masks to the party token; a trailing @ is
  // masking's alias joint, so the row is listed under the name before it.
  it('lists a name with a joiner, a soft hyphen or a trailing alias mark and masks it whole', async () => {
    const { toPromptMatter } = await load()
    const rows = [
      { name: 'राव\u200c', shown: 'राव\u200c' }, { name: 'राव\u200d', shown: 'राव\u200d' },
      { name: 'Orlin Bhai\u00ad', shown: 'Orlin Bhai\u00ad' }, { name: 'O.B.\u00ad', shown: 'O.B.\u00ad' },
      { name: '\u200cOrlin Bhai\u200d', shown: '\u200cOrlin Bhai\u200d' }, { name: 'Mirel\u00ad', shown: 'Mirel\u00ad' },
      { name: 'Orlin Bhai@', shown: 'Orlin Bhai' }, { name: 'अनिल राव@', shown: 'अनिल राव' },
    ]
    for (const row of rows) {
      const m = matter({ parties: [
        { id: 'p0', role: 'other_person', order: 1, name: row.name, aliases: [], description: 'agent', roleChosen: false },
        { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
      ], facts: [{ id: 'f1', text: 'Mirel Tandakar was heard.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }] })
      const map = buildMaskMapFromParties(m.parties)
      const prompt = toPromptMatter(m)
      expect(prompt.parties[0]).toEqual({ name: row.shown, role: 'other_person', description: 'agent' })
      const masked = maskDeep(prompt, map)
      expect(masked.parties[0]?.name).toBe('[[PARTY_1]]')
      expect(findUnmasked(JSON.stringify(masked), map)).toEqual([])
    }
  })

  // Finding M2: a no-break space or a second space before a trailing stop makes the name one masking cannot
  // replace whole, so the row is blank (as a wrapped alias is) and the call sends without a refusal.
  it('leaves out a row whose name has a no-break space or a second space before a trailing stop', async () => {
    const { toPromptMatter } = await load()
    for (const name of ['Orlin Bhai\u00a0.', 'Orlin Bhai  .', 'O.B.\u00a0.', 'Smt. Orlin Bhai\u00a0.', 'Mirel  .']) {
      const m = matter({ parties: [
        { id: 'p0', role: 'other_person', order: 1, name, aliases: [], description: 'agent', roleChosen: false },
        { id: 'p1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
      ], facts: [{ id: 'f1', text: 'Mirel Tandakar was heard.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }] })
      const map = buildMaskMapFromParties(m.parties)
      const prompt = toPromptMatter(m)
      expect(prompt.parties).toEqual([{ name: 'Mirel Tandakar', role: 'respondent', description: 'officer' }])
      expect(findUnmasked(JSON.stringify(maskDeep(prompt, map)), map)).toEqual([])
    }
  })

  it('lists every generated name masking hides and every listed row is maskable (seeded)', async () => {
    const { toPromptMatter } = await load()
    const oldUsable = (text: string): boolean => {
      const trimmed = text.trim()
      if (trimmed === '') return false
      const map = buildMaskMapFromParties([{ id: 'name', name: trimmed, aliases: [], order: 1 }])
      const masked = mask(trimmed, map)
      return masked !== trimmed && findUnmasked(masked, map).length === 0
    }
    const next = (() => { let state = 0x5eed1e42; return (): number => {
      state = (state + 0x6d2b79f5) >>> 0
      let t = state
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    } })()
    const pick = (list: readonly string[]): string => list[Math.floor(next() * list.length)] ?? ''
    const bases = ['Orlin Bhai', 'Mirel Tandakar', 'O.B.', 'Odelia', 'राव', 'अनिल राव', 'Smt. Orlin Bhai',
      'Dr. Mirel', 'M/s. Orlin', 'Orlin', 'A. B. Charles', 'श्री कमल', '123', '12']
    const edges = ['', '', '', '\u200c', '\u200d', '\u2060', '\u00ad', '@', '\u00a0', '  ', '.', ' .', '\u00a0.', '  .',
      ',', ' ', '\u200b', '..', '\u00ad\u200c']
    const mids = [' ', '\u00a0', '  ', '\u00ad', '\u200c', '. ', ' ']
    const generated = new Set<string>()
    while (generated.size < 240) {
      const base = pick(bases)
      const internal = base.includes(' ') && next() < 0.4 ? base.replace(' ', pick(mids)) : base
      generated.add(pick(edges) + internal + pick(edges))
    }
    const names = [...generated]
    for (const name of names) {
      const m = matter({ parties: [
        { id: 'p0', role: 'other_person', order: 1, name, aliases: [], description: 'agent', roleChosen: false },
        { id: 'p1', role: 'respondent', order: 2, name: 'Zorvan Quillfeather', aliases: [], description: 'officer' },
      ], facts: [{ id: 'f1', text: 'Zorvan Quillfeather was heard.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }] })
      const map = buildMaskMapFromParties(m.parties)
      const prompt = toPromptMatter(m)
      const row = prompt.parties.length === 2 ? prompt.parties[0]?.name : undefined
      if (oldUsable(name)) expect({ name, listed: row !== undefined }).toEqual({ name, listed: true })
      if (row !== undefined) {
        const masked = maskDeep(prompt, map)
        expect({ name, maskedRow: masked.parties[0]?.name !== row, hit: findUnmasked(JSON.stringify(masked), map) })
          .toEqual({ name, maskedRow: true, hit: [] })
      }
    }
  })
})

describe('buildSectionRequest', () => {
  it('builds a draft request with only contract fields', async () => {
    const { buildSectionRequest, toPromptMatter } = await load()
    const m = matter()
    const r = buildSectionRequest(req(m, 'facts'))
    expect(r.task).toBe('draft_section')
    expect(Object.keys(r).sort()).toEqual(['authorities', 'context', 'matter', 'matterId', 'requestId', 'sectionId', 'task'])
    expect(r).toMatchObject({ matterId: 'mat-1', requestId: 'req-1', sectionId: 'facts' })
    expect(r.matter).toEqual(toPromptMatter(m))
  })

  it('builds a revise request with the current paragraphs and the instruction', async () => {
    const { buildSectionRequest } = await load()
    const r = buildSectionRequest(req(matter({ sections: { facts: section('facts', [para('p1')]) } }), 'facts', 'make it shorter'))
    expect(r.task).toBe('revise_section')
    expect(Object.keys(r).sort()).toEqual(['authorities', 'context', 'current', 'instruction', 'matter', 'matterId', 'requestId', 'sectionId', 'task'])
    if (r.task === 'revise_section') {
      expect(r.instruction).toBe('make it shorter')
      expect(r.current).toEqual({ sectionId: 'facts', paragraphs: [{ id: 'p1', text: 'text p1', factIds: ['f1'], basis: null }] })
    }
  })

  it('drops passages with no fetched text', async () => {
    const r = (await load()).buildSectionRequest(req(matter(), 'grounds'))
    const passages = r.authorities.flatMap((a) => a.passages)
    expect(passages).toEqual([{ id: 's1', text: 'fetched passage' }])
  })

  // Finding 5, the request side: a Hindi draft asks for the text in Hindi, on a draft and on a revision alike.
  it('carries language hi on a draft and on a revision of a Hindi draft', async () => {
    const { buildSectionRequest } = await load()
    const hi = matter({ draftLanguage: 'hi', sections: { facts: section('facts', [para('p1')]) } })
    const drafted = buildSectionRequest(req(hi, 'facts'))
    const revised = buildSectionRequest(req(hi, 'facts', 'make it shorter'))
    expect(drafted.language).toBe('hi')
    expect(revised.language).toBe('hi')
  })

  it('carries no language on an English draft, whose request is exactly as it was', async () => {
    const { buildSectionRequest } = await load()
    const english = buildSectionRequest(req(matter({ draftLanguage: 'en' }), 'facts'))
    const unnamed = buildSectionRequest(req(matter(), 'facts'))
    expect('language' in english).toBe(false)
    expect('language' in unnamed).toBe(false)
  })

  it('takes context only from the catalogue dependencies', async () => {
    const { buildSectionRequest, SECTION_CATALOGUE } = await load()
    const m = matter({ sections: { facts: section('facts', [para('p1')]), prayer: section('prayer', [para('p3')]), grounds: section('grounds', [para('p2')]) } })
    const spec = SECTION_CATALOGUE.find((s) => s.id === 'grounds')!
    const r = buildSectionRequest(req(m, 'grounds'))
    for (const c of r.context) expect(spec.contextFrom).toContain(c.sectionId)
  })

  it('refuses verification while a sworn paragraph has no basis and never guesses one', async () => {
    const { buildSectionRequest } = await load()
    const missing = matter({ sections: { facts: section('facts', [para('p1')]), affidavit: section('affidavit', [para('p2')]) } })
    expect(() => buildSectionRequest(req(missing, 'verification'))).toThrow()
    const given = matter({ sections: { facts: section('facts', [para('p1', 'records')]), affidavit: section('affidavit', [para('p2', 'personal_knowledge')]) } })
    const r = buildSectionRequest(req(given, 'verification'))
    expect(r.context.flatMap((c) => c.paragraphs).every((p) => p.basis !== null)).toBe(true)
  })

  it('stops a sworn section whose own paragraph has no basis and no confirmed fact', async () => {
    const { buildSectionRequest } = await load()
    const own = (basis: Paragraph['basis']) => matter({ sections: {
      facts: section('facts', [para('p1', 'records')]),
      verification: { sectionId: 'verification', status: 'drafted', currentRev: 1, staleBecause: null,
        revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'v1', text: 'I personally witnessed service.', factIds: [], basis }] }] },
    } })
    expect(() => buildSectionRequest(req(own(null), 'verification'))).toThrow()
    expect(buildSectionRequest(req(own('personal_knowledge'), 'verification')).sectionId).toBe('verification')
  })

  it('leaves the facts and grounds an affidavit reads alone', async () => {
    const { buildSectionRequest } = await load()
    const m = matter({ sections: { facts: section('facts', [para('p1')]), grounds: section('grounds', [para('p2')]),
      affidavit: section('affidavit', [para('p3')]) } })
    expect(buildSectionRequest(req(m, 'affidavit', 'shorter')).task).toBe('revise_section')
  })
})

describe('appendRevision', () => {
  // A section whose stored revisions may repeat a number, as older matters can.
  const draft = (sectionId: SectionId, currentRev: number, revisions: SectionRevision[]): SectionDraft =>
    ({ sectionId, status: 'drafted', currentRev, staleBecause: null, revisions })
  const rev = (n: number, text: string): SectionRevision =>
    ({ rev: n, createdAt: NOW, paragraphs: [{ id: `p${n}`, text, factIds: ['f1'], basis: null }],
      instruction: null, model: null, promptVersion: null })

  it('creates the first revision for a new section', async () => {
    const m = (await load()).appendRevision(matter(), 'facts', [para('p1')], meta)
    expect(m.sections.facts).toMatchObject({ sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null })
    expect(m.sections.facts?.revisions).toEqual([{ rev: 1, createdAt: NOW, paragraphs: [para('p1')], instruction: null, model: 'm', promptVersion: 'v1' }])
  })

  it('resets approval and staleness on a new revision', async () => {
    const m = (await load()).appendRevision(matter({ sections: { facts: { ...section('facts', [para('p1')], 'approved'), staleBecause: 'x' } } }),
      'facts', [para('p2')], { ...meta, instruction: 'shorter' })
    expect(m.sections.facts).toMatchObject({ status: 'drafted', currentRev: 2, staleBecause: null })
    expect(m.sections.facts?.revisions.map((r) => r.rev)).toEqual([1, 2])
  })

  it('keeps the latest 20 revisions with monotonic numbers', async () => {
    const { appendRevision } = await load()
    let m = matter()
    for (let i = 1; i <= 25; i++) m = appendRevision(m, 'facts', [para(`p${i}`)], meta)
    expect(m.sections.facts?.revisions.map((r) => r.rev)).toEqual(Array.from({ length: 20 }, (_, i) => i + 6))
    expect(m.sections.facts?.currentRev).toBe(25)
  })

  it('takes the next revision from the highest stored number, not the selected one', async () => {
    const { appendRevision, buildSectionRequest } = await load()
    const m = matter({ sections: { facts: draft('facts', 1, [rev(1, 'first'), rev(2, 'second'), rev(3, 'third')]) } })
    const next = appendRevision(m, 'facts', [para('pNew')], meta)
    expect(next.sections.facts?.revisions.map((r) => r.rev)).toEqual([1, 2, 3, 4])
    expect(next.sections.facts?.currentRev).toBe(4)
    const r = buildSectionRequest(req(next, 'facts', 'shorter'))
    if (r.task !== 'revise_section') throw new Error('expected a revise request')
    expect(r.current.paragraphs.map((p) => p.text)).toEqual(['text pNew'])
  })

  it('shows the newest text when a stored section holds two revisions with the same number', async () => {
    const { buildSectionRequest } = await load()
    const m = matter({ sections: {
      facts: draft('facts', 2, [rev(1, 'first'), rev(2, 'second'), rev(3, 'third'), rev(2, 'newest')]) } })
    const r = buildSectionRequest(req(m, 'facts', 'shorter'))
    if (r.task !== 'revise_section') throw new Error('expected a revise request')
    expect(r.current.paragraphs.map((p) => p.text)).toEqual(['newest'])
  })
})

describe('numberingInput', () => {
  // Two paragraphs in the stay application: its last one is the closing prayer, which the template leaves unnumbered.
  const drafted = () => matter({ sections: { synopsis: section('synopsis', [para('s1')]), facts: section('facts', [para('p1'), para('p2')]),
    grounds: section('grounds', [para('g1')]), stay_application: section('stay_application', [para('st1'), para('st2')]) } })

  it('takes groups and styles from the template for the chosen document', async () => {
    const groups = (await load()).numberingInput(drafted(), 'petition', DEFAULT_TEMPLATE)
    const byId = Object.fromEntries(groups.map((g) => [g.groupId, g]))
    expect(byId.facts?.style).toBe('arabic')
    expect(byId.grounds?.style).toBe('upper_alpha')
    expect(byId.facts?.sections).toEqual([{ sectionId: 'facts', paragraphs: [{ id: 'p1', text: 'text p1' }, { id: 'p2', text: 'text p2' }] }])
    expect(JSON.stringify(groups)).not.toContain('synopsis')
    expect(JSON.stringify(groups)).not.toContain('stay_application')
  })

  it('shares a group when the template says so', async () => {
    const tpl: CourtTemplate = { ...DEFAULT_TEMPLATE, id: 't2', numbering: { facts: { group: 'main', style: 'lower_roman' }, grounds: { group: 'main', style: 'lower_roman' } } }
    const groups = (await load()).numberingInput(drafted(), 'petition', tpl)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ groupId: 'main', style: 'lower_roman' })
    expect(groups[0]!.sections.map((s) => s.sectionId)).toEqual(['facts', 'grounds'])
  })

  it('numbers the stay document separately', async () => {
    const groups = (await load()).numberingInput(drafted(), 'stay', DEFAULT_TEMPLATE)
    expect(groups.map((g) => g.groupId)).toEqual(['stay'])
  })
})
