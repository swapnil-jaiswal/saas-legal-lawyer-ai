// Expects ./sections to export SECTION_CATALOGUE, toPromptMatter, buildSectionRequest, appendRevision, numberingInput (types in ./signatures)
import { describe, expect, it } from 'vitest'
import type * as S from './signatures'
import type { MatterBodyV1, ModelSectionId, Paragraph, SectionDraft, SectionId, SectionRevision, SectionSpec } from './matter'
import type { AuthorityEntry } from './citations'
import { DEFAULT_TEMPLATE, type CourtTemplate } from './template'
import { buildMaskMapFromParties, maskDeep, unmaskDeep } from './masking'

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

  it('leaves out an unnamed row that holds an alternate spelling, and still hides that spelling', async () => {
    const parties = [
      { id: 'p0', role: 'other_person' as const, order: 1, name: '', aliases: ['Mirel Tandakar'],
        description: 'Witness is staying in the blue room behind the east gate.' },
      { id: 'p1', role: 'respondent' as const, order: 2, name: 'Zorvan Quillfeather', aliases: [], description: 'officer' },
    ]
    const m = matter({ parties, facts: [{ id: 'f1', text: 'Mirel Tandakar called at noon.', source: 'advocate',
      status: 'confirmed', quote: null, createdAt: NOW }] })
    const pm = (await load()).toPromptMatter(m)
    expect(pm.parties).toEqual([{ name: 'Zorvan Quillfeather', role: 'respondent', description: 'officer' }])
    expect(JSON.stringify(pm)).not.toContain('blue room')
    const map = buildMaskMapFromParties(parties)
    const sent = maskDeep(pm, map)
    expect(sent.parties.map((p) => p.name)).toEqual(['[[PARTY_2]]'])
    expect(sent.facts[0]?.text).not.toContain('Mirel')
    expect(unmaskDeep(sent.facts[0]?.text ?? '', map)).toBe('Mirel Tandakar called at noon.')
  })

  it('leaves out a name made only of white space and invisible signs, with no description sent', async () => {
    const blank = ['\u00AD', '\u200B\u200C', '\u034F', '\u115F\u1160\u3164\uFFA0', ' \u00A0\t', '\u2060\uFEFF']
    for (const name of blank) {
      const parties = [{ id: 'p0', role: 'other_person' as const, order: 1, name, aliases: [],
        description: 'Witness is staying in the blue room behind the east gate.' }]
      const pm = (await load()).toPromptMatter(matter({ parties }))
      expect(pm.parties).toEqual([])
      expect(JSON.stringify(pm)).not.toContain('blue room')
    }
  })

  it('puts hidden words after the real parties, as the mask model does', async () => {
    const parties = [
      { id: 'h1', role: 'other_person' as const, order: 1, name: 'Zentapur School', aliases: [], description: '', hidden: true as const },
      { id: 'p1', role: 'petitioner' as const, order: 2, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p2', role: 'respondent' as const, order: 3, name: 'Mirel Tandakar', aliases: [], description: '' },
    ]
    const m = matter({ parties })
    const pm = (await load()).toPromptMatter(m)
    const map = buildMaskMapFromParties(parties)
    expect(maskDeep(pm, map).parties.map((p) => p.name)).toEqual(['[[PARTY_1]]', '[[PARTY_2]]', '[[PARTY_3]]'])
    expect(pm.parties[2]?.description).toContain('not a party')
  })

  it('lists a titled, relation-bearing or minor party by its place in the register', async () => {
    const { toPromptMatter } = await load()
    for (const name of ['Smt. Mirel Tandakar', 'Mirel Tandakar s/o Rovan Selk', 'Mirel Tandakar (minor)']) {
      const parties = [{ id: 'pa', role: 'petitioner' as const, order: 1, name, aliases: [], description: 'teacher' }]
      const pm = toPromptMatter(matter({ parties }))
      expect(pm.parties).toEqual([{ name, role: 'petitioner', description: 'teacher' }])
      const map = buildMaskMapFromParties(parties)
      expect(maskDeep(pm, map).parties[0]?.name).toContain('[[PARTY_1]]')
    }
  })

  it('keeps two parties with the same name, each in its own place', async () => {
    const { toPromptMatter } = await load()
    const parties = [
      { id: 'p2', role: 'respondent' as const, order: 2, name: 'Mirel Tandakar', aliases: [], description: 'officer' },
      { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Mirel Tandakar', aliases: [], description: 'teacher' },
    ]
    const pm = toPromptMatter(matter({ parties }))
    expect(pm.parties).toEqual([
      { name: 'Mirel Tandakar', role: 'petitioner', description: 'teacher' },
      { name: 'Mirel Tandakar', role: 'respondent', description: 'officer' },
    ])
  })

  it('numbers parties with equal orders the same way the mask map does', async () => {
    const parties = [
      { id: 'p2', role: 'respondent' as const, order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'p1', role: 'petitioner' as const, order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ]
    const m = matter({ parties })
    const pm = (await load()).toPromptMatter(m)
    const map = buildMaskMapFromParties(parties)
    expect(maskDeep(pm, map).parties.map((p) => p.name)).toEqual(['[[PARTY_1]]', '[[PARTY_2]]'])
  })

  it('keeps a stored request on the same party numbers when its answer comes back later', async () => {
    const { toPromptMatter } = await load()
    const parties = [
      { id: 'p0', role: 'other_person' as const, order: 1, name: '', aliases: ['Zorvan Quillfeather'], description: '' },
      { id: 'h1', role: 'other_person' as const, order: 0, name: 'Zentapur School', aliases: [], description: '', hidden: true as const },
      { id: 'p1', role: 'respondent' as const, order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ]
    const m = matter({ parties })
    const stored = JSON.parse(JSON.stringify(toPromptMatter(m))) as ReturnType<typeof toPromptMatter>
    const map = buildMaskMapFromParties(parties)
    const sent = maskDeep(stored, map)
    expect(sent.parties.map((p) => p.name)).toEqual(['[[PARTY_2]]', '[[PARTY_3]]'])
    const answer = maskDeep('[[PARTY_2]] paid [[PARTY_1]].', map)
    expect(unmaskDeep(answer, map)).toBe('Mirel Tandakar paid Zorvan Quillfeather.')
  })
})

describe('buildSectionRequest', () => {
  it('builds a draft request with only contract fields', async () => {
    const { buildSectionRequest, toPromptMatter } = await load()
    const m = matter()
    const r = buildSectionRequest(req(m, 'facts'))
    expect(r.task).toBe('draft_section')
    expect(Object.keys(r).sort()).toEqual(['authorities', 'context', 'matter', 'matterId', 'requestId', 'sectionId', 'task', 'today'])
    expect(r).toMatchObject({ matterId: 'mat-1', requestId: 'req-1', sectionId: 'facts' })
    expect(r.matter).toEqual(toPromptMatter(m))
  })

  it('builds a revise request with the current paragraphs and the instruction', async () => {
    const { buildSectionRequest } = await load()
    const r = buildSectionRequest(req(matter({ sections: { facts: section('facts', [para('p1')]) } }), 'facts', 'make it shorter'))
    expect(r.task).toBe('revise_section')
    expect(Object.keys(r).sort()).toEqual(['authorities', 'context', 'current', 'instruction', 'matter', 'matterId', 'requestId', 'sectionId', 'task', 'today'])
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
