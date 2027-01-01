// The one-person-or-several question's table, word printed by the earlier-petition sentence: a new petition
// (paperLayout 2) with one petitioner row whose name may hold several persons. Nothing chosen prints as today; a
// stored choice holds the exact name, so an edited name prints as today again; an old draft and two petitioner rows
// never change. Invented names only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { paragraphLabels } from './paragraphLabels'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { InterviewAnswer, MatterBodyV1, SectionDraft, SectionId } from './matter'

const NOW = '2099-01-01T00:00:00Z'
const KEY = 'party_row_persons'
const stored = (choice: 'one' | 'several', name: string): Record<string, string> => ({ [KEY]: `${choice}|${name}` })

const section = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }],
    instruction: null, model: null, promptVersion: null }],
})
const answer = (text: string): InterviewAnswer =>
  ({ key: 'earlier_proceedings', answer: text, notApplicable: false, answeredAt: NOW })

interface Options { paperLayout?: 2; docAnswers?: Record<string, string>; names?: string[]; interview?: InterviewAnswer[] }

const matter = (name: string, draftLanguage: 'en' | 'hi', options: Options = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Invented bare facts',
  reliefSought: '', stay: { sought: false, interimRelief: '' },
  parties: [
    ...(options.names ?? [name]).map((rowName, at) => ({
      id: `p${at + 1}`, role: 'petitioner' as const, order: at + 1, name: rowName, address: 'Invented One',
      age: '40', parentage: 'son of Invented Father', aliases: [], description: '',
    })),
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', address: 'Invented Two', aliases: [], description: '' },
  ],
  facts: [], chronology: [], annexures: [], interview: options.interview ?? [answer('No')],
  sections: { synopsis: section('synopsis', 'Invented synopsis.'), facts: section('facts', 'Invented facts.'),
    grounds: section('grounds', 'Invented grounds.'), prayer: section('prayer', 'Invented prayer.'),
    affidavit: section('affidavit', 'Invented affidavit.'), verification: section('verification', 'Invented verification.') },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  docTypeId: 'petition', draftLanguage,
  ...(options.paperLayout === 2 ? { paperLayout: 2 as const } : {}),
  ...(options.docAnswers === undefined ? {} : { docAnswers: options.docAnswers }),
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented 1',
    advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Invented Side',
    deponent: name, place: 'Invented Town', date: 'Invented 1 of Month, 2030', earlierPetition: 'none_filed' },
})

function earlierLines(m: MatterBodyV1): string[] {
  const template = structuredClone(COURT_TEMPLATE_DATA[0]!) as CourtTemplateV1
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'petition', template, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented petition', labels: paragraphLabels(m, 'petition', template.numbering),
    values: { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2030-01-10', caseNumber: 'Invented 1', deponent: 'Zorvan Quillfeather' },
    now: NOW, newId: () => `id-${++n}`, ...(m.draftLanguage === 'hi' ? { hindiLines: true } : {}),
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const out: string[] = []
  for (const sd of doc.sections) {
    if (sd.part !== 'earlier_proceedings') continue
    for (const b of sd.blocks) {
      if (b.kind === 'paragraph' || b.kind === 'heading') out.push(b.runs.map((r) => r.text).join(''))
    }
  }
  return out
}

const EN = (word: 'petitioner' | 'petitioners'): string =>
  `No earlier petition on this cause has been filed by the ${word} in this Hon'ble Court or in any other court.`
const HI = (word: 'याची' | 'याचियों'): string =>
  `इस वाद हेतुक से ${word} द्वारा इस माननीय न्यायालय या किसी अन्य न्यायालय में कोई पूर्व याचिका दायर नहीं की गई है।`
const printed = (name: string, lang: 'en' | 'hi', options: Options = {}): string[] =>
  earlierLines(matter(name, lang, { paperLayout: 2, ...options }))

// One row of the table: nothing chosen, One chosen and Several chosen, in English and in a Hindi draft.
type TableRow = {
  name: string
  none: { en: 'petitioner' | 'petitioners'; hi: 'याची' | 'याचियों' }
  one?: { en: 'petitioner' | 'petitioners'; hi: 'याची' | 'याचियों' }
  several?: { en: 'petitioner' | 'petitioners'; hi: 'याची' | 'याचियों' }
}

const ROWS: readonly TableRow[] = [
  { name: 'Elvar Pembick', none: { en: 'petitioner', hi: 'याची' } },
  { name: 'Elvar Pembick and Renna Tolby',
    none: { en: 'petitioners', hi: 'याची' }, one: { en: 'petitioner', hi: 'याची' }, several: { en: 'petitioners', hi: 'याचियों' } },
  { name: 'Elvar Pembick & Ors.',
    none: { en: 'petitioners', hi: 'याची' }, one: { en: 'petitioner', hi: 'याची' }, several: { en: 'petitioners', hi: 'याचियों' } },
  { name: 'Quill and Sons',
    none: { en: 'petitioner', hi: 'याची' }, one: { en: 'petitioner', hi: 'याची' }, several: { en: 'petitioners', hi: 'याचियों' } },
  { name: 'Ministry of Health and Welfare',
    none: { en: 'petitioner', hi: 'याची' }, one: { en: 'petitioner', hi: 'याची' }, several: { en: 'petitioners', hi: 'याचियों' } },
  { name: 'काल्पनिक पक्षकार व अन्य',
    none: { en: 'petitioners', hi: 'याची' }, one: { en: 'petitioner', hi: 'याची' }, several: { en: 'petitioners', hi: 'याचियों' } },
]

describe('the earlier-petition sentence and a choice stored for the one petitioner row', () => {
  for (const row of ROWS) {
    it(`${row.name}: nothing chosen prints as today in English and Hindi`, () => {
      expect(printed(row.name, 'en')).toEqual([EN(row.none.en)])
      expect(printed(row.name, 'hi')).toEqual([HI(row.none.hi)])
    })
    if (row.one !== undefined) {
      it(`${row.name}: One chosen prints the singular word in English and Hindi`, () => {
        expect(printed(row.name, 'en', { docAnswers: stored('one', row.name) })).toEqual([EN(row.one!.en)])
        expect(printed(row.name, 'hi', { docAnswers: stored('one', row.name) })).toEqual([HI(row.one!.hi)])
      })
    }
    if (row.several !== undefined) {
      it(`${row.name}: Several chosen prints the plural word in English and Hindi`, () => {
        expect(printed(row.name, 'en', { docAnswers: stored('several', row.name) })).toEqual([EN(row.several!.en)])
        expect(printed(row.name, 'hi', { docAnswers: stored('several', row.name) })).toEqual([HI(row.several!.hi)])
      })
    }
  }

  it('a chosen row whose name is edited prints as today again: the stored choice holds the exact name', () => {
    const old = stored('one', 'Elvar Pembick and Renna Tolby')
    expect(printed('Elvar Pembick and Renna Tolby Rao', 'en', { docAnswers: old })).toEqual([EN('petitioners')])
    expect(printed('Elvar Pembick and Renna Tolby Rao', 'hi', { docAnswers: old })).toEqual([HI('याची')])
  })

  it('two petitioner rows print the plural without any question', () => {
    const two = { names: ['Elvar Pembick', 'Renna Tolby'] }
    expect(printed('', 'en', two)).toEqual([EN('petitioners')])
    expect(printed('', 'hi', two)).toEqual([HI('याचियों')])
  })

  it('an old draft prints as at the start commit, and a stored key changes nothing', () => {
    const name = 'Elvar Pembick and Renna Tolby'
    const old = (lang: 'en' | 'hi', docAnswers?: Record<string, string>): MatterBodyV1 =>
      matter(name, lang, { interview: [], ...(docAnswers === undefined ? {} : { docAnswers }) })
    expect(earlierLines(old('en'))).toEqual([EN('petitioners')])
    expect(earlierLines(old('hi'))).toEqual([HI('याची')])
    expect(earlierLines(old('en', stored('one', name)))).toEqual([EN('petitioners')])
    expect(earlierLines(old('hi', stored('one', name)))).toEqual([HI('याची')])
  })
})
