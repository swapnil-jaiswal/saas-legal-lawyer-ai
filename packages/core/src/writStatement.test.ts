// Rule 1.60.0 (writ-statement): a new writ petition (paperLayout: 2) stops the download when 'none filed' is
// chosen beside a recorded earlier case or a typed answer, except the exact short no list; it also stops when the
// built document holds no statement about earlier petitions at all. Old drafts only keep a note and their text.
// Input table for every row: the input, the wanted gate status, the named places (Fix targets), and the statement.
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



// The Fix targets of the named places: Case details (Entry, case fold) and Earlier proceedings (Entry, questions).
type Fix = { target: string; fold?: string }
const FIX_CASE: Fix = { target: 'entry', fold: 'case' }
const FIX_QUESTIONS: Fix = { target: 'entry', fold: 'questions' }

const STOP_MESSAGE_EN = "Case details says 'none filed' and Earlier proceedings has an earlier case or answer. Undo 'none filed' or empty the other."
const STOP_MESSAGE_HI = "मुकदमे की जानकारी में 'पहले कोई याचिका दाख़िल नहीं हुई' चुना है और पूर्व कार्यवाही में पूर्व याचिका या उत्तर दर्ज है। इसे हटाएँ या दूसरे को खाली करें।"
const STOP_MESSAGE_NO_STATEMENT_EN = "Earlier petition: Case details, earlier petition and Earlier proceedings, written answer must agree. Change the choice, answer or recorded case."
const STOP_MESSAGE_NO_STATEMENT_HI = "पूर्व याचिका: मुकदमे की जानकारी, पूर्व याचिका और पूर्व कार्यवाही, लिखित उत्तर आपस में मेल खाने चाहिए। चुनाव, लिखित उत्तर या दर्ज पुराना मामला बदलें।"
const WARN_MESSAGE_EN = "Choose whether an earlier petition on this cause was filed, and match it to the earlier cases recorded."
const WARN_MESSAGE_HI = "चुनें कि इस वाद-कारण पर पहले कोई याचिका दाख़िल हुई थी या नहीं, और इसे दर्ज पुराने मामलों से मिलाएँ।"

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

type Row = {
  name: string
  make: () => MatterBodyV1[]
  templates?: (all: CourtTemplateV1[]) => CourtTemplateV1[]
  want: 'pass' | 'warn' | 'block'
  detail: readonly string[]
  places: readonly string[]
  fixes: readonly Fix[]
  lines: (m: MatterBodyV1) => string[]
  message?: 'none_filed' | 'no_statement'
  warnings?: readonly string[]
}

type OldRow = {
  name: string
  make: () => MatterBodyV1[]
  lines: (m: MatterBodyV1) => string[]
  warnings: readonly string[]
}

const earlierWarnings = (codes: readonly string[]): string[] =>
  codes.filter((code) => code.startsWith('earlier_petition'))

function checkRow(row: Row): void {
  if (row.want === 'block') {
    expect(row.fixes).toEqual([FIX_CASE, FIX_QUESTIONS])
    expect(row.detail).toEqual([...row.places])
  } else {
    expect(row.fixes).toEqual([])
    expect(row.places).toEqual([])
  }
  const allTemplates = row.templates === undefined ? templates() : row.templates(templates())
  for (const m of row.make()) {
    for (const template of allTemplates) {
      const g = gateOf(m, template)
      const item = earlierItem(g)
      if (row.want === 'block') {
        expect(item?.status).toBe('block')
        // L1's contradictions of a stored none_filed keep L1's detail code (base 238ed8a4); the no-statement stop names
        // both places.
        const l1Code = row.message === 'no_statement' ? null
          : row.places.includes('Earlier proceedings, row 1') ? 'conflict_none_record' : 'conflict_none'
        expect(item?.detail).toEqual(l1Code === null ? [...row.places] : [l1Code])
        expect(g.canExport).toBe(false)
        expect(g.blockedBy).toEqual(['earlier_petition'])
        const out = earlierOf(m, template)
        expect(out.lines).toEqual([])
        const msgEn = row.message === 'no_statement' ? STOP_MESSAGE_NO_STATEMENT_EN : STOP_MESSAGE_EN
        const msgHi = row.message === 'no_statement' ? STOP_MESSAGE_NO_STATEMENT_HI : STOP_MESSAGE_HI
        const key = row.message === 'no_statement' ? 'earlier_petition_no_statement' : 'earlier_petition_none_filed'
        expect(messageIn('en', key)).toBe(msgEn)
        expect(messageIn('hi', key)).toBe(msgHi)
        for (const word of ['Case details', 'Earlier proceedings']) expect(msgEn).toContain(word)
        for (const word of ['मुकदमे की जानकारी', 'पूर्व कार्यवाही']) expect(msgHi).toContain(word)
      } else if (row.want === 'warn') {
        expect(item?.status).toBe('warn')
        expect(item?.detail).toEqual([...row.detail])
        expect(g.canExport).toBe(true)
        expect(g.blockedBy).not.toContain('earlier_petition')
        const out = earlierOf(m, template)
        expect(out.lines).toEqual(row.lines(m))
        expect(earlierWarnings(out.warnings)).toEqual([...(row.warnings ?? [])])
      } else {
        expect(item?.status).toBe('pass')
        expect(item?.detail).toEqual([])
        expect(g.canExport).toBe(true)
        expect(g.blockedBy).not.toContain('earlier_petition')
        const out = earlierOf(m, template)
        expect(out.lines).toEqual(row.lines(m))
        expect(earlierWarnings(out.warnings)).toEqual([...(row.warnings ?? [])])
      }
    }
  }
}

function checkOldRow(row: OldRow): void {
  for (const m of row.make()) {
    for (const template of templates()) {
      const g = gateOf(m, template)
      expect(earlierItem(g)).toBeUndefined()
      expect(g.canExport).toBe(true)
      expect(g.blockedBy).not.toContain('earlier_petition')
      const out = earlierOf(m, template)
      expect(out.lines).toEqual(row.lines(m))
      expect(earlierWarnings(out.warnings)).toEqual([...row.warnings])
    }
  }
}

const ROWS: readonly Row[] = [
    {
      name: 'none filed alone prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' } }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with a blank answer \'   \' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('   ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with a not-applicable answer prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Invented answer', true)] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'No\' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('No')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'No\' (spaces only: \'  No  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  No  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'No\' (capitals only: \'NO\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('NO')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'No\' (a full stop: \'No.\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('No.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'No\' (capitals, spaces and a full stop: \'  NO.  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  NO.  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'None\' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('None')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'None\' (spaces only: \'  None  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  None  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'None\' (capitals only: \'NONE\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('NONE')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'None\' (a full stop: \'None.\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('None.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'None\' (capitals, spaces and a full stop: \'  NONE.  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  NONE.  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Nil\' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Nil')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Nil\' (spaces only: \'  Nil  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  Nil  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Nil\' (capitals only: \'NIL\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('NIL')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Nil\' (a full stop: \'Nil.\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Nil.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Nil\' (capitals, spaces and a full stop: \'  NIL.  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  NIL.  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'N/A\' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('N/A')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'N/A\' (spaces only: \'  N/A  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  N/A  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'N/A\' (a full stop: \'N/A.\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('N/A.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'N/A\' (capitals, spaces and a full stop: \'  N/A.  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  N/A.  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Not applicable\' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Not applicable')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Not applicable\' (spaces only: \'  Not applicable  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  Not applicable  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Not applicable\' (capitals only: \'NOT APPLICABLE\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('NOT APPLICABLE')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Not applicable\' (a full stop: \'Not applicable.\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Not applicable.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'Not applicable\' (capitals, spaces and a full stop: \'  NOT APPLICABLE.  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  NOT APPLICABLE.  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'नहीं\' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('नहीं')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'नहीं\' (spaces only: \'  नहीं  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  नहीं  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'नहीं\' (a full stop: \'नहीं.\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('नहीं.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'नहीं\' (a danda: \'नहीं।\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('नहीं।')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'नहीं\' (spaces and a final full stop: \'  नहीं.  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  नहीं.  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'नहीं\' (spaces and a danda: \'  नहीं।  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  नहीं।  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'कोई नहीं\' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('कोई नहीं')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'कोई नहीं\' (spaces only: \'  कोई नहीं  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  कोई नहीं  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'कोई नहीं\' (a full stop: \'कोई नहीं.\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('कोई नहीं.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'कोई नहीं\' (a danda: \'कोई नहीं।\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('कोई नहीं।')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'कोई नहीं\' (spaces and a final full stop: \'  कोई नहीं.  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  कोई नहीं.  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'कोई नहीं\' (spaces and a danda: \'  कोई नहीं।  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  कोई नहीं।  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'शून्य\' prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('शून्य')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'शून्य\' (spaces only: \'  शून्य  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  शून्य  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'शून्य\' (a full stop: \'शून्य.\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('शून्य.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'शून्य\' (a danda: \'शून्य।\') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('शून्य।')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'शून्य\' (spaces and a final full stop: \'  शून्य.  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  शून्य.  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the list word \'शून्य\' (spaces and a danda: \'  शून्य।  \') prints the standard statement and does not stop',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  शून्य।  ')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with the answer \'None filed\' prints the standard statement and does not stop (base way)',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('None filed')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed with a recorded earlier case blocks, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Invented case one'] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, row 1'],
      places: ['Case details, earlier petition', 'Earlier proceedings, row 1'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'none filed with a recorded earlier case and the list word \'No\' still blocks, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Invented case one'], interview: [answer('No')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, row 1'],
      places: ['Case details, earlier petition', 'Earlier proceedings, row 1'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'none filed with the sentence WP 123/2020 was dismissed as withdrawn blocks, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('WP 123/2020 was dismissed as withdrawn')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'none filed with a sentence answer followed by a plain no answer blocks, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('WP 123/2020 was dismissed as withdrawn'), answer('No')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'none filed with a Hindi sentence about an earlier case blocks, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('पहले की याचिका खारिज कर दी गई थी।')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'none filed with the ordinary sentence "No earlier petition has been filed" (must STOP under this rule: not a list word) blocks, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('No earlier petition has been filed')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'none filed with the answer "The papers are with the clerk." that is not understood blocks, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('The papers are with the clerk.')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'a reopened draft with none filed and the sentence still blocks, names both places and prints no statement',
      make: () => (['en', 'hi'] as const).map((lang) => reopened({ ...matter({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('WP 123/2020 was dismissed as withdrawn')] }), draftLanguage: lang })),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'choosing none filed twice with a recorded case still blocks, names both places and prints no statement',
      make: () => (['en', 'hi'] as const).map((lang) => choose({ ...choose(matter({ paperLayout: 2, earlierProceedingRefs: ['Invented case one'] }), 'none_filed'), draftLanguage: lang }, 'none_filed')),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, row 1'],
      places: ['Case details, earlier petition', 'Earlier proceedings, row 1'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'none_filed',
    },
    {
      name: 'choosing none filed twice alone prints the standard statement and does not stop',
      make: () => (['en', 'hi'] as const).map((lang) => choose({ ...choose(matter({ paperLayout: 2 }), 'none_filed'), draftLanguage: lang }, 'none_filed')),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'no choice and empty answer blocks on the empty built text, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2 }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'no_statement',
    },
    {
      name: 'no choice with a recorded case warns unset, prints the recorded case and does not stop',
      make: () => bothLanguages({ paperLayout: 2, earlierProceedingRefs: ['Invented case one'] }),
      want: 'warn',
      detail: ['unset'],
      places: [],
      fixes: [],
      lines: () => ['Invented case one'],
      warnings: ['earlier_petition_unset'],
    },
    {
      name: 'no choice with a typed answer prints the answer and does not stop',
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('Invented written answer.')] }),
      want: 'pass',
      detail: [],
      places: [],
      fixes: [],
      lines: () => ['Invented written answer.'],
      warnings: ['earlier_petition_unset'],
    },
    {
      name: "no choice with L1's plain no 'No' prints the declaration, never the bare answer, and does not stop (base way)",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('No')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: "no choice with L1's plain no 'None' prints the declaration, never the bare answer, and does not stop (base way)",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('None')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: "no choice with L1's plain no 'None filed' prints the declaration, never the bare answer, and does not stop (base way)",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('None filed')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: "no choice with L1's plain no 'Nil' prints the declaration, never the bare answer, and does not stop (base way)",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('Nil')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: "no choice with L1's plain no 'नहीं' prints the declaration, never the bare answer, and does not stop (base way)",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('नहीं')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: "no choice with L1's plain no 'कोई नहीं' prints the declaration, never the bare answer, and does not stop (base way)",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('कोई नहीं')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: "no choice with L1's plain no '  no.  ' prints the declaration, never the bare answer, and does not stop (base way)",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('  no.  ')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: "no choice with L1's plain no 'NONE FILED' prints the declaration, never the bare answer, and does not stop (base way)",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('NONE FILED')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: "no choice with 'N/A' states nothing: nothing bare prints and the download stops",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('N/A')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'no_statement',
    },
    {
      name: "no choice with 'Not applicable' states nothing: nothing bare prints and the download stops",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('Not applicable')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'no_statement',
    },
    {
      name: "no choice with 'शून्य' (Nil) is a plain no: the declaration prints and the question stays open",
      make: () => bothLanguages({ paperLayout: 2, interview: [answer('शून्य')] }),
      want: 'warn',
      detail: ['question'],
      places: [],
      fixes: [],
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'none filed alone with a template that prints no earlier-petition statement stops on the empty built text, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'none_filed' } }),
      templates: (all) => all.map((one) => { const copy = structuredClone(one); delete (copy.parts as Record<string, unknown>).noEarlierPetition; return copy }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'no_statement',
    },
    {
      name: 'filed chosen with no recorded case and no answer blocks on the empty built text, names both places and prints no statement',
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierPetition: 'filed' } }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'no_statement',
    },
    {
      name: "no choice with plain no 'No' and the declaration turned off blocks on the empty built text, names both places and prints no statement",
      make: () => bothLanguages({ paperLayout: 2, caseDetails: { earlierQuestionDismissed: 'No' }, interview: [answer('No')] }),
      want: 'block',
      detail: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      places: ['Case details, earlier petition', 'Earlier proceedings, written answer'],
      fixes: [FIX_CASE, FIX_QUESTIONS],
      lines: () => [],
      message: 'no_statement',
    },
]

const OLD_ROWS: readonly OldRow[] = [
    {
      name: 'old draft none filed alone prints the old standard statement and the gate has no earlier petition item',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' } }),
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'old draft none filed with a recorded case prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, earlierProceedingRefs: ['Invented case one'] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with an English sentence prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('WP 123/2020 was dismissed as withdrawn')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with a Hindi sentence prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('पहले की याचिका खारिज कर दी गई थी।')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the plain list word \'No\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('No')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the plain list word \'None\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('None')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the plain list word \'Nil\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Nil')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the plain list word \'N/A\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('N/A')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the plain list word \'Not applicable\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Not applicable')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the plain list word \'नहीं\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('नहीं')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the plain list word \'कोई नहीं\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('कोई नहीं')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the plain list word \'शून्य\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('शून्य')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  NO.  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  NO.  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  None.  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  None.  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  NOT APPLICABLE.  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  NOT APPLICABLE.  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  N/A.  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  N/A.  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  Nil.  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  Nil.  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  नहीं.  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  नहीं.  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  नहीं।  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  नहीं।  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  कोई नहीं।  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  कोई नहीं।  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  शून्य.  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  शून्य.  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  NOT APPLICABLE  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  NOT APPLICABLE  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the list-word variant \'  नहीं  \' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('  नहीं  ')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with the answer \'None filed\' prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('None filed')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft none filed with a blank answer \'   \' prints the old standard statement and keeps no note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('   ')] }),
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'old draft none filed with a not-applicable answer prints the old standard statement and keeps no note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('Invented answer', true)] }),
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'old draft none filed with the ordinary sentence prints no statement and keeps the conflict note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('No earlier petition has been filed')] }),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft no choice and empty answer prints no statement and keeps the unset note',
      make: () => bothLanguages({}),
      lines: () => [],
      warnings: ['earlier_petition_unset'],
    },
    {
      name: 'old draft no choice with a recorded case prints the recorded case and keeps the unset note',
      make: () => bothLanguages({ earlierProceedingRefs: ['Invented case one'] }),
      lines: () => ['Invented case one'],
      warnings: ['earlier_petition_unset'],
    },
    {
      name: 'old draft no choice with a typed answer prints no statement and keeps the unset note',
      make: () => bothLanguages({ interview: [answer('Invented written answer.')] }),
      lines: () => [],
      warnings: ['earlier_petition_unset'],
    },
    {
      name: 'old draft reopened with none filed and a sentence keeps the conflict note and prints no statement',
      make: () => (['en', 'hi'] as const).map((lang) => reopened({ ...matter({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer('WP 123/2020 was dismissed as withdrawn')] }), draftLanguage: lang })),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft choosing none filed twice with a recorded case keeps the conflict note and prints no statement',
      make: () => (['en', 'hi'] as const).map((lang) => choose({ ...choose(matter({ earlierProceedingRefs: ['Invented case one'] }), 'none_filed'), draftLanguage: lang }, 'none_filed')),
      lines: () => [],
      warnings: ['earlier_petition_conflict'],
    },
    {
      name: 'old draft choosing none filed twice alone prints the old standard statement and keeps no note',
      make: () => (['en', 'hi'] as const).map((lang) => choose({ ...choose(matter({}), 'none_filed'), draftLanguage: lang }, 'none_filed')),
      lines: (m) => [standardLine(m)],
      warnings: [],
    },
    {
      name: 'old draft no choice with plain no and the declaration turned off keeps the unset note and prints no statement',
      make: () => bothLanguages({ caseDetails: { earlierQuestionDismissed: 'No' }, interview: [answer('No')] }),
      lines: () => [],
      warnings: ['earlier_petition_unset'],
    },
    {
      name: 'old draft filed chosen with plain no and no recorded case prints the answer as live and keeps no note',
      make: () => bothLanguages({ caseDetails: { earlierPetition: 'filed' }, interview: [answer('No')] }),
      lines: () => ['No'],
      warnings: [],
    },
]

describe('writ-statement input table: new writ petition rows', () => {
  for (const row of ROWS) it(row.name, () => { checkRow(row) })

  it('warn and question states keep the open-choice message', () => {
    expect(messageIn('en', 'earlier_petition')).toBe(WARN_MESSAGE_EN)
    expect(messageIn('hi', 'earlier_petition')).toBe(WARN_MESSAGE_HI)
  })

  it('every stop row carries both named places and both Fix targets', () => {
    for (const row of ROWS.filter((one) => one.want === 'block')) {
      expect(row.places).toHaveLength(2)
      expect(row.fixes).toEqual([FIX_CASE, FIX_QUESTIONS])
      expect(row.message === 'none_filed' || row.message === 'no_statement').toBe(true)
    }
    expect(FIX_CASE).toEqual({ target: 'entry', fold: 'case' })
    expect(FIX_QUESTIONS).toEqual({ target: 'entry', fold: 'questions' })
  })
})

describe('writ-statement input table: old draft rows', () => {
  for (const row of OLD_ROWS) it(row.name, () => { checkOldRow(row) })
})

// A short answer never prints bare as the statement on earlier petitions. A plain no (Nil, None, None filed and the
// Hindi words) is read exactly like No. An answer that states nothing (N/A, Yes, a lone sign) is no declaration:
// "not applicable" could be untrue, so the download stops until the advocate chooses or records the earlier case.
describe('short written answers on earlier petitions, new draft', () => {
  const PLAIN = ['Nil.', 'None.', 'none filed.', ' NIL ', 'No.', 'शून्य', 'शून्य।', 'कोई नहीं।', 'नहीं.', 'नहीं ।', 'कोई  नहीं ।', 'शून्य ।', 'No .', 'No ।', 'None  filed .']
  const NOTHING = ['N/A', 'n/a.', 'NA', 'N.A.', 'Not applicable', 'Not applicable.', 'Yes', 'yes.', 'हाँ', 'हां।', 'लागू नहीं', 'लागू नहीं ।', 'N/A .', '-', '.', '--', '____']
  const SENTENCE = ['No, but a representation is pending.', 'Yes, WP 123 of 2020 was dismissed.', 'Not applicable as this is the first petition.', '2020']
  const first = templates()[0] as CourtTemplateV1
  const of = (over: Partial<MatterBodyV1>) => bothLanguages({ paperLayout: 2, ...over }).map((m) => ({ m,
    item: earlierItem(gateOf(m, first)), lines: earlierOf(m, first).lines }))

  it.each(PLAIN)('no choice, %j: the declaration prints, the question stays open', (text) => {
    for (const { m, item, lines } of of({ interview: [answer(text)] })) {
      expect(item?.detail).toEqual(['question'])
      expect(lines).toEqual([standardLine(m)])
    }
  })
  it.each(PLAIN)('filed chosen, %j: the download stops on the contradiction', (text) => {
    for (const { item, lines } of of({ caseDetails: { earlierPetition: 'filed' }, interview: [answer(text)] })) {
      expect(item).toMatchObject({ status: 'block', detail: ['conflict_filed_no'] })
      expect(lines).toEqual([])
    }
  })
  it.each(PLAIN)('filed chosen and a case recorded, %j: the download stops on the contradiction', (text) => {
    for (const { item, lines } of of({ caseDetails: { earlierPetition: 'filed' }, interview: [answer(text)],
      earlierProceedingRefs: ['Invented case one'] })) {
      expect(item).toMatchObject({ status: 'block', detail: ['conflict_filed_no'] })
      expect(lines).toEqual([])
    }
  })
  it('filed chosen and a case recorded: a fuller answer or none still passes and prints the case', () => {
    for (const interview of [[], ...SENTENCE.map((text) => [answer(text)])]) {
      for (const { item, lines } of of({ caseDetails: { earlierPetition: 'filed' }, interview, earlierProceedingRefs: ['Invented case one'] })) {
        expect(item?.status).toBe('pass')
        expect(lines.join(' ')).toContain('Invented case one')
      }
    }
  })
  it.each(PLAIN)('no choice and a case recorded, %j: the case prints and the question is open', (text) => {
    for (const { item, lines } of of({ interview: [answer(text)], earlierProceedingRefs: ['Invented case one'] })) {
      expect(lines.join(' ')).toContain('Invented case one')
      expect(item?.status).not.toBe('pass')
    }
  })
  it('an old draft with filed, a case and a plain no stays as it was', () => {
    const m = matter({ caseDetails: { earlierPetition: 'filed' }, interview: [answer('No')], earlierProceedingRefs: ['Invented case one'] })
    expect(earlierOf(m, first).lines.join(' | ')).toContain('Invented case one')
    expect(earlierOf(m, first).lines.join(' | ')).toContain('No')
  })
  it.each(NOTHING)('no choice and no case, %j: nothing prints, the download stops', (text) => {
    for (const { item, lines } of of({ interview: [answer(text)] })) {
      expect(item?.status).toBe('block')
      expect(lines).toEqual([])
    }
  })
  it.each(NOTHING)('filed chosen and no case, %j: nothing prints, the download stops', (text) => {
    for (const { item, lines } of of({ caseDetails: { earlierPetition: 'filed' }, interview: [answer(text)] })) {
      expect(item?.status).toBe('block')
      expect(lines).toEqual([])
    }
  })
  it.each(NOTHING)('a recorded case beside %j prints as it does without the answer', (text) => {
    for (const choice of [undefined, 'filed'] as const) {
      const base = { caseDetails: choice === undefined ? {} : { earlierPetition: choice }, earlierProceedingRefs: ['Invented case one'] }
      const without = of(base)
      of({ ...base, interview: [answer(text)] }).forEach((one, at) => {
        expect(one.lines).toEqual(without[at]?.lines)
        expect(one.lines.join(' ')).toContain('Invented case one')
        expect(one.item).toEqual(without[at]?.item)
      })
    }
  })
  it.each(NOTHING.filter((text) => !/^(?:yes|हा)/iu.test(text)))('none filed chosen settles %j', (text) => {
    for (const { m, item, lines } of of({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer(text)] })) {
      expect(item?.status).toBe('pass')
      expect(lines).toEqual([standardLine(m)])
    }
  })
  it.each(['Yes', 'हाँ'])('none filed chosen against %j is a contradiction and stops', (text) => {
    for (const { item, lines } of of({ caseDetails: { earlierPetition: 'none_filed' }, interview: [answer(text)] })) {
      expect(item).toMatchObject({ status: 'block', detail: ['conflict_none'] })
      expect(lines).toEqual([])
    }
  })
  it.each(SENTENCE)('a fuller answer still prints as typed: %j', (text) => {
    for (const { item, lines } of of({ interview: [answer(text)] })) {
      expect(item?.status).toBe('pass')
      expect(lines).toEqual([text])
    }
  })
  it('an old draft keeps every line and check it had', () => {
    for (const text of [...PLAIN, ...NOTHING]) {
      const m = matter({ caseDetails: { earlierPetition: 'filed' }, interview: [answer(text)] })
      expect(earlierOf(m, first).lines, text).toEqual([text])
      expect(earlierOf(matter({ interview: [answer(text)] }), first).lines, text).toEqual([])
    }
  })
})
