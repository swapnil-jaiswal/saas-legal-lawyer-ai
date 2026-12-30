// Hindi dates read alike by every reader, the polite Hindi yes, the दि. lead-in and the quiet impossible-date note.
import { describe, expect, it } from 'vitest'
import { statedDates } from './grounding'
import { findContradictions } from './consistency'
import { DEFAULT_TEMPLATE } from './template'
import { holdsWrittenDate } from './printedTexts'
import { readWrittenDate } from './notesBeforeDownload'
import { noSuchDate } from './noSuchDate'
import { rowDay } from './hearingSheet'
import { isAppealLate, suggestedApplicationsFor } from './doctypes/appeals'
import type { ChronologyEntry, MatterBodyV1 } from './matter'
import type { IsoDate } from './types'

const AT = '2030-01-15T12:00:00Z'

const contradictionKinds = (text: string): string[] => {
  const matter: MatterBodyV1 = {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' },
    parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
      { id: 'pc', role: 'respondent', order: 3, name: 'District Magistrate', aliases: [], description: '' },
    ],
    facts: [], chronology: [{
      id: 'c1', date: '2021-04-12', dateText: '12 April 2021', event: 'Order passed',
      factIds: [], annexureId: null, quote: null, status: 'confirmed',
    }],
    annexures: [], interview: [],
    sections: { facts: {
      sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: 'f1', text, factIds: [], basis: null }],
        instruction: null, model: null, promptVersion: null }],
    } },
    questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
  }
  return findContradictions(matter, DEFAULT_TEMPLATE, () => 'id').map((one) => one.kind)
}

const row = (dateText: string): ChronologyEntry => ({
  id: 'c1', date: null, dateText, event: 'Order passed', factIds: [], annexureId: null, quote: null, status: 'confirmed',
})

const appealMatter = (answer: string): Pick<MatterBodyV1, 'interview' | 'questions' | 'docAnswers'> => ({
  interview: [], questions: [], docAnswers: { appeal_late: answer },
})

describe('Hindi dates: the reported inputs', () => {
  it('reads a hyphenated Hindi date in grounding', () => {
    expect(statedDates('13-अक्टूबर-2026').map((stated) => stated.date)).toEqual([{ day: 13, month: 10, year: 2026 }])
    expect(statedDates('13-अक्टूबर सन् 2026').length).toBe(1)
    expect(holdsWrittenDate('दिनांक 13-अक्टूबर-2026 को।', '2026-10-13' as IsoDate)).toBe(true)
  })

  it('raises date_not_in_chronology for a hyphenated Hindi date in facts', () => {
    expect(contradictionKinds('आदेश 15-अप्रेल-2021 को हुआ।')).toEqual(['date_not_in_chronology'])
    expect(contradictionKinds('आदेश 15 अप्रैल 2021 को हुआ।')).toEqual(['date_not_in_chronology'])
    expect(contradictionKinds('आदेश १५ अप्रेल २०२१ को हुआ।')).toEqual(['date_not_in_chronology'])
    expect(contradictionKinds('आदेश 12-अप्रैल-2021 को हुआ।')).toEqual([])
  })

  it('reads a hyphenated Hindi date in every date reader', () => {
    expect(readWrittenDate('13-अक्टूबर-2026')).toBe('2026-10-13')
    expect(rowDay(row('13-अक्टूबर-2026'))).toBe('2026-10-13')
    expect(holdsWrittenDate('13-अक्टूबर-2026', '2026-10-13' as IsoDate)).toBe(true)
  })

  it('reads the polite Hindi yes as yes', () => {
    for (const answer of ['जी हाँ', 'जी हां', 'जी, हाँ']) {
      expect(isAppealLate('fafo', appealMatter(answer)), answer).toBe(true)
      expect(suggestedApplicationsFor('fafo', appealMatter(answer)), answer).toEqual(['condonation_application'])
    }
    for (const answer of ['हाँ जी', 'हाँ', 'हाँ, 40 दिन देरी', 'हां, देरी हुई']) {
      expect(isAppealLate('fafo', appealMatter(answer)), answer).toBe(true)
      expect(suggestedApplicationsFor('fafo', appealMatter(answer)), answer).toEqual(['condonation_application'])
    }
  })

  it('reads दि. as a date lead-in', () => {
    expect(readWrittenDate('दिनांक 12 अप्रैल 2021')).toBe('2021-04-12')
    expect(readWrittenDate('दि. 12 अप्रैल 2021')).toBe('2021-04-12')
    expect(readWrittenDate('दि. 12.04.2021')).toBe('2021-04-12')
    expect(readWrittenDate('दि० 12.04.2021')).toBe('2021-04-12')
    expect(noSuchDate('दिनांक 31 फ़रवरी 2026')).toBe(true)
    expect(noSuchDate('दि. 31 फ़रवरी 2026')).toBe(true)
  })

  it('reads the Hindi abbreviation sign ॰ as the दि. lead-in', () => {
    expect(readWrittenDate('दि॰ 12 अप्रैल 2021')).toBe('2021-04-12')
    expect(readWrittenDate('दि॰ 12.04.2021')).toBe('2021-04-12')
    expect(noSuchDate('दि॰ 31 फ़रवरी 2026')).toBe(true)
  })

  it('reads month-first dates the same way in the hearing sheet as everywhere else', () => {
    expect(rowDay(row('October-13-2026'))).toBeNull()
    expect(rowDay(row('अक्टूबर-13-2026'))).toBeNull()
    expect(rowDay(row('October 13 2026'))).toBe('2026-10-13')
  })

  it('reads an answer starting with yes as yes, as before the Hindi yes words', () => {
    for (const answer of ['Yes, not within time', 'yes, not filed in time', 'जी हाँ नहीं', 'जी हाँ, नहीं']) {
      expect(isAppealLate('fafo', appealMatter(answer)), answer).toBe(true)
      expect(suggestedApplicationsFor('fafo', appealMatter(answer)), answer).toEqual(['condonation_application'])
    }
  })

  it('reads the precomposed फ़ in a Hindi month', () => {
    expect(holdsWrittenDate('दिनांक १३ \u095Eरवरी २०२६ को।', '2026-02-13' as IsoDate)).toBe(true)
    expect(noSuchDate('31 \u095Eरवरी 2026')).toBe(true)
    expect(noSuchDate('31 फ़रवरी 2026')).toBe(true)
  })

  it('allows an era word after the year in the impossible-date note', () => {
    expect(holdsWrittenDate('दिनांक १३ अक्टूबर २०२६ ई. को।', '2026-10-13' as IsoDate)).toBe(true)
    expect(noSuchDate('31 फ़रवरी 2026 ई.')).toBe(true)
    expect(noSuchDate('31 फ़रवरी सन् 2026')).toBe(true)
    expect(noSuchDate('31 फ़रवरी 2026 ईसवी')).toBe(true)
    expect(noSuchDate('31 फ़रवरी 2026 ई०')).toBe(true)
  })
})
