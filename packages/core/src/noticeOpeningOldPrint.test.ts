// Without a stored choice the whole printed notice is byte for byte as at commit 0c5178e12. With every found part
// set to print, every line of Arzi and every typed line stands exactly once in one fixed order. A choice never
// reaches the drafting request. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { ALL_DEFINITIONS } from './doctypes'
import { toPromptMatter } from './sections'
import { docAnswerLines } from './docAnswers'
import {
  NOTICE_OPENING_PARTS, noticeOpeningFound, withNoticeOpeningChoice,
} from './noticeParties'
import { emptyMatter } from './matterOps'
import { OLD_PRINT } from './fixtures/noticeOpeningOldPrint'
import type { CourtTemplateV1 } from './courtFormat'
import type { CaseDocument, DocBlock } from './document'
import type { MatterBodyV1, Party, Paragraph, SectionDraft } from './matter'

const AT = '2030-01-10T10:00:00.000Z'
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: null })
const sec = (sectionId: string, texts: string[]): SectionDraft => ({
  sectionId: sectionId as SectionDraft['sectionId'], status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: texts.map((text, at) => para(`${sectionId}-${String(at + 1)}`, text)),
    instruction: null, model: null, promptVersion: null }],
})
const party = (id: string, role: Party['role'], order: number, name: string, extra: Partial<Party> = {}): Party =>
  ({ id, role, order, name, aliases: [], description: '', ...extra })
const make = (id: string, body: string[], over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: id, paperLayout: 2,
  parties: [
    party('s1', 'petitioner', 1, 'Zorvan Quillfeather', { parentage: 'son of Shri Arvind Quillfeather', address: '14 Mall Road, Invented Town' }),
    party('a1', 'respondent', 2, 'Mirel Tandakar', { parentage: 'wife of Shri Dev Tandakar', address: '22 Station Road, Invented Town' }),
  ],
  dateValues: { notice_date: '2026-11-10' },
  docAnswers: { filed_under: 'Section 138 of the Negotiable Instruments Act' },
  caseDetails: { advocateName: 'A. Counsel', advocateEnrolment: 'UP/12345/2020', place: 'Lucknow', date: '2026-12-23' },
  sections: {
    notice_subject: sec('notice_subject', ['Payment of the cheque amount.']),
    notice_body: sec('notice_body', body),
  } as MatterBodyV1['sections'], ...over,
})
const build = (m: MatterBodyV1, document: string): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: new Map(), values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks).map(textOf).filter((x) => x !== '')
const BODY = ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']
const HINDI_BODY = ['धनादेश एक काल्पनिक ऋण के लिए जारी किया गया था।', 'पंद्रह दिनों में भुगतान करें।']
const TYPED_EN: Record<string, string[]> = {
  date: ['4 May 2030'], greeting: ['Dear Sir,'], to: ['To,'], opening: ['I hereby serve upon you the following notice.'],
}
const TYPED_HI: Record<string, string[]> = {
  date: ['दिनांक: 4 मई 2030'], greeting: ['महोदय,'], to: ['प्रति,'], opening: ['मैं आपको निम्नलिखित नोटिस देता हूँ।'],
}
const KEYS = ['date', 'greeting', 'to', 'opening'] as const
const tableOf = (lang: 'en' | 'hi'): Array<[string, string[]]> => {
  const body = lang === 'hi' ? HINDI_BODY : BODY
  const typed = lang === 'hi' ? TYPED_HI : TYPED_EN
  const cases: Array<[string, string[]]> = [['none', body]]
  for (const k of KEYS) cases.push([k, [...typed[k]!, ...body]])
  for (let a = 0; a < KEYS.length; a++) for (let b = a + 1; b < KEYS.length; b++) {
    cases.push([`${KEYS[a]}+${KEYS[b]}`, [...typed[KEYS[a]!]!, ...typed[KEYS[b]!]!, ...body]])
  }
  cases.push(['all', [...typed.date!, ...typed.greeting!, ...typed.to!, ...typed.opening!, ...body]])
  cases.push(['dateInParagraph', [`4 May 2030 ${body[0]!}`, ...body.slice(1)]])
  return cases
}

describe('a notice opening typed in the body without a stored choice prints as at 0c5178e12', () => {
  it('every body of the table, 138 and 106, English and Hindi', () => {
    for (const doc of ['notice_ni_138', 'notice_tpa_106']) {
      for (const lang of ['en', 'hi'] as const) {
        for (const [name, body] of tableOf(lang)) {
          const m = make(doc, body, lang === 'hi' ? { draftLanguage: 'hi' } : {})
          expect(lines(build(m, doc)), `${doc}|${lang}|${name}`).toEqual(OLD_PRINT[`${doc}|${lang}|${name}`])
        }
      }
    }
  })

  it('typed date and no typed greeting: the opening sentence stands after the typed date line', () => {
    const m = make('notice_ni_138', ['4 May 2030', ...BODY])
    const out = lines(build(m, 'notice_ni_138'))
    const at = (needle: string): number => out.findIndex((line) => line === needle)
    expect(at('4 May 2030')).toBeGreaterThanOrEqual(0)
    expect(at('Under instructions from and on behalf of my client, Zorvan Quillfeather, son of Shri Arvind Quillfeather, 14 Mall Road, Invented Town, I hereby serve upon you the following notice:'))
      .toBeGreaterThan(at('4 May 2030'))
    expect(at('The cheque was issued for an invented debt.')).toBeGreaterThan(at('4 May 2030'))
  })
})

describe('a typed date line with the date line of the app added', () => {
  it('keeps the serving sentence after the typed date line', () => {
    const m = withNoticeOpeningChoice(make('notice_ni_138', ['4 May 2030', ...BODY]), 'date', 'print')
    const out = lines(build(m, 'notice_ni_138'))
    const typed = out.indexOf('4 May 2030')
    const serving = out.findIndex((line) => line.startsWith('Under instructions from'))
    expect(typed).toBeGreaterThan(out.findIndex((line) => line.startsWith('Dated: ')))
    expect(serving).toBeGreaterThan(typed)
    expect(out.indexOf('The cheque was issued for an invented debt.')).toBeGreaterThan(serving)
  })
})

describe('a notice opening with every found part set to print', () => {
  it('each line of Arzi and each typed line stands once, in the order date, To, greeting, sentence, typed text', () => {
    for (const doc of ['notice_ni_138', 'notice_tpa_106']) {
      for (const lang of ['en', 'hi'] as const) {
        const typed = lang === 'hi' ? TYPED_HI : TYPED_EN
        const body = lang === 'hi' ? HINDI_BODY : BODY
        const label = (text: string): string => lang === 'hi' ? text : text
        const arziDate = lang === 'hi' ? 'दिनांक: 10 नवंबर 2026' : 'Dated: 10 November 2026'
        const arziTo = lang === 'hi' ? 'प्रति,' : 'To,'
        const arziGreeting = lang === 'hi' ? 'महोदय/महोदया,' : 'Sir/Madam,'
        const arziOpening = lang === 'hi' ? 'के निर्देशानुसार' : 'Under instructions from'
        for (const [name, base] of tableOf(lang)) {
          let m = make(doc, [...base], lang === 'hi' ? { draftLanguage: 'hi' } : {})
          const found = noticeOpeningFound(m)
          for (const part of NOTICE_OPENING_PARTS) if (found[part]) m = withNoticeOpeningChoice(m, part, 'print')
          const out = lines(build(m, doc))
          const where = `${doc}|${lang}|${name}`
          expect(out.includes(arziDate), `${where} Arzi date`).toBe(true)
          const atDate = out.indexOf(arziDate)
          const atTo = out.indexOf(arziTo)
          const atGreeting = out.indexOf(arziGreeting)
          const atOpening = out.findIndex((line) => line.includes(arziOpening))
          const atTyped = out.findIndex((line) => line.includes(label(body[0]!)))
          expect(atTo, `${where} To`).toBeGreaterThan(atDate)
          expect(atGreeting, `${where} greeting`).toBeGreaterThan(atTo)
          expect(atOpening, `${where} opening`).toBeGreaterThan(atGreeting)
          expect(atTyped, `${where} typed text`).toBeGreaterThan(atOpening)
          if (name === 'dateInParagraph') {
            expect(out.filter((one) => one === `4 May 2030 ${body[0]!}`).length, `${where} paragraph`).toBe(1)
            continue
          }
          for (const part of NOTICE_OPENING_PARTS) {
            for (const line of typed[part]!) {
              const typedHere = base.includes(line) ? 1 : 0
              const expected = (part === 'to' ? 1 : 0) + typedHere
              expect(out.filter((one) => one === line).length, `${where} typed ${part} ${line}`).toBe(expected)
            }
          }
          for (const line of body) {
            expect(out.filter((one) => one === line).length, `${where} body ${line}`).toBe(1)
          }
        }
      }
    }
  })
})

describe('the drafting request never carries the notice opening choice', () => {
  it('the request for the notice body is byte for byte the same before and after a choice', () => {
    const def = ALL_DEFINITIONS.find((one) => one.id === 'notice_ni_138')!
    expect(def.family).toBe('notice')
    const before = make('notice_ni_138', ['4 May 2030', 'Dear Sir,', ...BODY])
    const after = withNoticeOpeningChoice(withNoticeOpeningChoice(before, 'date', 'print'), 'greeting', 'print')
    const ask = (m: MatterBodyV1): string => JSON.stringify({
      view: toPromptMatter(m), answers: docAnswerLines(def, m.docAnswers, true),
    })
    const first = ask(before)
    expect(JSON.stringify(after.docAnswers)).toContain('notice_opening_print')
    expect(first).not.toContain('notice_opening_print')
    expect(toPromptMatter(before)).toEqual(toPromptMatter(after))
    expect(ask(after)).toBe(first)
    expect(ALL_DEFINITIONS.every((one) => (one.questions ?? []).every((q) => q.key !== 'notice_opening_print'))).toBe(true)
  })
})
