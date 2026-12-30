// Expects ./matterOps to export emptyMatter, parseMatterBody, answerQuestion, listOfDates, causeTitle, labelAnnexures, markStale (types in ./signatures)
import { describe, expect, it } from 'vitest'
import type * as S from './signatures'
import type { Annexure, MatterBodyV1, Paragraph, Party, SectionDraft } from './matter'
import { DEFAULT_TEMPLATE, type CourtTemplate } from './template'
import type { formatNumber } from './numbering'

interface MatterOpsModule {
  emptyMatter: S.EmptyMatterFn; parseMatterBody: S.ParseMatterBodyFn; answerQuestion: S.AnswerQuestionFn; listOfDates: S.ListOfDatesFn
  causeTitle: S.CauseTitleFn; labelAnnexures: S.LabelAnnexuresFn; markStale: S.MarkStaleFn
}
const modulePath = './matterOps'
const load = async () => (await import(/* @vite-ignore */ modulePath)) as MatterOpsModule

const NOW = '2030-02-01T10:00:00Z'
const fmt = ((n: number, style: string) => (style === 'upper_alpha' ? String.fromCharCode(64 + n) : String(n))) as typeof formatNumber
const para = (id: string, factIds: string[]): Paragraph => ({ id, text: `text ${id}`, factIds, basis: null })
const section = (sectionId: SectionDraft['sectionId'], paragraphs: Paragraph[], status: SectionDraft['status'] = 'drafted'): SectionDraft =>
  ({ sectionId, status, currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, paragraphs, instruction: null, model: null, promptVersion: null }] })
const party = (id: string, role: Party['role'], order: number, name: string): Party => ({ id, role, order, name, aliases: [], description: '' })
const annex = (id: string): Annexure => ({ id, label: '', description: `doc ${id}`, date: null, attached: true, scanned: false })

describe('emptyMatter and parseMatterBody', () => {
  it('emptyMatter is a version 1 matter with nothing in it', async () => {
    const m = (await load()).emptyMatter()
    expect(m).toMatchObject({ kind: 'matter', version: 1, parties: [], facts: [], chronology: [], annexures: [], questions: [], sections: {} })
  })

  it('treats {} as a valid empty matter', async () => {
    const { parseMatterBody, emptyMatter } = await load()
    expect(parseMatterBody({})).toEqual({ ok: true, matter: emptyMatter() })
  })

  it('keeps unknown extension fields', async () => {
    const { parseMatterBody, emptyMatter } = await load()
    const body = { ...emptyMatter(), extension: { note: 'kept' } } as Record<string, unknown>
    const r = parseMatterBody(body)
    expect(r.ok).toBe(true)
    if (r.ok) expect((r.matter as Record<string, unknown>).extension).toEqual({ note: 'kept' })
  })

  it('round-trips a filled matter unchanged', async () => {
    const { parseMatterBody, emptyMatter } = await load()
    const m: MatterBodyV1 = { ...emptyMatter(), templateId: 't2', bareFacts: 'facts', parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather')],
      sections: { facts: section('facts', [para('p1', ['f1'])]) }, earlierProceedingRefs: ['Writ-C No. 1 of 2030'] }
    expect(parseMatterBody(m)).toEqual({ ok: true, matter: m })
  })

  // A hidden word is a Party with hidden: true (hiddenWords.ts). The flag is read like every other field: the one
  // value that means something is kept, an absent or false one writes no key, and anything else is a bad field.
  it('keeps hidden: true through a save, a backup and a sync', async () => {
    const { parseMatterBody, emptyMatter } = await load()
    const body = { ...emptyMatter(), parties: [party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
      { id: 'h1', role: 'other_person', order: 3, name: 'Zentapur school', aliases: [], description: '', hidden: true }] }
    const read = parseMatterBody(body)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.matter.parties[1]).toMatchObject({ id: 'h1', name: 'Zentapur school', hidden: true })
    // Read back what the file writes: the flag survives a save, a backup and a sync unchanged.
    const again = parseMatterBody(JSON.parse(JSON.stringify(read.matter)) as Record<string, unknown>)
    expect(again).toEqual(read)
    expect(JSON.stringify(again.ok ? again.matter : {})).toContain('"hidden":true')
  })

  it('writes no hidden key for a party that is not hidden', async () => {
    const { parseMatterBody, emptyMatter } = await load()
    for (const value of [undefined, false, null]) {
      const body = { ...emptyMatter(), parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather',
        aliases: [], description: '', hidden: value }] }
      const read = parseMatterBody(body as Record<string, unknown>)
      expect(read.ok).toBe(true)
      if (read.ok) expect(read.matter.parties[0]).not.toHaveProperty('hidden')
    }
  })

  it('refuses a hidden value that is neither true nor false', async () => {
    const { parseMatterBody, emptyMatter } = await load()
    for (const value of ['true', 1, {}, []]) {
      const read = parseMatterBody({ ...emptyMatter(), parties: [{ id: 'p1', role: 'petitioner', order: 1,
        name: 'Zorvan Quillfeather', aliases: [], description: '', hidden: value }] })
      expect(read.ok).toBe(false)
      if (!read.ok) expect(read.errors).toContain('parties[0].hidden is not true or false')
    }
  })

  it('rejects an unsupported version or a wrong kind without inventing a matter', async () => {
    const { parseMatterBody, emptyMatter } = await load()
    for (const body of [{ ...emptyMatter(), version: 2 }, { ...emptyMatter(), kind: 'note' }, { ...emptyMatter(), parties: 'none' }]) {
      const r = parseMatterBody(body as Record<string, unknown>)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.errors.length).toBeGreaterThan(0)
      expect(r).not.toHaveProperty('matter')
    }
  })
})

describe('answerQuestion', () => {
  const base = async (): Promise<MatterBodyV1> => ({ ...(await load()).emptyMatter(),
    questions: [{ id: 'q1', origin: 'grounding', sectionId: 'facts', text: 'When was the notice served?', factKey: null, status: 'open',
      answer: null, createdAt: NOW, answeredAt: null }],
    sections: { facts: section('facts', [para('p1', [])]), prayer: section('prayer', [para('p2', [])]) } })

  it('marks the question answered and adds a confirmed answer fact', async () => {
    const { answerQuestion } = await load()
    const m = answerQuestion(await base(), 'q1', 'On 03.02.2030.', NOW, () => 'f-new')
    expect(m.questions[0]).toMatchObject({ status: 'answered', answer: 'On 03.02.2030.', answeredAt: NOW })
    expect(m.facts).toHaveLength(1)
    expect(m.facts[0]).toMatchObject({ id: 'f-new', source: 'answer', status: 'confirmed', createdAt: NOW })
    expect(m.facts[0]!.text).toContain('03.02.2030')
  })

  it('keeps a typed answer with its surrounding spaces in the question and in the fact it adds', async () => {
    const { answerQuestion } = await load()
    for (const typed of ['  Rs 47,500 in cash  ', '  रु. ४७,५०० नकद  ']) {
      const m = answerQuestion(await base(), 'q1', typed, NOW, () => 'f-new')
      expect(m.questions[0]?.answer, JSON.stringify(typed)).toBe(typed)
      expect(m.facts[0]?.text, JSON.stringify(typed)).toBe(typed)
    }
  })

  it('stales the section that asked and leaves others alone', async () => {
    const { answerQuestion } = await load()
    const m = answerQuestion(await base(), 'q1', 'On 03.02.2030.', NOW, () => 'f-new')
    expect(m.sections.facts?.status).toBe('stale')
    expect(m.sections.prayer?.status).toBe('drafted')
  })
})

describe('listOfDates', () => {
  it('lists confirmed entries by date, undated last, with annexure labels', async () => {
    const { emptyMatter, listOfDates } = await load()
    const m: MatterBodyV1 = { ...emptyMatter(), annexures: [{ ...annex('x1'), label: 'Annexure No. 1' }], chronology: [
      { id: 'c1', date: null, dateText: 'undated', event: 'Undated event', factIds: [], annexureId: null, quote: null, status: 'confirmed' },
      { id: 'c2', date: '2030-03-01', dateText: '01.03.2030', event: 'Later', factIds: [], annexureId: null, quote: null, status: 'confirmed' },
      { id: 'c3', date: '2029-05-02', dateText: '02.05.2029', event: 'Earlier', factIds: [], annexureId: 'x1', quote: null, status: 'confirmed' },
      { id: 'c4', date: '2029-01-01', dateText: '01.01.2029', event: 'Proposed only', factIds: [], annexureId: null, quote: null, status: 'proposed' },
    ] }
    expect(listOfDates(m)).toEqual([
      { dateText: '02.05.2029', event: 'Earlier', annexureLabel: 'Annexure No. 1' },
      { dateText: '01.03.2030', event: 'Later', annexureLabel: null },
      { dateText: 'undated', event: 'Undated event', annexureLabel: null },
    ])
  })
})

describe('causeTitle', () => {
  it('groups parties by role in order', async () => {
    const { emptyMatter, causeTitle } = await load()
    const m: MatterBodyV1 = { ...emptyMatter(), parties: [
      party('r2', 'respondent', 4, 'Second Office'), party('p1', 'petitioner', 1, 'Zorvan Quillfeather'),
      party('r1', 'respondent', 3, 'First Office'), party('pf', 'proforma_respondent', 5, 'Mirel Tandakar'), party('d', 'deponent', 2, 'Deponent'),
    ] }
    const t = causeTitle(m)
    expect(t.petitioners.map((p) => p.id)).toEqual(['p1'])
    expect(t.respondents.map((p) => p.id)).toEqual(['r1', 'r2'])
    expect(t.proforma.map((p) => p.id)).toEqual(['pf'])
  })
})

describe('labelAnnexures', () => {
  it('uses the default template pattern in list order', async () => {
    const { labelAnnexures } = await load()
    expect(labelAnnexures([annex('a'), annex('b')], DEFAULT_TEMPLATE, fmt).map((a) => a.label)).toEqual(['Annexure No. 1', 'Annexure No. 2'])
  })

  it('takes pattern and style from the template, never a constant', async () => {
    const { labelAnnexures } = await load()
    const tpl: CourtTemplate = { ...DEFAULT_TEMPLATE, id: 't2', annexure: { pattern: 'Exhibit-{n}', style: 'upper_alpha' } }
    const calls: [number, string][] = []
    const spy = ((n: number, s: string) => { calls.push([n, s]); return fmt(n, s) }) as typeof fmt
    const out = labelAnnexures([annex('a'), annex('b'), annex('c')], tpl, spy)
    expect(out.map((a) => a.label)).toEqual(['Exhibit-A', 'Exhibit-B', 'Exhibit-C'])
    expect(out.map((a) => a.id)).toEqual(['a', 'b', 'c'])
    expect(calls).toEqual([[1, 'upper_alpha'], [2, 'upper_alpha'], [3, 'upper_alpha']])
  })
})

describe('markStale', () => {
  it('stales every section whose paragraphs use a changed fact, approved ones too', async () => {
    const { emptyMatter, markStale } = await load()
    const m: MatterBodyV1 = { ...emptyMatter(), sections: {
      facts: section('facts', [para('p1', ['f1'])]), grounds: section('grounds', [para('p2', ['f1', 'f2'])], 'approved'),
      prayer: section('prayer', [para('p3', ['f3'])]) } }
    const r = markStale(m, ['f1'], 'fact changed')
    expect(r.sections.facts).toMatchObject({ status: 'stale', staleBecause: 'fact changed' })
    expect(r.sections.grounds).toMatchObject({ status: 'stale', staleBecause: 'fact changed' })
    expect(r.sections.prayer).toMatchObject({ status: 'drafted', staleBecause: null })
  })

  it('keeps revisions and unknown fields', async () => {
    const { emptyMatter, markStale } = await load()
    const m = { ...emptyMatter(), extension: 1, sections: { facts: section('facts', [para('p1', ['f1'])]) } } as MatterBodyV1
    const r = markStale(m, ['f1'], 'x')
    expect(r.sections.facts?.revisions).toEqual(m.sections.facts?.revisions)
    expect((r as Record<string, unknown>).extension).toBe(1)
  })

  it('reads the newest revision when a stored section holds two with the same number', async () => {
    const { emptyMatter, markStale } = await load()
    const rev = (n: number, factIds: string[]): SectionDraft['revisions'][number] =>
      ({ rev: n, createdAt: NOW, paragraphs: [para(`p${n}`, factIds)], instruction: null, model: null, promptVersion: null })
    const m: MatterBodyV1 = { ...emptyMatter(), sections: { facts: { sectionId: 'facts', status: 'drafted',
      currentRev: 2, staleBecause: null,
      revisions: [rev(1, ['f1']), rev(2, ['f1']), rev(3, ['f2']), rev(2, ['f9'])] } } }
    expect(markStale(m, ['f9'], 'fact changed').sections.facts).toMatchObject({ status: 'stale', staleBecause: 'fact changed' })
  })
})
