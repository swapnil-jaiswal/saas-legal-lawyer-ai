// Expects ./dateFacts to export withDateFacts. A date the advocate typed in a type's date fields is a statement
// they made, so it stands behind a paragraph the way a confirmed fact does. Nothing about it is ever stored, and
// nothing is computed from it.
import { describe, expect, it } from 'vitest'
import type { DocTypeDefinition } from './doctype'
import type { MatterBodyV1 } from './matter'
import { definitionFor } from './buildDocument'
import { enforceGrounding } from './grounding'
import { maskDeep } from './masking'
import type { MaskMap } from './masking'
import { parseMatterBody } from './matterOps'
import { appendRevision, buildSectionRequest } from './sections'
import { withDateFacts } from './dateFacts'

const AT = '2026-12-13T10:00:00.000Z'
const notice = (): DocTypeDefinition => {
  const definition = definitionFor('notice_ni_138')
  if (definition === null) throw new Error('the shipped notice is missing')
  return definition
}

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: 'notice_ni_138', ...over,
})

const ctx = (facts: ReadonlyMap<string, string>) => ({ sectionId: 'notice_body', requiresFacts: true, facts,
  knownTokens: new Set<string>(), existingIds: new Set<string>(), now: AT, newId: () => `id-${facts.size}` })

describe('withDateFacts', () => {
  it('gives one confirmed fact for each date entered, at the end of the facts and in the definition order', () => {
    const m = matter({ dateValues: { return_memo_date: '2026-11-17', cheque_date: '2026-10-13' } })
    const out = withDateFacts(m, notice())
    expect(out.facts.map((f) => f.id)).toEqual(['f1', 'date:cheque_date', 'date:return_memo_date'])
    expect(out.facts.at(-2)).toMatchObject({ text: 'Date on the cheque: 13 October 2026.', source: 'advocate', status: 'confirmed' })
    expect(out.facts.at(-1)).toMatchObject({ text: "Date of the bank's return memo: 17 November 2026.", source: 'advocate',
      status: 'confirmed' })
    // The matter itself is never changed.
    expect(m.facts).toHaveLength(1)
  })

  it('counts a typed date beside a proposed row that says the same, and adds none beside a confirmed one', () => {
    const row = { id: 'f9', text: 'Date on the cheque: 13 October 2026.', source: 'advocate' as const, quote: null, createdAt: AT }
    const proposed = matter({ dateValues: { cheque_date: '2026-10-13' }, facts: [{ ...row, status: 'proposed' }] })
    expect(withDateFacts(proposed, notice()).facts.filter((f) => f.status === 'confirmed').map((f) => f.id))
      .toEqual(['date:cheque_date'])
    const confirmed = matter({ dateValues: { cheque_date: '2026-10-13' }, facts: [{ ...row, status: 'confirmed' }] })
    expect(withDateFacts(confirmed, notice())).toBe(confirmed)
  })

  it('lets a newer typed date win over an older confirmed row with the same id', () => {
    const older = { id: 'date:cheque_date', text: 'Date on the cheque: 13 October 2026.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: '2026-12-01T10:00:00.000Z' }
    const m = matter({ dateValues: { cheque_date: '2026-10-14' }, facts: [older] })
    const out = withDateFacts(m, notice())
    expect(out.facts.filter((f) => f.id === 'date:cheque_date')).toEqual([{
      id: 'date:cheque_date', text: 'Date on the cheque: 14 October 2026.', source: 'advocate', status: 'confirmed',
      quote: null, createdAt: '',
    }])
    const facts = new Map(out.facts.filter((f) => f.status === 'confirmed').map((f) => [f.id, f.text] as [string, string]))
    expect(facts.get('date:cheque_date')).toBe('Date on the cheque: 14 October 2026.')
    expect(m.facts).toEqual([older])
  })

  it('drops a stale confirmed row when a matching row with the same id exists, in either order', () => {
    const matching = { id: 'date:cheque_date', text: 'Date on the cheque: 14 October 2026.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: AT }
    const stale = { id: 'date:cheque_date', text: 'Date on the cheque: 13 October 2026.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: '2026-12-01T10:00:00.000Z' }
    for (const facts of [[matching, stale], [stale, matching]]) {
      const out = withDateFacts(matter({ dateValues: { cheque_date: '2026-10-14' }, facts }), notice())
      expect(out.facts.filter((f) => f.id === 'date:cheque_date')).toEqual([matching])
      const map = new Map(out.facts.filter((f) => f.status === 'confirmed').map((f) => [f.id, f.text] as [string, string]))
      expect(map.get('date:cheque_date')).toBe('Date on the cheque: 14 October 2026.')
      const result = enforceGrounding({ paragraphs: [
        { id: 'p-ok', text: 'The cheque is dated 14 October 2026.', factIds: ['date:cheque_date'] },
        { id: 'p-old', text: 'The cheque is dated 13 October 2026.', factIds: ['date:cheque_date'] },
      ], questions: [] }, ctx(map))
      expect(result.paragraphs.map((p) => p.text)).toEqual(['The cheque is dated 14 October 2026.'])
      expect(result.dropped).toEqual([{ paragraphId: 'p-old', reason: 'unsupported_date' }])
    }
  })

  it('keeps one matching row when the same matching id is stored twice', () => {
    const row = { id: 'date:cheque_date', text: 'Date on the cheque: 13 October 2026.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: AT }
    const out = withDateFacts(matter({ dateValues: { cheque_date: '2026-10-13' }, facts: [row, { ...row }] }), notice())
    expect(out.facts.filter((f) => f.id === 'date:cheque_date')).toEqual([row])
  })

  it('adds the current date under its own id beside a matching row stored under another id when the same id was stale', () => {
    const legacy = { id: 'f-old', text: 'Date on the cheque: 14 October 2026.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: AT }
    const stale = { id: 'date:cheque_date', text: 'Date on the cheque: 13 October 2026.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: '2026-12-01T10:00:00.000Z' }
    const out = withDateFacts(matter({ dateValues: { cheque_date: '2026-10-14' }, facts: [legacy, stale] }), notice())
    expect(out.facts.map((f) => f.id)).toEqual(['f-old', 'date:cheque_date'])
    expect(out.facts.at(-1)).toMatchObject({ id: 'date:cheque_date', text: 'Date on the cheque: 14 October 2026.',
      status: 'confirmed' })
    const map = new Map(out.facts.filter((f) => f.status === 'confirmed').map((f) => [f.id, f.text] as [string, string]))
    const result = enforceGrounding({ paragraphs: [
      { id: 'p-ok', text: 'The cheque is dated 14 October 2026.', factIds: ['date:cheque_date'] },
    ], questions: [] }, ctx(map))
    expect(result.dropped).toEqual([])
  })

  it('drops a stale proposed row with the same id when a typed date is added', () => {
    const staleProposed = { id: 'date:cheque_date', text: 'Date on the cheque: 13 October 2026.', source: 'advocate' as const,
      status: 'proposed' as const, quote: null, createdAt: AT }
    const out = withDateFacts(matter({ dateValues: { cheque_date: '2026-10-14' }, facts: [staleProposed] }), notice())
    expect(out.facts.filter((f) => f.id === 'date:cheque_date')).toEqual([{
      id: 'date:cheque_date', text: 'Date on the cheque: 14 October 2026.', source: 'advocate', status: 'confirmed',
      quote: null, createdAt: '',
    }])
  })

  it('does not print an older stored date after the typed date is cleared, but keeps it when the field was never filled', () => {
    const stored = { id: 'date:cheque_date', text: 'Date on the cheque: 13 October 2026.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: AT }
    const cleared = matter({ dateValues: { cheque_date: '' }, facts: [stored, { ...stored, id: 'date:cheque_date', status: 'proposed' }] })
    expect(withDateFacts(cleared, notice()).facts.filter((f) => f.id === 'date:cheque_date')).toEqual([])
    const absent = matter({ dateValues: {}, facts: [stored] })
    expect(withDateFacts(absent, notice()).facts).toEqual([stored])
  })

  it('keeps a stored Hindi row written with the other numeral script instead of replacing it', () => {
    const counter = definitionFor('counter_affidavit')
    if (counter === null) throw new Error('the counter affidavit is missing')
    const stored = { id: 'date:filing_date', text: 'दाख़िले की तिथि (Date of filing): 1 फरवरी 1999।', source: 'advocate' as const,
      status: 'confirmed' as const, quote: 'typed earlier', createdAt: AT }
    const m = matter({ docTypeId: 'counter_affidavit', draftLanguage: 'hi', draftNumerals: 'devanagari',
      dateValues: { filing_date: '1999-02-01' }, facts: [stored] })
    expect(withDateFacts(m, counter).facts).toEqual([stored])
  })

  it('adds nothing, and gives the same matter back, when no date is entered or a value is not a date', () => {
    const none = matter({ dateValues: {} })
    expect(withDateFacts(none, notice())).toBe(none)
    const empty = matter({ dateValues: { cheque_date: '  ' } })
    expect(withDateFacts(empty, notice())).toBe(empty)
    const typedWrong = matter({ dateValues: { cheque_date: '13.10.2026' } })
    expect(withDateFacts(typedWrong, notice())).toBe(typedWrong)
    const impossible = matter({ dateValues: { cheque_date: '2026-02-30' } })
    expect(withDateFacts(impossible, notice())).toBe(impossible)
  })

  it('gives a version 1 matter back as the same object, and one with no dates at all', () => {
    const v1 = matter({ docTypeId: 'petition', dateValues: { cheque_date: '2026-10-13' } })
    const petition = definitionFor('petition')
    if (petition === null) throw new Error('the version 1 petition is missing')
    expect(withDateFacts(v1, petition)).toBe(v1)
    const noDates = matter()
    expect(withDateFacts(noDates, notice())).toBe(noDates)
  })

  it('stands behind a paragraph that states that date, and a paragraph with another date is still dropped', () => {
    const withDates = withDateFacts(matter({ dateValues: { cheque_date: '2026-10-13' } }), notice())
    const facts = new Map(withDates.facts.filter((f) => f.status === 'confirmed').map((f) => [f.id, f.text] as [string, string]))
    const result = enforceGrounding({ paragraphs: [
      { id: 'new-1', text: 'The cheque is dated 13 October 2026.', factIds: ['date:cheque_date'] },
      { id: 'new-2', text: 'The cheque is dated 14 October 2026.', factIds: ['date:cheque_date'] },
    ], questions: [] }, ctx(facts))
    expect(result.paragraphs.map((p) => p.text)).toEqual(['The cheque is dated 13 October 2026.'])
    expect(result.dropped).toEqual([{ paragraphId: 'new-2', reason: 'unsupported_date' }])
  })

  it('is masked like any other text, so a name in a label never leaves the browser', () => {
    const named: DocTypeDefinition = { ...notice(), dateFields: [
      { key: 'consent_date', label: 'Date Zorvan Quillfeather agreed', required: false },
    ] }
    const m = matter({ dateValues: { consent_date: '2026-10-13' } })
    const map: MaskMap = { entries: [{ original: 'Zorvan Quillfeather', token: '[[PARTY_1]]' }] }
    const masked = maskDeep(withDateFacts(m, named).facts.map((f) => f.text), map)
    expect(masked).toEqual(['The cheque was issued against an invented debt.', 'Date [[PARTY_1]] agreed: 13 October 2026.'])
  })

  it('writes a date fact in Hindi for a Hindi draft, with the draft numerals and a danda', () => {
    const counter = definitionFor('counter_affidavit')
    if (counter === null) throw new Error('the counter affidavit is missing')
    const devanagari = matter({ docTypeId: 'counter_affidavit', draftLanguage: 'hi', draftNumerals: 'devanagari',
      dateValues: { filing_date: '1999-02-01' } })
    expect(withDateFacts(devanagari, counter).facts.at(-1)?.text)
      .toBe('दाख़िले की तिथि (Date of filing): १ फरवरी १९९९।')
    const latin = matter({ docTypeId: 'counter_affidavit', draftLanguage: 'hi', draftNumerals: 'latin',
      dateValues: { filing_date: '1999-02-01' } })
    expect(withDateFacts(latin, counter).facts.at(-1)?.text)
      .toBe('दाख़िले की तिथि (Date of filing): 1 फरवरी 1999।')
  })

  it('keeps a date fact a saved draft already holds, without a duplicate and without dropping a Hindi paragraph', () => {
    const counter = definitionFor('counter_affidavit')
    if (counter === null) throw new Error('the counter affidavit is missing')
    const stored = { id: 'date:filing_date', text: 'Date of filing: 1 February 1999.', source: 'advocate' as const,
      status: 'confirmed' as const, quote: null, createdAt: AT }
    const m = matter({ docTypeId: 'counter_affidavit', draftLanguage: 'hi', draftNumerals: 'devanagari',
      dateValues: { filing_date: '1999-02-01' }, facts: [stored] })
    const out = withDateFacts(m, counter)
    expect(out.facts).toEqual([stored])
    const oldId = { ...stored, id: 'f-old' }
    const byText = withDateFacts({ ...m, facts: [oldId] }, counter)
    expect(byText.facts).toEqual([oldId])
    const facts = new Map(out.facts.filter((f) => f.status === 'confirmed').map((f) => [f.id, f.text] as [string, string]))
    const result = enforceGrounding({ paragraphs: [
      { id: 'hi-1', text: 'दाख़िले की तिथि: १ फरवरी १९९९।', factIds: ['date:filing_date'] },
    ], questions: [] }, { ...ctx(facts), sectionId: 'preliminary_submissions' })
    expect(result.paragraphs.map((p) => p.text)).toEqual(['दाख़िले की तिथि: १ फरवरी १९९९।'])
    expect(result.dropped).toEqual([])
  })
})

// A paragraph that stands on a date the advocate entered is kept like any other paragraph: saving and loading the
// matter keeps its fact id, a revision keeps it, and the sworn rule counts it as a fact behind the paragraph.
describe('a paragraph that cites a date fact', () => {
  const paragraph = { id: 'p1', text: 'The cheque is dated 13 October 2026.', factIds: ['date:cheque_date'], basis: null }

  it('survives a save and a load with its fact id unchanged', () => {
    const stored = { ...matter(), sections: { notice_body: { sectionId: 'notice_body', status: 'drafted', currentRev: 1,
      staleBecause: null, revisions: [{ rev: 1, createdAt: AT, paragraphs: [paragraph], instruction: null, model: null,
        promptVersion: null }] } } };
    const parsed = parseMatterBody(JSON.parse(JSON.stringify(stored)) as Record<string, unknown>)
    if (!parsed.ok) throw new Error(parsed.errors.join(', '))
    expect(parsed.matter.sections.notice_body?.revisions[0]?.paragraphs[0]?.factIds).toEqual(['date:cheque_date'])
  })

  it('is a fact behind a sworn paragraph, so the sworn section is built rather than refused', () => {
    // The affidavit is sworn, so a paragraph of its own needs a fact behind it or a basis.
    const affidavit = (factIds: string[]) => ({ affidavit: { sectionId: 'affidavit', status: 'drafted' as const,
      currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
        paragraphs: [{ ...paragraph, factIds }], instruction: null, model: null, promptVersion: null }] } })
    const build = (m: MatterBodyV1) => () => buildSectionRequest({ m, matterId: 'm-1', sectionId: 'affidavit',
      instruction: null, requestId: 'r-1', passageText: () => null })
    // With no fact behind it and no basis, the sworn section refuses the paragraph.
    expect(build(matter({ sections: affidavit([]) }))).toThrow(/needs a basis/)
    // With the date fact behind it, the paragraph is sworn to something and the section is built.
    expect(build(matter({ sections: affidavit(['date:cheque_date']) }))).not.toThrow()
  })

  it('keeps its fact id through a new revision', () => {
    const m = matter()
    const next = appendRevision(m, 'notice_body', [paragraph],
      { instruction: null, model: null, promptVersion: null, at: AT })
    expect(next.sections.notice_body?.revisions.at(-1)?.paragraphs[0]?.factIds).toEqual(['date:cheque_date'])
  })
})
