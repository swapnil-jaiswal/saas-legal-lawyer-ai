import { describe, expect, it } from 'vitest'
import { emptyMatter } from '../matterOps'
import { buildPart } from '../parts'
import { COURT_TEMPLATE_DATA } from '../templateData'
import { buildCaseDocument } from '../buildDocument'
import { buildIndexPlan } from '../indexPlan'
import { resolveExportRefs } from '../exportRefs'
import { ALL_DEFINITIONS } from '../doctypes'
import { sameEnglishLabel } from '../hindiPrint'
import type { CourtTemplateV1 } from '../courtFormat'
import type { CaseDocument, DocBlock } from '../document'
import type { BuildVakalatnamaFn } from './contract'
import type { MatterBodyV1, Party } from '../matter'
import { readVakalatnamaFields } from './fields'
import { VAKALATNAMA_HINDI_SIDES } from './wording'
import { buildVakalatnama } from './build'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })
const P1 = party('p1', 'petitioner', 1, 'Invented Rohan')
const P2 = party('p2', 'petitioner', 2, 'Invented Vaidehi')
const R1 = party('r1', 'respondent', 1, 'Invented Board')
const R2 = party('r2', 'respondent', 2, 'Invented Trust')
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), applicationSides: 'applicant', parties: [P1, P2, R1, R2], ...over })
let n = 0
const VALUES = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }
const built = (m: MatterBodyV1, document: Parameters<BuildVakalatnamaFn>[0]['document'], clients: string[]): CaseDocument => buildVakalatnama({ matter: m, document,
  template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, usedFallback: false, unconfirmed: [], paperSize: 'A4',
  title: 'Invented draft', labels: new Map(), now: '2026-12-23T09:00:00.000Z',
  values: VALUES, newId: () => `id${(n += 1)}` }, { ...readVakalatnamaFields(m), clients }, buildPart)
const textOf = (block: DocBlock): string => (block.kind === 'pageBreak' ? '' : block.kind === 'table'
  ? block.rows.map((r) => r.cells.map((c) => ('text' in c.value ? c.value.text : '')).join(' | ')).join('\n')
  : `${block.label === null ? '' : `${block.label} `}${block.runs.map((r) => r.text).join('')}`)
const textsOf = (doc: CaseDocument, pick: (section: CaseDocument['sections'][number]) => boolean): string[] =>
  doc.sections.filter(pick).flatMap((section) => section.blocks.map(textOf))
const paper = (m: MatterBodyV1, document: Parameters<BuildVakalatnamaFn>[0]['document'], clients: string[]): string =>
  textsOf(built(m, document, clients), (s) => s.part !== 'cause_title').join('\n')

describe('who starts ticked', () => {
  const ticked = (counselFor: string): readonly string[] => readVakalatnamaFields(matter({ caseDetails: { counselFor } })).clients
  it('is the other side when counsel for names it in other words', () => {
    for (const words of ['Opposite party', 'Opposite Parties No. 1 and 2', 'Defendant', 'प्रत्यर्थी', 'विपक्षी', 'Non-applicant', 'अनावेदक']) {
      expect(ticked(words), words).toEqual(['r1', 'r2'])
    }
  })
  it('follows the side named first', () => {
    for (const words of ['Appellant (defendant below)', 'Petitioner against respondent No. 1', 'Appellant']) {
      expect(ticked(words), words).toEqual(['p1', 'p2'])
    }
  })
  it('is the respondents for an application to vacate the interim order', () => {
    expect(readVakalatnamaFields(matter({ docTypeId: 'interim_order_application' })).clients).toEqual(['r1', 'r2'])
    expect(readVakalatnamaFields(matter({ docTypeId: 'interim_order_application', caseDetails: { counselFor: 'Petitioner' } }))
      .clients).toEqual(['p1', 'p2'])
  })
})

describe('the date', () => {
  it('is kept while its year is still being typed in the date box', () => {
    for (const date of ['0002-12-23', '0020-12-23']) {
      expect(readVakalatnamaFields(matter({ fieldValues: { 'vakalatnama.date': date } })).date).toBe(date)
    }
  })
})

describe('the side of several clients', () => {
  it('is plural in a type that names its sides itself', () => {
    expect(paper(matter(), 'first_appeal', ['p1', 'p2'])).toContain('the appellants in the above case')
    // The five general applications print their own Applicant and Opposite party labels, so the sentence does too.
    expect(paper(matter(), 'misc_application', ['r1', 'r2'])).toContain('the opposite parties in the above case')
    expect(paper(matter(), 'misc_application', ['p1'])).toContain('the applicant in the above case')
    expect(paper(matter(), 'interim_relief_application', ['r1', 'r2'])).toContain('the respondents in the above case')
    expect(paper(matter(), 'criminal_application', ['r1', 'r2'])).toContain('the opposite parties in the above case')
    expect(paper(matter(), 'criminal_application', ['p1'])).toContain('the applicant in the above case')
    expect(paper(matter({ draftLanguage: 'hi' }), 'criminal_application', ['p1'])).not.toContain('Applicant')
    expect(paper(matter(), 'first_appeal', ['p1'])).toContain('the appellant in the above case')
  })
  it('counts and names each side in Hindi when the clients stand on both', () => {
    const hi = matter({ draftLanguage: 'hi' })
    const one = paper(hi, 'petition', ['p1', 'r1'])
    expect(one).not.toContain('गण')
    expect(paper(hi, 'first_appeal', ['p1', 'r1'])).toContain('अपीलार्थी')
  })
})

describe('the document type own side words in the vakalatnama', () => {
  it('prints the appeal side words in the cause title in English and Hindi', () => {
    for (const [lang, want, notWant] of [['en', '…Appellant(s)', '…Petitioner(s)'],
      ['hi', '…अपीलार्थी(गण)', '…याचिकाकर्ता(गण)']] as const) {
      const cause = textsOf(built(matter({ draftLanguage: lang }), 'first_appeal', ['p2', 'r1']),
        (s) => s.part === 'cause_title').join('\n')
      expect(cause, lang).toContain(want)
      expect(cause, lang).not.toContain(notWant)
    }
  })
  it('prints the Hindi word of each side, never English', () => {
    const hi = matter({ draftLanguage: 'hi' })
    expect(paper(hi, 'misc_application', ['p1'])).toContain('उपर्युक्त मामले में आवेदक')
    expect(paper(hi, 'misc_application', ['r1'])).toContain('उपर्युक्त मामले में प्रत्यर्थी')
    // decision (point 7): the vakalatnama says what the draft's own cause title says; for the Hindi injunction
    // and replication that is Plaintiff and Defendant.
    const injunction = paper(hi, 'injunction_application', ['p1'])
    const ownInjunction = draftCauseWords(hi, 'injunction_application')
    expect(ownInjunction).toContain('Plaintiff')
    expect(injunction).toContain(`उपर्युक्त मामले में ${ownInjunction.find((w) => w === 'Plaintiff') as string}`)
    expect(sideWordsIn(injunction.split('\n'))).toEqual(['Plaintiff'])
    expect(injunction).not.toContain('वादी')
    const replication = paper(hi, 'replication', ['r1', 'r2'])
    const ownReplication = draftCauseWords(hi, 'replication')
    expect(ownReplication).toContain('Defendant')
    expect(replication).toContain(`उपर्युक्त मामले में ${englishWord(ownReplication.find((w) => w === 'Defendant') as string, 2)}`)
    expect(replication).not.toContain('प्रतिवादीगण')
    const notice = paper(hi, 'notice_ni_138', ['p1'])
    expect(notice).toContain('उपर्युक्त नोटिस में याचिकाकर्ता')
    expect(notice).not.toMatch(/sender/i)
    expect(paper(hi, 'notice_tpa_106', ['r1'])).toContain('उपर्युक्त नोटिस में प्रतिवादी')
  })
})

const SIDE_WORDS = ['Petitioner', 'Respondent', 'Proforma', 'Appellant', 'Applicant', 'Opposite party', 'Plaintiff',
  'Defendant', 'Sender', 'Addressee', 'याचिकाकर्ता', 'प्रतिवादी', 'प्रपत्र प्रतिवादी', 'अपीलार्थी', 'आवेदक',
  'प्रत्यर्थी', 'वादी'] as const
const sideWordsIn = (texts: readonly string[]): string[] => {
  const joined = texts.join('\n')
  return SIDE_WORDS.filter((word) => new RegExp(`(?<![\\u0900-\\u097F])${word}`, 'u').test(joined))
}
const HINDI_SIDE_OF: Readonly<Record<string, string>> = {
  Petitioner: 'याचिकाकर्ता', Respondent: 'प्रतिवादी', 'Proforma respondent': 'प्रपत्र प्रतिवादी',
  Appellant: 'अपीलार्थी', Applicant: 'आवेदक', 'Opposite party': 'प्रत्यर्थी', Plaintiff: 'वादी',
  Defendant: 'प्रतिवादी', Sender: 'याचिकाकर्ता', Addressee: 'प्रतिवादी',
}
// An application that follows the main petition prints the petition's side words in Hindi, not its own definition label.
const MAIN_PETITION_APPLICATIONS = ['interim_relief_application']
const GENERAL_APPLICATIONS = ['misc_application', 'condonation_application', 'early_hearing_application',
  'amendment_application', 'substitution_application']
const followsMainPetition = (definition: (typeof ALL_DEFINITIONS)[number]): boolean =>
  MAIN_PETITION_APPLICATIONS.includes(definition.id)
const hindiSideFor = (definition: (typeof ALL_DEFINITIONS)[number], role: 'petitioner' | 'respondent'): string => {
  const label = definition.parties.find((side) => side.role === role)?.label ?? ''
  return !followsMainPetition(definition) && HINDI_SIDE_OF[label] !== undefined
    ? HINDI_SIDE_OF[label] as string : (role === 'petitioner' ? 'याचिकाकर्ता' : 'प्रतिवादी')
}
const englishWord = (label: string, count: number): string => {
  const word = label.replace(/^[\s.\u2026]+/, '').toLowerCase()
  return count === 1 ? word : word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`
}
const ownDocument = (m: MatterBodyV1, id: string): CaseDocument => {
  let k = 0
  return buildCaseDocument({
    matter: m, document: id, template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1, usedFallback: false,
    unconfirmed: [], paperSize: 'A4', title: 'Invented', labels: new Map(), values: VALUES as never,
    now: '2026-12-23T09:00:00.000Z', newId: () => `own${(k += 1)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const draftCauseWords = (m: MatterBodyV1, id: string): string[] =>
  sideWordsIn(textsOf(ownDocument(m, id), (s) => s.part === 'cause_title' || s.sectionId === 'cause_title'))

describe('a document type with side labels of its own', () => {
  const OWN = ALL_DEFINITIONS.filter((d) => d.parties.some((side) => (side.role === 'petitioner' || side.role === 'respondent')
    && !sameEnglishLabel(side.label, side.role === 'petitioner' ? 'Petitioner' : 'Respondent')))
  it('is the appeals, the applicant and plaintiff papers, the notices and the bail application', () => {
    expect(OWN.map((d) => d.id)).toEqual(expect.arrayContaining(['first_appeal', 'second_appeal', 'fafo', 'special_appeal',
      'misc_application', 'condonation_application', 'early_hearing_application', 'amendment_application',
      'substitution_application', 'interim_relief_application', 'injunction_application', 'replication',
      'evidence_affidavit', 'notice_tpa_106', 'notice_ni_138', 'criminal_application']))
  })
  it('prints the same side words in the vakalatnama cause title as in the type own cause title in English', () => {
    for (const definition of OWN) {
      const hasCause = definition.layout.some((slot) => slot.kind === 'part' && slot.part === 'cause_title')
      const m = matter({ draftLanguage: 'en' })
      if (!hasCause) {
        const mine = textsOf(built(m, definition.id, ['p1', 'r1']), (s) => s.part === 'cause_title').join('\n')
        expect(mine, definition.id).toContain('Sender')
        expect(mine, definition.id).toContain('Addressee')
        expect(mine, definition.id).not.toMatch(/Petitioner|Respondent/)
        continue
      }
      const own = sideWordsIn(textsOf(ownDocument(m, definition.id), (s) => s.part === 'cause_title' || s.sectionId === 'cause_title'))
      for (const clients of [['p1'], ['p1', 'p2'], ['r1'], ['r1', 'r2']]) {
        const mine = sideWordsIn(textsOf(built(m, definition.id, clients), (s) => s.part === 'cause_title'))
        expect(mine, `${definition.id} en ${clients.join(',')}`).toEqual(own)
      }
    }
  })
  it('prints a Hindi cause title with the Hindi word of the type’s own side label where the draft has one', () => {
    // decision (point 7): the draft's own cause title prints Plaintiff and Defendant in these three papers.
    const DRAFT_ENGLISH_LABELS = new Set(['injunction_application', 'replication', 'evidence_affidavit'])
    for (const definition of OWN) {
      const m = matter({ draftLanguage: 'hi' })
      const words = (['petitioner', 'respondent'] as const).map((role) => hindiSideFor(definition, role))
      for (const clients of [['p1'], ['p1', 'p2'], ['r1'], ['r1', 'r2']]) {
        const texts = textsOf(built(m, definition.id, clients), (s) => s.part === 'cause_title').join('\n')
        const mine = sideWordsIn(texts.split('\n'))
        const where = `${definition.id} hi ${clients.join(',')}`
        if (DRAFT_ENGLISH_LABELS.has(definition.id)) {
          const ownWords = draftCauseWords(m, definition.id)
          expect(mine, where).toEqual(ownWords)
          expect(texts, where).toContain('Plaintiff')
          expect(texts, where).toContain('Defendant')
          continue
        }
        const english = mine.filter((word) => /^[A-Za-z]/.test(word))
        expect(english, where).toEqual([])
        for (const word of words) expect(texts, where).toContain(word)
        const wrong = mine.filter((word) => !words.includes(word))
        expect(wrong, where).toEqual([])
      }
    }
  })
  it('names a notice in English with its own sender label and addressee label, never Petitioner or Respondent', () => {
    const m = matter({ draftLanguage: 'en', docAnswers: { sender_label: 'Payee' } })
    const cause = textsOf(built(m, 'notice_ni_138', ['p1', 'r1']), (s) => s.part === 'cause_title').join('\n')
    expect(cause).toContain('Payee')
    expect(cause).toContain('Addressee')
    expect(cause).not.toMatch(/Petitioner|Respondent/)
  })
  it('keeps a typed notice sender label out of a Hindi cause title, which prints the role Hindi words', () => {
    const m = matter({ draftLanguage: 'hi', docAnswers: { sender_label: 'Payee' } })
    const cause = textsOf(built(m, 'notice_ni_138', ['p1', 'r1']), (s) => s.part === 'cause_title').join('\n')
    expect(cause).toContain('…याचिकाकर्ता(गण)')
    expect(cause).toContain('…प्रतिवादी(गण)')
    expect(cause).not.toMatch(/Payee|Sender|Addressee/)
  })
  it('names each side in the appoint sentence with the cause title’s word, in English and in Hindi', () => {
    const DRAFT_ENGLISH_LABELS = new Set(['injunction_application', 'replication', 'evidence_affidavit'])
    for (const definition of OWN) {
      for (const lang of ['en', 'hi'] as const) {
        const m = matter({ draftLanguage: lang })
        for (const [role, clients] of [['petitioner', ['p1']], ['petitioner', ['p1', 'p2']],
          ['respondent', ['r1']], ['respondent', ['r1', 'r2']]] as const) {
          const label = definition.parties.find((side) => side.role === role)?.label ?? ''
          const usual = role === 'petitioner' ? 'Petitioner' : 'Respondent'
          const hasOwnEnglish = definition.family === 'appeal' || definition.family === 'notice'
            || definition.id === 'criminal_application' || definition.causeTitleQuestions !== undefined
            || GENERAL_APPLICATIONS.includes(definition.id)
          const named = hasOwnEnglish && !sameEnglishLabel(label, usual) ? label : undefined
          const count = clients.length
          const sentence = paper(m, definition.id, [...clients])
          const notice = definition.family === 'notice'
          const inCase = notice ? 'in the above notice' : 'in the above case'
          const inCaseHi = notice ? 'उपर्युक्त नोटिस में' : 'उपर्युक्त मामले में'
          const hi = hindiSideFor(definition, role)
          // decision (point 7): the Hindi paper prints the draft's own cause-title label, Plaintiff or Defendant.
          const draftWord = DRAFT_ENGLISH_LABELS.has(definition.id)
            ? draftCauseWords(m, definition.id).find((word) => sameEnglishLabel(word, label)) ?? label : label
          const allowed = lang === 'en'
            ? `the ${named === undefined ? `${role}${count === 1 ? '' : 's'}` : englishWord(named, count)} ${inCase}`
            : DRAFT_ENGLISH_LABELS.has(definition.id)
              ? `${inCaseHi} ${count === 1 ? draftWord : englishWord(draftWord, count)}`
              : `${inCaseHi} ${count === 1 ? hi : `${hi}गण`}`
          const where = `${definition.id} ${lang} ${role} ${count}`
          expect(sentence, where).toContain(allowed)
          const lower = sentence.toLowerCase()
          const allowedLower = allowed.toLowerCase()
          const wrong = SIDE_WORDS.filter((word) => lower.includes(word.toLowerCase()) && !allowedLower.includes(word.toLowerCase()))
          expect(wrong, where).toEqual([])
        }
      }
    }
  })
  it('builds a Hindi vakalatnama of every type with one and two clients, each side word fitting its role', () => {
    const TEMPLATE_WORDS = ['VERSUS']
    // decision (point 7): the draft's own cause title prints Plaintiff and Defendant in these three papers.
    const DRAFT_ENGLISH_LABELS = new Set(['injunction_application', 'replication', 'evidence_affidavit'])
    const nameWords = [P1, P2, R1, R2].flatMap((p) => p.name.split(/\s+/))
    const hiMatter = matter({ draftLanguage: 'hi' })
    for (const definition of ALL_DEFINITIONS) {
      const draftWords = DRAFT_ENGLISH_LABELS.has(definition.id)
        ? textsOf(ownDocument(hiMatter, definition.id), (s) => s.part === 'cause_title' || s.sectionId === 'cause_title')
          .join('\n').match(/[A-Za-z]+/g) ?? [] : []
      const englishWords = [...new Set(draftWords.flatMap((word) => [word, word.toLowerCase(),
        englishWord(word, 2), englishWord(word, 1)]))]
      for (const clients of [['p1'], ['p1', 'p2'], ['r1'], ['r1', 'r2']]) {
        const doc = built(matter({ draftLanguage: 'hi' }), definition.id, clients)
        const all = [...textsOf(doc, () => true)].join('\n')
        const words = all.match(/[A-Za-z]+/g) ?? []
        const latin = [...new Set(words)].filter((w) => !nameWords.includes(w) && !TEMPLATE_WORDS.includes(w)
          && !englishWords.includes(w))
        expect(latin, `${definition.id} hi ${clients.join(',')}`).toEqual([])
        const body = paper(matter({ draftLanguage: 'hi' }), definition.id, clients)
        const role = clients[0]?.startsWith('r') ? 'respondent' : 'petitioner'
        const label = definition.parties.find((side) => side.role === role)?.label ?? ''
        const expected = hindiSideFor(definition, role)
        const want = DRAFT_ENGLISH_LABELS.has(definition.id)
          ? (clients.length === 1 ? label : englishWord(label, clients.length))
          : clients.length === 1 ? expected : `${expected}गण`
        const notice = definition.family === 'notice'
        const inCase = notice ? 'उपर्युक्त नोटिस में' : 'उपर्युक्त मामले में'
        const inThis = notice ? 'इस नोटिस में' : 'इस मामले में'
        const joining = clients.length === 1 ? ', द्वारा ' : ', '
        expect(body, `${definition.id} hi ${clients.join(',')}`).toContain(`${inCase} ${want}${joining}${inThis}`)
        const other = hindiSideFor(definition, role === 'respondent' ? 'petitioner' : 'respondent')
        expect(body, `${definition.id} hi ${clients.join(',')}`).not.toContain(`${inCase} ${other}`)
      }
    }
  })
})

describe('the Hindi side words of an application follow its own cause title', () => {
  it('prints आवेदक and प्रत्यर्थी in the five general applications and their sentences', () => {
    for (const id of GENERAL_APPLICATIONS) {
      const m = matter({ docTypeId: id, draftLanguage: 'hi' })
      const cause = textsOf(built(m, id, ['p1']), (s) => s.part === 'cause_title').join('\n')
      expect(cause, id).toContain('…आवेदक(गण)')
      expect(cause, id).toContain('…प्रत्यर्थी(गण)')
      expect(cause, id).not.toMatch(/याचिकाकर्ता|प्रतिवादी/)
      expect(paper(m, id, ['p1']), id).toContain('उपर्युक्त मामले में आवेदक')
      expect(paper(m, id, ['p1']), id).not.toContain('याचिकाकर्ता')
      expect(paper(m, id, ['r1']), id).toContain('उपर्युक्त मामले में प्रत्यर्थी')
    }
  })
  it('keeps याचिकाकर्ता and प्रतिवादी for the interim relief application', () => {
    const m = matter({ docTypeId: 'interim_relief_application', draftLanguage: 'hi' })
    const cause = textsOf(built(m, 'interim_relief_application', ['p1']), (s) => s.part === 'cause_title').join('\n')
    expect(cause).toContain('…याचिकाकर्ता(गण)')
    expect(cause).toContain('…प्रतिवादी(गण)')
    expect(paper(m, 'interim_relief_application', ['p1'])).toContain('उपर्युक्त मामले में याचिकाकर्ता')
    expect(paper(m, 'interim_relief_application', ['r1'])).toContain('उपर्युक्त मामले में प्रतिवादी')
  })
  it('keeps आवेदक and प्रत्यर्थी for the bail application', () => {
    const m = matter({ docTypeId: 'criminal_application', draftLanguage: 'hi' })
    const cause = textsOf(built(m, 'criminal_application', ['p1']), (s) => s.part === 'cause_title').join('\n')
    expect(cause).toContain('…आवेदक(गण)')
    // decision (point 7): the draft's own Hindi bail cause title prints …प्रत्यर्थी without a plural bracket.
    expect(cause).toContain('…प्रत्यर्थी')
    expect(paper(m, 'criminal_application', ['p1'])).toContain('उपर्युक्त मामले में आवेदक')
    expect(paper(m, 'criminal_application', ['r1'])).toContain('उपर्युक्त मामले में प्रत्यर्थी')
  })
  it('keeps only the side words with no catalogue key in the Hindi side table', () => {
    expect(Object.keys(VAKALATNAMA_HINDI_SIDES).sort()).toEqual(['Addressee', 'Defendant', 'Plaintiff', 'Sender'])
  })
})
