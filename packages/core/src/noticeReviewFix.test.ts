// Review repairs: the one date line falls back to the signature date, a body with its own opening gets no
// app opening and its date clash warns, the saved advocate capacity prints as saved, and a sign-only subject
// keeps its visible placeholder while the section counts incomplete. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { exportGate } from './exportGate'
import { printedTexts } from './printedTexts'
import { notesBeforeDownload } from './notesBeforeDownload'
import { emptyMatter } from './matterOps'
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
const make = (id: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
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
    notice_body: sec('notice_body', ['The cheque was issued for an invented debt.', 'Pay within fifteen days.']),
  } as MatterBodyV1['sections'], ...over,
})
const build = (m: MatterBodyV1, document = 'notice_ni_138'): CaseDocument => {
  let n = 0
  return buildCaseDocument({
    matter: m, document, template: tpl(), usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented',
    labels: new Map(), values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
}
const textOf = (b: DocBlock): string => b.kind === 'heading' || b.kind === 'paragraph' ? b.runs.map((r) => r.text).join('') : ''
const lines = (doc: CaseDocument): string[] => doc.sections.flatMap((s) => s.blocks).map(textOf).filter((x) => x !== '')
const gateOf = (m: MatterBodyV1, document = 'notice_ni_138') =>
  exportGate({ matter: m, documentId: document, template: tpl(), unconfirmed: [],
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, annexures: { items: [], complete: true },
    importPending: false, defects: [] } as never)
const item = (gate: ReturnType<typeof exportGate>, id: string) => gate.items.find((one) => one.id === id)

describe('review fixes: one date line of a new draft', () => {
  it('takes the notice date field only, else the blank; the signature date is not read', () => {
    const en = make('notice_ni_138', { dateValues: {}, caseDetails: { advocateName: 'A. Counsel', date: '2030-05-02' } })
    expect(lines(build(en)).join('\n')).toContain('Dated: ________')
    expect(lines(build(en)).join('\n')).not.toContain('2 May 2030')
    const withDate = make('notice_ni_138', { caseDetails: { advocateName: 'A. Counsel' } })
    expect(lines(build(withDate)).join('\n')).toContain('Dated: 10 November 2026')
    const hi = make('notice_ni_138', { draftLanguage: 'hi', dateValues: {}, caseDetails: { advocateName: 'A. Counsel', date: '2030-05-02' } })
    expect(lines(build(hi)).join('\n')).toContain('दिनांक: ________')
  })
})

describe('review fixes: a body with its own date line or salutation', () => {
  const bodyLine = (lang: 'en' | 'hi', kind: 'date' | 'salutation'): string =>
    kind === 'date'
      ? (lang === 'hi' ? 'दिनांकः १ मई २०३०' : 'Dated: 1 May 2030')
      : (lang === 'hi' ? 'महोदय/महोदया,' : 'Sir/Madam,')
  const noticeOf = (document: string, lang: 'en' | 'hi', body: string[], over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
    make(document, {
      draftLanguage: lang,
      dateValues: { notice_date: '2030-05-02' },
      sections: {
        notice_subject: sec('notice_subject', ['You are asked to vacate the shop.']),
        notice_body: sec('notice_body', body),
      } as MatterBodyV1['sections'], ...over,
    })
  const types = ['notice_tpa_106', 'notice_ni_138'] as const

  it.each(types.flatMap((document) => (['en', 'hi'] as const).flatMap((lang) => (['date', 'salutation'] as const)
    .map((kind) => [document, lang, kind] as const))))(
    'leaves out the app %4$s line when the body has one, keeps the body and addressee (%1$s %2$s)', (document, lang, kind) => {
      const typed = bodyLine(lang, kind)
      const body = kind === 'date'
        ? [lang === 'hi' ? `पंजीकृत डाक से\u2028${typed}` : `By hand\u2028${typed}`, 'The shop was taken on rent.']
        : [typed, 'The shop was taken on rent.']
      const joined = lines(build(noticeOf(document, lang, body), document)).join('\n')
      const appDate = lang === 'hi' ? 'दिनांक: 2 मई 2030' : 'Dated: 2 May 2030'
      const appSalutation = lang === 'hi' ? 'महोदय/महोदया,' : 'Sir/Madam,'
      // The typed line appears once, from the body; the app prints neither a dated line nor a blank of its own.
      expect(joined.split(typed)).toHaveLength(2)
      if (kind === 'date') {
        expect(joined).not.toContain(appDate)
        expect(joined).toContain(appSalutation)
      } else {
        expect(joined).toContain(appDate)
      }
      expect(joined).not.toContain('________')
      expect(joined).toContain('Mirel Tandakar')
      expect(joined).toContain('The shop was taken on rent.')
      expect(joined).toContain(lang === 'hi' ? 'आपको निम्नलिखित नोटिस दिया जाता है:' : 'hereby serve upon you')
    })

  it('rs135: a body with both a date line and a salutation prints each once and allows the download', () => {
    const m = noticeOf('notice_tpa_106', 'en', ['Dated: 1 May 2030', 'Sir/Madam,', 'The shop was taken on rent.'],
      { dateValues: { notice_date: '2030-05-01' } })
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined.split('Dated: 1 May 2030')).toHaveLength(2)
    expect(joined.split('Sir/Madam,')).toHaveLength(2)
    expect(joined).not.toContain('Dated: 1 May 2030\nDated:')
    expect(joined).toContain('hereby serve upon you')
    expect(gateOf(m, 'notice_tpa_106').canExport).toBe(true)
  })

  it('prints neither date nor blank and drops the missing-date warning when the body has the date', () => {
    for (const lang of ['en', 'hi'] as const) {
      const m = noticeOf('notice_tpa_106', lang, [bodyLine(lang, 'date'), 'The shop was taken on rent.'], { dateValues: {} })
      const joined = lines(build(m, 'notice_tpa_106')).join('\n')
      expect(joined).not.toContain(lang === 'hi' ? 'दिनांक: ________' : 'Dated: ________')
      expect(joined).toContain(bodyLine(lang, 'date'))
      const missing = item(gateOf(m, 'notice_tpa_106'), 'required_date_missing')
      expect(missing?.detail).not.toContain('Date of the notice')
      expect(missing?.status).not.toBe('warn')
    }
  })

  it('ignores a date inside a sentence and a line far down the body; the note names the line used', () => {
    const sentence = noticeOf('notice_tpa_106', 'en', ['The shop was taken on rent on 1 May 2030.', 'Pay within fifteen days.'])
    expect(lines(build(sentence, 'notice_tpa_106')).join('\n')).toContain('Dated: 2 May 2030')
    const far = noticeOf('notice_tpa_106', 'en', ['One line.', 'Two line.', 'Three line.', 'Four line.', 'Five line.', 'Dated: 1 May 2030'])
    expect(lines(build(far, 'notice_tpa_106')).join('\n')).toContain('Dated: 2 May 2030')
    const used = noticeOf('notice_tpa_106', 'en', ['By hand\u2028Dated: 1 May 2030', 'The shop was taken on rent.'])
    const notes = notesBeforeDownload({ matter: used, document: 'notice_tpa_106', template: tpl(), left: [] })
      .filter((n) => n.kind === 'notice_opening_printed')
    expect(notes).toHaveLength(1)
    expect(notes[0]?.detail).toBe('date')
    const both = noticeOf('notice_tpa_106', 'en', ['Dated: 1 May 2030', 'Sir/Madam,', 'The shop was taken on rent.'])
    const bothNotes = notesBeforeDownload({ matter: both, document: 'notice_tpa_106', template: tpl(), left: [] })
      .filter((n) => n.kind === 'notice_opening_printed')
    expect(bothNotes[0]?.detail).toBe('date_salutation')
  })
})

describe('rx136: only the notice own date counts as its date line', () => {
  const noticeOf = (document: string, lang: 'en' | 'hi', body: string[], over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
    make(document, {
      draftLanguage: lang,
      sections: {
        notice_subject: sec('notice_subject', ['You are asked to vacate the shop.']),
        notice_body: sec('notice_body', body),
      } as MatterBodyV1['sections'], ...over,
    })
  const types = ['notice_tpa_106', 'notice_ni_138'] as const
  const otherDates = (lang: 'en' | 'hi'): string[] => lang === 'en'
    ? ['Date of the tenancy agreement: 1 May 2030.', 'Date of birth of the tenant: 1 May 2030.',
      'Date on the cheque: 1 May 2030.']
    : ['करार की तिथि: 1 मई 2030', 'किरायेदार की जन्म तिथि: 1 मई 2030', 'चेक पर दिनांक: 1 मई 2030']
  const noteOf = (m: MatterBodyV1, document: string) =>
    notesBeforeDownload({ matter: m, document, template: tpl(), left: [] })
      .filter((n) => n.kind === 'notice_opening_printed')

  it('never takes a fact dated labelled Date of / Date on as the notice date line', () => {
    for (const document of types) {
      for (const lang of ['en', 'hi'] as const) {
        for (const line of otherDates(lang)) {
          const m = noticeOf(document, lang, [line, lang === 'en' ? 'The shop was taken on rent.' : 'दुकान किराए पर ली गई थी।'],
            { dateValues: document === 'notice_ni_138'
              ? { cheque_date: '2030-04-01', return_memo_date: '2030-04-10' } : {} })
          const joined = lines(build(m, document)).join('\n')
          const blank = lang === 'hi' ? 'दिनांक: ________' : 'Dated: ________'
          expect(joined).toContain(blank)
          const missing = item(gateOf(m, document), 'required_date_missing')
          expect(missing?.status).toBe('block')
          expect(missing?.detail).toContain('Date of the notice')
          expect(noteOf(m, document)[0]?.detail).not.toBe('date')
        }
      }
    }
  })

  it.each([
    'Dated: 2030-05-01',
    'Dated: May 1, 2030',
    'Dated this 1st day of May 2030',
    'दिनांक: 2030-05-01',
    'दिनांक: 1 मई 2030',
    '1 May 2030',
  ])('counts a typed full date line as the notice date line: %s', (typed) => {
    const m = noticeOf('notice_tpa_106', 'en', [typed, 'The shop was taken on rent.'],
      { dateValues: { notice_date: '2030-05-02' } })
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined.split(typed)).toHaveLength(2)
    expect(joined).not.toContain('Dated: 2 May 2030')
    expect(noteOf(m, 'notice_tpa_106')[0]?.detail).toBe('date')
  })

  it('counts a bare date as the notice date line and drops the blank and warning', () => {
    const m = noticeOf('notice_tpa_106', 'en', ['1 May 2030', 'The shop was taken on rent.'], { dateValues: {} })
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined).toContain('1 May 2030')
    expect(joined).not.toContain('Dated: ________')
    const missing = item(gateOf(m, 'notice_tpa_106'), 'required_date_missing')
    expect(missing?.status).not.toBe('warn')
  })
})

describe('rx136: a salutation line is nothing but a salutation', () => {
  const noticeOf = (lang: 'en' | 'hi', body: string[]): MatterBodyV1 =>
    make('notice_tpa_106', {
      draftLanguage: lang,
      dateValues: { notice_date: '2030-05-02' },
      sections: {
        notice_subject: sec('notice_subject', ['You are asked to vacate the shop.']),
        notice_body: sec('notice_body', body),
      } as MatterBodyV1['sections'],
    })
  const noteDetail = (m: MatterBodyV1): string | undefined =>
    notesBeforeDownload({ matter: m, document: 'notice_tpa_106', template: tpl(), left: [] })
      .filter((n) => n.kind === 'notice_opening_printed')[0]?.detail

  it.each([
    'Sir you are requested to pay.',
    'Dear Sir please pay',
    'Sir I request you to pay',
  ])('does not take a sentence starting with Sir as a salutation line: %s', (line) => {
    const m = noticeOf('en', [line, 'The shop was taken on rent.'])
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined).toContain('Sir/Madam,')
    expect(joined).toContain(line)
    expect(noteDetail(m)).not.toBe('salutation')
  })

  it('does not take a Hindi sentence starting with Mahoday as a salutation line', () => {
    const line = 'महोदय आपको भुगतान करना है'
    const m = noticeOf('hi', [line, 'दुकान किराए पर ली गई थी।'])
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined).toContain('महोदय/महोदया,')
    expect(joined).toContain(line)
    expect(noteDetail(m)).not.toBe('salutation')
  })

  it.each(['Sir,', 'Sir/Madam,', 'Dear Sir,', 'महोदय,'])('still takes a whole salutation line: %s', (line) => {
    const m = noticeOf('en', [line, 'The shop was taken on rent.'])
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined.split(line)).toHaveLength(2)
  })
})

describe('rx136: the app opening sentence follows the body opening lines', () => {
  it.each([
    ['en', 'Dated: 1 May 2030', 'Sir/Madam,', 'The shop was taken on rent.', 'hereby serve upon you'],
    ['hi', 'दिनांकः १ मई २०३०', 'महोदय/महोदया,', 'दुकान किराए पर ली गई थी।', 'आपको निम्नलिखित नोटिस दिया जाता है:'],
  ] as const)('prints the opening sentence after the body date and salutation lines (%s)', (lang, dateLine, salutation, bodyLine, openingWords) => {
    const m = make('notice_tpa_106', {
      draftLanguage: lang,
      dateValues: { notice_date: '2030-05-01' },
      sections: {
        notice_subject: sec('notice_subject', ['You are asked to vacate the shop.']),
        notice_body: sec('notice_body', [dateLine, salutation, bodyLine]),
      } as MatterBodyV1['sections'],
    })
    const out = lines(build(m, 'notice_tpa_106'))
    const dateAt = out.indexOf(dateLine)
    const salutationAt = out.indexOf(salutation)
    const openingAt = out.findIndex((line) => line.includes(openingWords))
    const bodyAt = out.indexOf(bodyLine)
    expect(dateAt).toBeGreaterThan(-1)
    expect(salutationAt).toBeGreaterThan(dateAt)
    expect(openingAt).toBeGreaterThan(salutationAt)
    expect(bodyAt).toBeGreaterThan(openingAt)
  })
})

describe('review fixes: saved advocate capacity', () => {
  it.each([
    ['en', 'Advocate for the Landlord'],
    ['hi', 'प्रेषक के अधिवक्ता'],
  ] as const)('prints the saved counselFor line exactly as saved (%s)', (lang, capacity) => {
    const m = make('notice_ni_138', {
      draftLanguage: lang,
      caseDetails: { advocateName: 'Nivan Vale', advocateEnrolment: 'ENR-1', counselFor: capacity, place: 'Lucknow' },
      docAnswers: { filed_under: 'Section 138 of the Negotiable Instruments Act' },
    })
    expect(lines(build(m)).join('\n')).toContain(capacity)
    expect(printedTexts(m, 'notice_ni_138', tpl()).map((one) => one.text)).toContain(capacity)
  })

  it('falls back to the app wording only when nothing is saved', () => {
    const m = make('notice_ni_138', { caseDetails: { advocateName: 'Nivan Vale', advocateEnrolment: 'ENR-1', place: 'Lucknow' } })
    expect(lines(build(m)).join('\n')).toContain('Advocate for the Sender')
  })
})

describe('review fixes: sign-only notice subject', () => {
  it('prints the visible placeholder and counts the section incomplete', () => {
    const m = make('notice_tpa_106', {
      sections: {
        notice_subject: sec('notice_subject', ['Subject: —']),
        notice_body: sec('notice_body', ['The shop was taken on rent.']),
      } as MatterBodyV1['sections'],
    })
    const joined = lines(build(m, 'notice_tpa_106')).join('\n')
    expect(joined).toContain('Subject: —')
    const gate = gateOf(m, 'notice_tpa_106')
    expect(item(gate, 'sections_missing')?.status).toBe('warn')
    expect(item(gate, 'sections_missing')?.detail).toContain('Subject of the notice')
    expect(item(gate, 'sections_missing')?.detail).not.toContain('notice_subject')
  })
})