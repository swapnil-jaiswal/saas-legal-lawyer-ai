// Rule 1.60.0 (writ-statement): a new writ petition (paperLayout: 2) stops the download when 'none filed' is
// chosen beside a recorded earlier case or a typed answer, except the exact short no list; it also stops when the
// built document holds no statement about earlier petitions at all. Old drafts only keep a note and their text.
// Input table for every row: the input, the wanted gate status, the named places (Fix targets), and the statement.
// WANTED rows use it.fails until the build on L1's joined head makes them pass.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { paragraphLabels } from './paragraphLabels'
import { exportGate } from './exportGate'
import { messageIn } from './messages'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { ExportGate, ExportGateItem } from './export'
import type { InterviewAnswer, MatterBodyV1, SectionDraft, SectionId } from './matter'

const NOW = '2099-01-01T00:00:00Z'

const templates = (): CourtTemplateV1[] =>
  COURT_TEMPLATE_DATA.map((one) => structuredClone(one) as CourtTemplateV1)

const section = (sectionId: SectionId, text: string): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, paragraphs: [{ id: `${sectionId}-1`, text, factIds: [], basis: 'records' }],
    instruction: null, model: null, promptVersion: null }],
})

const DETAILS = {
  court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented 1',
  advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', counselFor: 'Invented Side',
  deponent: 'Zorvan Quillfeather', place: 'Invented Town', date: 'Invented 1 of Month, 2030',
}

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const base: MatterBodyV1 = {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: 'Invented bare facts',
    reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', address: 'Invented One',
        age: '40', parentage: 'son of Invented Father', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', address: 'Invented Two',
        aliases: [], description: '' },
    ], facts: [], chronology: [], annexures: [], interview: [], sections: {
      synopsis: section('synopsis', 'Invented synopsis.'),
      facts: section('facts', 'Invented facts.'),
      grounds: section('grounds', 'Invented grounds.'),
      prayer: section('prayer', 'Invented prayer.'),
      affidavit: section('affidavit', 'Invented affidavit.'),
      verification: section('verification', 'Invented verification.'),
    }, questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
    caseDetails: { ...DETAILS },
  }
  const merged: MatterBodyV1 = { ...base, ...over }
  return { ...merged, caseDetails: { ...DETAILS, ...(over.caseDetails ?? {}) } }
}

const answer = (text: string, notApplicable = false): InterviewAnswer =>
  ({ key: 'earlier_proceedings', answer: text, notApplicable, answeredAt: NOW })

const choose = (m: MatterBodyV1, choice: 'none_filed' | 'filed'): MatterBodyV1 =>
  ({ ...m, caseDetails: { ...m.caseDetails, earlierPetition: choice } })

const reopened = (m: MatterBodyV1): MatterBodyV1 => JSON.parse(JSON.stringify(m)) as MatterBodyV1

const STANDARD_EN_NEW = "No earlier petition on this cause has been filed by the petitioner in this Hon'ble Court or in any other court."
const STANDARD_EN_OLD = "No earlier petition on this cause has been filed by the petitioners in this Hon'ble Court or in any other court."
const STANDARD_HI = 'इस वाद हेतुक से याची द्वारा इस माननीय न्यायालय या किसी अन्य न्यायालय में कोई पूर्व याचिका दायर नहीं की गई है।'

const standardLine = (m: MatterBodyV1): string =>
  m.draftLanguage === 'hi' ? STANDARD_HI : (m.paperLayout === 2 ? STANDARD_EN_NEW : STANDARD_EN_OLD)

const PLACE_CHOICE = 'Case details, earlier petition'
const PLACE_ANSWER = 'Earlier proceedings, written answer'
const PLACE_ROW_1 = 'Earlier proceedings, row 1'

// The Fix targets of the named places: Case details (Entry, case fold) and Earlier proceedings (Entry, questions).
const CONFLICT_ANSWER_PLACES = [PLACE_CHOICE, PLACE_ANSWER]
const CONFLICT_CASE_PLACES = [PLACE_CHOICE, PLACE_ROW_1]

const STOP_MESSAGE_EN = "Case details says 'none filed' and Earlier proceedings has an earlier case or answer. Undo 'none filed' or empty the other."
const STOP_MESSAGE_HI = "मुकदमे की जानकारी में 'पहले कोई याचिका दाख़िल नहीं हुई' चुना है और पूर्व कार्यवाही में पूर्व याचिका या उत्तर दर्ज है। इसे हटाएँ या दूसरे को खाली करें।"

function gateOf(m: MatterBodyV1, template: CourtTemplateV1): ExportGate {
  return exportGate({ matter: m, template, unconfirmed: [],
    citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: { items: [], complete: true }, importPending: false, defects: [] })
}

const earlierItem = (g: ExportGate): ExportGateItem | undefined =>
  g.items.find((one) => (one.id as string) === 'earlier_petition')

function earlierOf(m: MatterBodyV1, template: CourtTemplateV1): { lines: string[]; warnings: string[] } {
  const labels = paragraphLabels(m, 'petition', template.numbering)
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'petition', template, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented petition', labels,
    values: { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-1', place: 'Invented Town',
      date: '2030-01-10', caseNumber: 'Invented 1', deponent: 'Zorvan Quillfeather' },
    now: NOW, newId: () => `id-${++n}`, ...(m.draftLanguage === 'hi' ? { hindiLines: true } : {}),
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const lines: string[] = []
  for (const sd of doc.sections) {
    if (sd.part !== 'earlier_proceedings') continue
    for (const b of sd.blocks) {
      if (b.kind === 'paragraph' || b.kind === 'heading') lines.push(b.runs.map((r) => r.text).join(''))
    }
  }
  return { lines, warnings: doc.warnings.map((w) => w.code) }
}

const bothLanguages = (over: Partial<MatterBodyV1>): MatterBodyV1[] =>
  (['en', 'hi'] as const).map((draftLanguage) => matter({ ...over, draftLanguage }))

type ExpectedLine = (m: MatterBodyV1) => string

function expectAllowed(m: MatterBodyV1, lines: ExpectedLine): void {
  for (const template of templates()) {
    const g = gateOf(m, template)
    const item = earlierItem(g)
    expect(item?.status).toBe('pass')
    expect(item?.detail).toEqual([])
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).not.toContain('earlier_petition')
    const out = earlierOf(m, template)
    expect(out.lines).toEqual([lines(m)])
    expect(out.warnings).not.toContain('earlier_petition_conflict')
  }
}

function expectStop(m: MatterBodyV1, places: readonly string[],
  kind: 'none_filed' | 'no_statement' = 'none_filed'): void {
  for (const template of templates()) {
    const g = gateOf(m, template)
    const item = earlierItem(g)
    expect(item?.status).toBe('block')
    expect(item?.detail).toEqual([...places])
    expect(g.canExport).toBe(false)
    expect(g.blockedBy).toEqual(['earlier_petition'])
    const out = earlierOf(m, template)
    expect(out.lines).toEqual([])
  }
  if (kind === 'none_filed') {
    expect(messageIn('en', 'earlier_petition')).toBe(STOP_MESSAGE_EN)
    expect(messageIn('hi', 'earlier_petition')).toBe(STOP_MESSAGE_HI)
  } else {
    expect(messageIn('en', 'earlier_petition')).toContain('Case details')
    expect(messageIn('en', 'earlier_petition')).toContain('Earlier proceedings')
    expect(messageIn('hi', 'earlier_petition')).toContain('मुकदमे की जानकारी')
    expect(messageIn('hi', 'earlier_petition')).toContain('पूर्व कार्यवाही')
  }
}

function expectOldDraft(m: MatterBodyV1, lines: readonly string[], earlierWarnings: readonly string[]): void {
  for (const template of templates()) {
    const g = gateOf(m, template)
    expect(earlierItem(g)).toBeUndefined()
    expect(g.canExport).toBe(true)
    expect(g.blockedBy).not.toContain('earlier_petition')
    const out = earlierOf(m, template)
    expect(out.lines).toEqual([...lines])
    expect(out.warnings.filter((code) => code.startsWith('earlier_petition'))).toEqual([...earlierWarnings])
  }
}

const LIST_WORDS = ['No', 'None', 'Nil', 'N/A', 'Not applicable', 'नहीं', 'कोई नहीं', 'शून्य'] as const
const LIST_WORD_ALREADY_RIGHT = new Set<string>(['No', 'None', 'Nil', 'नहीं', 'कोई नहीं'])

describe('none filed alone and with allowed short no answers', () => {
  it('none filed alone prints the standard statement and does not stop', () => {
    for (const m of bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' } })) {
      expectAllowed(m, (one) => standardLine(one))
    }
  })

  it('none filed with a blank answer or a not-applicable answer prints the standard statement and does not stop', () => {
    const cases: Partial<MatterBodyV1>[] = [
      { paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('   ')] },
      { paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Invented answer', true)] },
    ]
    for (const over of cases) {
      for (const m of bothLanguages(over)) expectAllowed(m, (one) => standardLine(one))
    }
  })

  for (const word of LIST_WORDS) {
    const title = `none filed with the list word ${JSON.stringify(word)} prints the standard statement and does not stop`
    const run = (): void => {
      for (const m of bothLanguages({
        paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer(word)],
      })) expectAllowed(m, (one) => standardLine(one))
    }
    if (LIST_WORD_ALREADY_RIGHT.has(word)) it(title, run)
    else it.fails(`WANTED: ${title}`, run)
  }

  for (const word of LIST_WORDS) {
    const hindi = /[\u0900-\u097F]/u.test(word)
    const variants = [`  ${hindi ? word : word.toUpperCase()}.  `,
      ...(hindi ? [`  ${word}।  `] : [])]
    const title = `none filed with list word ${JSON.stringify(word)} in capitals, spaces and a full stop does not stop`
    const run = (): void => {
      for (const text of variants) {
        for (const m of bothLanguages({
          paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer(text)],
        })) expectAllowed(m, (one) => standardLine(one))
      }
    }
    if (word === 'No') it(title, run)
    else it.fails(`WANTED: ${title}`, run)
  }
})

describe('none filed with an earlier case or a typed answer stops (new writ petition)', () => {
  it.fails('WANTED: none filed with a recorded earlier case blocks, names both places and prints no statement', () => {
    for (const m of bothLanguages({
      paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Invented case one'],
    })) expectStop(m, CONFLICT_CASE_PLACES)
  })

  it.fails('WANTED: none filed with the sentence WP 123/2020 was dismissed as withdrawn blocks, names both places and prints no statement', () => {
    for (const m of bothLanguages({
      paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: [answer('WP 123/2020 was dismissed as withdrawn')],
    })) expectStop(m, CONFLICT_ANSWER_PLACES)
  })

  it.fails('WANTED: none filed with a Hindi sentence about an earlier case blocks, names both places and prints no statement', () => {
    for (const m of bothLanguages({
      paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: [answer('पहले की याचिका खारिज कर दी गई थी।')],
    })) expectStop(m, CONFLICT_ANSWER_PLACES)
  })

  it.fails('WANTED: none filed with the ordinary sentence "No earlier petition has been filed" must STOP (not a list word)', () => {
    for (const m of bothLanguages({
      paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: [answer('No earlier petition has been filed')],
    })) expectStop(m, CONFLICT_ANSWER_PLACES)
  })

  it.fails('WANTED: none filed with the answer "The papers are with the clerk." that is not understood blocks, names both places and prints no statement', () => {
    for (const m of bothLanguages({
      paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: [answer('The papers are with the clerk.')],
    })) expectStop(m, CONFLICT_ANSWER_PLACES)
  })

  it.fails('WANTED: a reopened draft with none filed and the sentence still blocks, names both places and prints no statement', () => {
    const base = matter({
      paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' },
      interview: [answer('WP 123/2020 was dismissed as withdrawn')],
    })
    for (const lang of ['en', 'hi'] as const) {
      expectStop(reopened({ ...base, draftLanguage: lang }), CONFLICT_ANSWER_PLACES)
    }
  })

  it.fails('WANTED: choosing none filed twice with a recorded case still blocks, names both places and prints no statement', () => {
    const once = choose(matter({
      paperLayout: 2, earlierProceedingRefs: ['Invented case one'],
    }), 'none_filed')
    for (const lang of ['en', 'hi'] as const) {
      expectStop(choose({ ...once, draftLanguage: lang }, 'none_filed'), CONFLICT_CASE_PLACES)
    }
  })

  it('choosing none filed twice alone prints the standard statement and does not stop', () => {
    const once = choose(matter({ paperLayout: 2 }), 'none_filed')
    for (const lang of ['en', 'hi'] as const) {
      expectAllowed(choose({ ...once, draftLanguage: lang }, 'none_filed'), (one) => standardLine(one))
    }
  })
})

describe('a new writ petition stops when the built document has no earlier statement at all', () => {
  it.fails('WANTED: no choice and empty answer blocks, names both places and prints no statement', () => {
    for (const m of bothLanguages({ paperLayout: 2 })) expectStop(m, CONFLICT_ANSWER_PLACES, 'no_statement')
  })

  it('no choice with a recorded case warns unset, prints the recorded case and does not stop', () => {
    for (const m of bothLanguages({ paperLayout: 2, earlierProceedingRefs: ['Invented case one'] })) {
      for (const template of templates()) {
        const g = gateOf(m, template)
        const item = earlierItem(g)
        expect(item?.status).toBe('warn')
        expect(item?.detail).toEqual(['unset'])
        expect(g.canExport).toBe(true)
        expect(g.blockedBy).not.toContain('earlier_petition')
        const out = earlierOf(m, template)
        expect(out.lines).toEqual(['Invented case one'])
        expect(out.warnings).toContain('earlier_petition_unset')
      }
    }
  })

  it('no choice with a typed answer prints the answer and does not stop', () => {
    for (const m of bothLanguages({ paperLayout: 2, interview: [answer('Invented written answer.')] })) {
      for (const template of templates()) {
        const g = gateOf(m, template)
        const item = earlierItem(g)
        expect(item?.status).toBe('pass')
        expect(item?.detail).toEqual([])
        expect(g.canExport).toBe(true)
        expect(g.blockedBy).not.toContain('earlier_petition')
        const out = earlierOf(m, template)
        expect(out.lines).toEqual(['Invented written answer.'])
        expect(out.warnings).toContain('earlier_petition_unset')
      }
    }
  })
})

describe('old drafts keep a note only and their text unchanged', () => {
  it('old draft none filed alone prints the old standard statement and the gate has no earlier petition item', () => {
    for (const m of bothLanguages({ caseDetails: { earlierPetition: 'none_filed' } })) {
      expectOldDraft(m, [standardLine(m)], [])
    }
  })

  it('old draft none filed with a recorded case prints no statement and keeps the conflict note', () => {
    for (const m of bothLanguages({
      caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Invented case one'],
    })) expectOldDraft(m, [], ['earlier_petition_conflict'])
  })

  it('old draft none filed with a sentence prints no statement and keeps the conflict note', () => {
    for (const m of bothLanguages({
      caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('WP 123/2020 was dismissed as withdrawn')],
    })) expectOldDraft(m, [], ['earlier_petition_conflict'])
  })

  it('old draft none filed with any list word prints no statement and keeps the conflict note', () => {
    for (const word of LIST_WORDS) {
      for (const m of bothLanguages({
        caseDetails: { earlierPetition: 'none_filed' }, interview: [answer(word)],
      })) expectOldDraft(m, [], ['earlier_petition_conflict'])
    }
  })

  it('old draft none filed with the ordinary sentence prints no statement and keeps the conflict note', () => {
    for (const m of bothLanguages({
      caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('No earlier petition has been filed')],
    })) expectOldDraft(m, [], ['earlier_petition_conflict'])
  })

  it('old draft no choice and empty answer prints no statement and keeps the unset note', () => {
    for (const m of bothLanguages({})) expectOldDraft(m, [], ['earlier_petition_unset'])
  })

  it('old draft no choice with a recorded case prints the recorded case and keeps the unset note', () => {
    for (const m of bothLanguages({ earlierProceedingRefs: ['Invented case one'] })) {
      expectOldDraft(m, ['Invented case one'], ['earlier_petition_unset'])
    }
  })

  it('old draft no choice with a typed answer prints no statement and keeps the unset note', () => {
    for (const m of bothLanguages({ interview: [answer('Invented written answer.')] })) {
      expectOldDraft(m, [], ['earlier_petition_unset'])
    }
  })

  it('old draft reopened with none filed and a sentence keeps the conflict note and prints no statement', () => {
    const base = matter({
      caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('WP 123/2020 was dismissed as withdrawn')],
    })
    for (const lang of ['en', 'hi'] as const) {
      expectOldDraft(reopened({ ...base, draftLanguage: lang }), [], ['earlier_petition_conflict'])
    }
  })

  it('old draft choosing none filed twice with a recorded case keeps the conflict note and prints no statement', () => {
    const once = choose(matter({ earlierProceedingRefs: ['Invented case one'] }), 'none_filed')
    for (const lang of ['en', 'hi'] as const) {
      expectOldDraft(choose({ ...once, draftLanguage: lang }, 'none_filed'), [], ['earlier_petition_conflict'])
    }
  })
})
