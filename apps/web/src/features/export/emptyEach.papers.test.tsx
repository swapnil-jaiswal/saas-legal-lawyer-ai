// T8 empty-each: one required case detail emptied at a time on every shipped paper type, in a new draft and in a
// finished draft (all answered, sections written), in English and Hindi. The first message of Check and download
// names exactly that detail, its Fix button asks for the fold that holds it, and the box is shown by the form.
// Required details come from ALL_DEFINITIONS, neededCaseDetailsFor and the gate's own detail labels (the opening
// particulars and a stored blank bench), not from memory; the counts are asserted. Invented names, dates and
// sentences only. Tests only: no app file is changed here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import type { DocTypeDefinition } from '@arzi/core/doctype'
import { AFFIDAVIT_OPENING_SECTIONS, DETAIL_LABELS, templatePrintsCaseDetail } from '@arzi/core/printedTexts'
import { neededCaseDetailsFor } from '@arzi/core/neededCaseDetails'
import { exportGate, detailBlockerFor } from '@arzi/core/exportGate'
import { emptyMatter } from '@arzi/core/matterOps'
import { filedUnderRequired } from '@arzi/core/filedUnder'
import { translate } from '@arzi/core/i18n'
import type { UiLang } from '@arzi/core/signaturesNext'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { ExportGate, ExportGateInput } from '@arzi/core/export'
import type { Annexure, MatterBodyV1, Party, SectionDraft, SectionId } from '@arzi/core/matter'
import { ExportChecks, ExportVerdict, checkName, lackingSentence } from './ExportChecks'
import { CaseDetails } from '../matter/CaseDetails'
import { openPoints } from './notReady'
import { renderHindi } from '../../i18n/testing'
import { DEFAULT_TEMPLATE } from '@arzi/core/template'
import { DEVICE, NOW as FAKE_NOW, fakeStore, record } from '../../app/appFakes'
import { MatterWorkspace } from '../../app/MatterWorkspace'

const NOW = '2031-04-05T09:00:00.000Z'
const LANGUAGES: readonly UiLang[] = ['en', 'hi']
const STATES = ['new', 'finished'] as const
type State = (typeof STATES)[number]
const REQUIRES_APPEAL_FIELDS = new Set(['first_appeal', 'second_appeal', 'fafo', 'special_appeal'])
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1

const DETAIL_VALUES: Readonly<Record<string, string>> = {
  court: 'Invented District Court',
  bench: 'Invented Bench',
  caseNumber: '42 of 2031',
  advocateName: 'Advocate Example',
  advocateEnrolment: 'UP/123/2031',
  counselFor: 'the petitioner',
  deponent: 'Zorvan Quillfeather',
  place: 'Invented Town',
  date: '2031-01-01',
}
// The visible English label of each case detail, pinned here apart from DETAIL_LABELS so a label edited in the app
// alone fails the table instead of moving with it.
const PINNED_LABEL: Readonly<Record<string, string>> = {
  court: 'court',
  bench: 'bench',
  caseNumber: 'case number',
  advocateName: 'advocate name',
  advocateEnrolment: 'advocate enrolment',
  counselFor: 'counsel for',
  deponent: 'deponent',
  place: 'place',
  date: 'date',
}
const DETAIL_KEY: Readonly<Record<string, string>> = {
  court: 'parties.case.court',
  bench: 'parties.case.bench',
  caseNumber: 'parties.case.case_number',
  advocateName: 'parties.case.advocate_name',
  advocateEnrolment: 'parties.case.advocate_enrolment',
  counselFor: 'parties.case.counsel_for',
  deponent: 'parties.case.deponent',
  place: 'parties.case.place',
  date: 'parties.case.date',
  'deponent age': 'parties.register.age',
  'deponent parentage': 'parties.register.parentage',
  'deponent address': 'parties.register.address',
}
const P1 = 'Zorvan Quillfeather'
const P2 = 'Ondra Vellwick'
const OPENING_FIELDS = ['age', 'parentage', 'address'] as const
type OpeningField = (typeof OPENING_FIELDS)[number]
const OPENING_LABEL: Readonly<Record<OpeningField, string>> = {
  age: 'deponent age',
  parentage: 'deponent parentage',
  address: 'deponent address',
}

const draft = (key: SectionId, text: string): SectionDraft => ({
  sectionId: key, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${key}-p1`, text, factIds: [], basis: 'personal_knowledge' }] }],
})

const shownDetail = (field: string, lang: UiLang): string => {
  const label = PINNED_LABEL[field] ?? field
  if (lang === 'en') return label
  return translate('hi', DETAIL_KEY[field] ?? '') || label
}

interface MatterOpts {
  blankField?: string
  blankParticular?: OpeningField
  blankBench?: boolean
  layout?: number
}

function paperMatter(definition: DocTypeDefinition, state: State, lang: UiLang, opts: MatterOpts = {}): MatterBodyV1 {
  const sections: Partial<Record<SectionId, SectionDraft>> = {}
  if (state === 'finished') {
    for (const section of definition.sections) {
      if (section.source === 'model') sections[section.key] = draft(section.key, `Invented ${section.key} paragraph dated 2031-01-01.`)
    }
  }
  const parties: Party[] = definition.parties
    .filter((side) => side.role === 'petitioner' || side.role === 'respondent')
    .map((side, at) => ({
      id: `party-${String(at)}`, role: side.role, order: at + 1,
      name: side.role === 'petitioner' ? P1 : P2,
      aliases: [], description: '',
      address: at === 0 ? (opts.blankParticular === 'address' ? '' : '1 Invented Road') : '2 Invented Road',
      ...(at === 0
        ? { ...(opts.blankParticular === 'age' ? {} : { age: '40' }),
            ...(opts.blankParticular === 'parentage' ? {} : { parentage: 'child of Invented Parent' }) }
        : {}),
    }))
  const caseDetails: Record<string, string> = { applicationNumber: '12 of 2031' }
  for (const { field, label } of DETAIL_LABELS) {
    if (field === opts.blankField) continue
    caseDetails[field] = DETAIL_VALUES[label] ?? DETAIL_VALUES[field] ?? 'Invented detail'
  }
  if (opts.blankBench === true) caseDetails.bench = ''
  const docAnswers: Record<string, string | boolean> = {}
  const dateValues: Record<string, string> = {}
  if (state === 'finished') {
    for (const question of definition.questions) {
      if (question.hidden === true) continue
      docAnswers[question.key] = question.kind === 'yes_no' ? false
        : question.key === 'filed_under' ? 'Section 151 of the Invented Code'
          : question.defaultAnswer ?? 'Invented answer'
    }
    for (const field of definition.dateFields) dateValues[field.key] = '2031-01-01'
  } else {
    if (filedUnderRequired(definition)) docAnswers.filed_under = 'Section 151 of the Invented Code'
  }
  if (definition.causeTitleQuestions !== undefined) {
    for (const key of [definition.causeTitleQuestions.court, definition.causeTitleQuestions.suitNumber]) {
      if (typeof key === 'string') docAnswers[key] = key.includes('court') ? 'Invented Court' : 'Suit No. 42 of 2031'
    }
  }
  if (definition.id === 'other_party_application') {
    docAnswers.made_by_new_party = false
    docAnswers.added_as = 'petitioner'
  }
  const annexures: Annexure[] = REQUIRES_APPEAL_FIELDS.has(definition.id)
    ? [{ id: 'ann-1', label: 'Annexure A', description: 'Invented paper', date: null, attached: true,
        scanned: false, impugned: true }]
    : []
  return {
    ...emptyMatter(), paperLayout: opts.layout ?? 2, docTypeId: definition.id, entryMode: 'full_form',
    parties, caseDetails: caseDetails as MatterBodyV1['caseDetails'], docAnswers, dateValues,
    draftLanguage: lang, draftNumerals: 'latin', sections, annexures,
    fieldValues: REQUIRES_APPEAL_FIELDS.has(definition.id) ? { court_fee: 'Rs 500' } : undefined,
  } as unknown as MatterBodyV1
}

const reportFor = (definition: DocTypeDefinition) => ({
  items: REQUIRES_APPEAL_FIELDS.has(definition.id)
    ? [{ annexureId: 'ann-1', label: 'Annexure A', status: 'attached' as const, referencedIn: [], query: null }]
    : [],
  complete: true,
})

function gateFor(matter: MatterBodyV1, definition: DocTypeDefinition): ExportGate {
  return exportGate({
    matter, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
    annexures: reportFor(definition), importPending: false, defects: [], documentId: definition.id,
  } as ExportGateInput)
}

const detailItem = (gate: ExportGate) => gate.items.find((one) => one.id === 'details_missing')

const EXPECTED_COUNTS: Readonly<Record<string, number>> = {
  petition: 9, stay: 9, misc_application: 9, condonation_application: 9, early_hearing_application: 9,
  amendment_application: 9, substitution_application: 9, interim_relief_application: 9, injunction_application: 6,
  notice_tpa_106: 4, notice_ni_138: 4, replication: 8, rejoinder: 9, evidence_affidavit: 6, first_appeal: 7,
  second_appeal: 8, fafo: 7, special_appeal: 8, counter_affidavit: 9, other_party_application: 9,
  interim_order_application: 9, criminal_application: 9, writ_rejoinder_affidavit: 9,
}
const OLD_COUNTS: Readonly<Record<string, number>> = {
  ...EXPECTED_COUNTS,
  // replication, first_appeal and fafo 8: an old draft keeps the bench its paper prints (r-appeal-bench, d3ea2ced5)
  notice_tpa_106: 5, notice_ni_138: 5, replication: 8,
  first_appeal: 8,
  fafo: 8,
}

type Kind = 'caseDetail' | 'opening' | 'storedBench'
interface Row {
  id: string
  definition: DocTypeDefinition
  state: State
  field: string
  /** The label the gate itself writes in details_missing. */
  label: string
  kind: Kind
  expectedLabel: string
}

const caseRows: readonly Row[] = ALL_DEFINITIONS.flatMap((definition) =>
  STATES.flatMap((state) => neededCaseDetailsFor(definition.id, { paperLayout: 2 }).map(({ field, label }) => ({
    id: definition.id, definition, state, field, label, kind: 'caseDetail' as const,
    expectedLabel: PINNED_LABEL[field] ?? label,
  }))))
const OPENING_PAPERS = ALL_DEFINITIONS.filter((definition) =>
  definition.sections.some((section) => AFFIDAVIT_OPENING_SECTIONS.includes(section.key)))
const openingRows: readonly Row[] = OPENING_PAPERS.flatMap((definition) =>
  OPENING_FIELDS.map((field) => ({
    id: definition.id, definition, state: 'finished' as const,
    field: OPENING_LABEL[field], label: OPENING_LABEL[field], kind: 'opening' as const, expectedLabel: OPENING_LABEL[field],
  })))
// A stored but blank bench is named by the gate even where the paper does not ask for a bench, where its cause-title
// heading prints a bench line. Read from the template helper, not copied by hand.
const STORED_BENCH_ROWS: readonly Row[] = ALL_DEFINITIONS
  .filter((definition) => !neededCaseDetailsFor(definition.id, { paperLayout: 2 }).some((one) => one.field === 'bench')
    && templatePrintsCaseDetail(paperMatter(definition, 'finished', 'en'), definition.id, template(), 'bench'))
  .map((definition) => ({
    id: definition.id, definition, state: 'finished' as const, field: 'bench', label: 'bench',
    kind: 'storedBench' as const, expectedLabel: 'bench',
  }))
const ALL_ROWS: readonly Row[] = [...caseRows, ...openingRows, ...STORED_BENCH_ROWS]

const OLD_ROWS: readonly Row[] = ALL_DEFINITIONS.flatMap((definition) =>
  neededCaseDetailsFor(definition.id, { paperLayout: 1 }).map(({ field, label }) => ({
    id: definition.id, definition, state: 'finished' as const, field, label, kind: 'caseDetail' as const,
    expectedLabel: field === 'bench' ? label : (PINNED_LABEL[field] ?? label),
  })))

// The rows where emptying the typed deponent detail does not produce exactly 'deponent' at this base.
const DEFECT = (row: Row): boolean => row.field === 'deponent' && (
  row.id === 'replication'
  || (row.state === 'finished' && [
    'petition', 'stay', 'misc_application', 'condonation_application', 'early_hearing_application',
    'amendment_application', 'substitution_application', 'interim_relief_application', 'injunction_application',
    'rejoinder', 'evidence_affidavit', 'counter_affidavit', 'other_party_application',
    'interim_order_application', 'criminal_application', 'writ_rejoinder_affidavit',
  ].includes(row.id))
  || (row.state === 'new' && [
    'misc_application', 'condonation_application', 'early_hearing_application', 'amendment_application',
    'substitution_application', 'interim_relief_application', 'injunction_application', 'counter_affidavit',
    'other_party_application', 'interim_order_application', 'criminal_application', 'writ_rejoinder_affidavit',
  ].includes(row.id)))
const DEFECT_ROWS = ALL_ROWS.filter(DEFECT)
const OK_ROWS = ALL_ROWS.filter((row) => !DEFECT(row))

const matterOf = (row: Row, lang: UiLang, blank = true): MatterBodyV1 => {
  if (row.kind === 'opening') {
    const particular = OPENING_FIELDS.find((field) => OPENING_LABEL[field] === row.field)
    return paperMatter(row.definition, row.state, lang, blank ? { blankParticular: particular } : {})
  }
  if (row.kind === 'storedBench') {
    return paperMatter(row.definition, row.state, lang, blank ? { blankBench: true } : {})
  }
  return paperMatter(row.definition, row.state, lang, blank ? { blankField: row.field } : {})
}

/** The first message of Check and download and its Fix control, in the interface language asked for. */
async function checkFirstMessage(
  row: Row, lang: UiLang,
): Promise<{ status: string; detailText: string; repairCall: unknown[]; openAbove: string[]; firstBlocker: boolean }> {
  const matter = matterOf(row, lang)
  const gate = gateFor(matter, row.definition)
  const item = detailItem(gate)
  const t = (key: string, params?: Record<string, string | number>): string => translate(lang, key, params)
  const onRepair = vi.fn()
  const verdictProps = { gate, gateText: () => '', onChecks: () => undefined, onRepair,
    blocksDetail: detailBlockerFor(matter, row.id, template()) }
  const view = lang === 'hi' ? renderHindi(<ExportVerdict {...verdictProps} />) : render(<ExportVerdict {...verdictProps} />)
  try {
    if (item?.status === 'block') {
      const blockers = screen.getByRole('list', { name: t('design_m.blockers_label') })
      const placesName = t('export_panel.places.details_missing')
      const rows = within(blockers).getAllByRole('listitem')
      const rowEl = rows.find((one) => within(one).queryByRole('list', { name: placesName }) !== null)
      const openAbove = [...document.querySelectorAll('.check-verdict__open li')].map((one) => one.textContent ?? '')
        .filter((line) => line !== (lackingSentence(t, gate) ?? ''))
      const places = within(rowEl as HTMLElement).getByRole('list', { name: placesName })
      const lines = within(places).getAllByRole('listitem').map((one) => one.textContent)
      const button = within(rowEl as HTMLElement).getByRole('button', {
        name: t('design_m.repair_in', { tab: t('workspace.tab.entry') }),
      })
      await userEvent.click(button)
      return { status: item.status, detailText: lines.join('|'), repairCall: onRepair.mock.calls[0] ?? [],
        openAbove, firstBlocker: rows[0] === rowEl }
    }
    const fold = screen.getByRole('button', { name: t('export_panel.verdict.blanks_one') })
    const openAbove = [...document.querySelectorAll('.check-verdict__open li')].map((one) => one.textContent ?? '')
      .filter((line) => line !== (lackingSentence(t, gate) ?? ''))
    await userEvent.click(fold)
    const list = screen.getByRole('list', { name: t('export_panel.verdict.missing_label') })
    const lines = within(list).getAllByRole('listitem').map((one) => one.textContent ?? '')
    const words = t(DETAIL_KEY[row.field] ?? '') || shownDetail(row.field, lang)
    const blankText = t('export_panel.verdict.blank_detail', { detail: words })
    await userEvent.click(within(list).getByRole('button', { name: blankText }))
    return { status: item?.status ?? 'none', detailText: lines[0] ?? '', repairCall: onRepair.mock.calls[0] ?? [],
      openAbove, firstBlocker: true }
  } catch (error) {
    return { status: item?.status ?? 'none', detailText: `THREW ${(error as Error).message.split('\n')[0] ?? ''}`,
      repairCall: [], openAbove: [], firstBlocker: false }
  } finally {
    view.unmount()
    cleanup()
  }
}

const wantedMessage = (row: Row, lang: UiLang): string =>
  translate(lang, 'export_panel.verdict.blank_detail', { detail: translate(lang, DETAIL_KEY[row.field] ?? '') })

const expectedRepair = (row: Row, status: string): unknown[] => {
  if (row.kind === 'storedBench') return ['entry', 'case']
  const party = row.field === 'deponent' || row.kind === 'opening'
  const fold = party ? 'parties' : 'case'
  if (status === 'block' && party) {
    if (row.kind === 'opening') return ['entry', 'parties', `party-detail:deponent:${row.field.slice('deponent '.length)}`]
    if (row.field === 'deponent') return ['entry', 'parties', 'party-detail:deponent:name']
  }
  return ['entry', fold]
}

describe('T8 the required details list is read from the code', () => {
  it('pins the visible label of each case detail, apart from the app constant', () => {
    expect(DETAIL_LABELS.map(({ field, label }) => ({ field, label })))
      .toEqual(Object.entries(PINNED_LABEL).map(([field, label]) => ({ field, label })))
  })

  it('has 23 shipped paper types and the counted required details of each', () => {
    expect(ALL_DEFINITIONS).toHaveLength(23)
    expect(ALL_DEFINITIONS.map((one) => one.id)).toEqual(Object.keys(EXPECTED_COUNTS))
    for (const definition of ALL_DEFINITIONS) {
      const needed = neededCaseDetailsFor(definition.id, { paperLayout: 2 })
      expect(needed, definition.id).toHaveLength(EXPECTED_COUNTS[definition.id] ?? 0)
      for (const { field, label } of needed) expect(label, `${definition.id} ${field}`).toBe(PINNED_LABEL[field])
    }
    expect(caseRows).toHaveLength(368)
    expect(openingRows).toHaveLength(48)
    expect(OPENING_PAPERS).toHaveLength(16)
    expect(STORED_BENCH_ROWS.map((row) => row.id)).toEqual(['replication', 'first_appeal', 'fafo'])
    expect(ALL_ROWS).toHaveLength(419)
    expect(OK_ROWS.length + DEFECT_ROWS.length).toBe(419)
  })

  it('pins the gate detail labels for the opening particulars and a stored bench', () => {
    expect([...new Set(openingRows.map((row) => row.label))]).toEqual(['deponent age', 'deponent parentage', 'deponent address'])
    for (const row of [...openingRows, ...STORED_BENCH_ROWS]) {
      const item = detailItem(gateFor(matterOf(row, 'en'), row.definition))
      expect(item?.detail, `${row.id} ${row.state} ${row.field}`).toEqual([row.label])
    }
  })

  it('every row has one Check-and-download test: passing rows and DEFECT rows counted', () => {
    expect(new Set(OK_ROWS.map((row) => `${row.id} ${row.state} ${row.field}`)).size).toBe(OK_ROWS.length)
    expect(new Set(DEFECT_ROWS.map((row) => `${row.id} ${row.state} ${row.field}`)).size).toBe(DEFECT_ROWS.length)
    expect(OK_ROWS.length + DEFECT_ROWS.length).toBe(ALL_ROWS.length)
  })
})

describe('T8 one required detail emptied at a time in every paper, new and finished, English and Hindi', () => {
  it.each(OK_ROWS.map((row) => [`${row.id} ${row.state} ${row.field}`, row] as const))(
    '%s: the gate names exactly that detail and nothing else',
    (_name, row) => {
      const matter = matterOf(row, 'en')
      const clean = matterOf(row, 'en', false)
      expect(detailItem(gateFor(clean, row.definition))?.detail, `${row.id} ${row.state} clean`).toEqual([])
      const item = detailItem(gateFor(matter, row.definition))
      expect(item?.detail, `${row.id} ${row.state} ${row.field}`).toEqual([row.expectedLabel])
    },
  )

  it.each(OK_ROWS.map((row) => [`${row.id} ${row.state} ${row.field}`, row] as const))(
    '%s: Check and download names exactly that detail first and its Fix opens that fold and box',
    async (_name, row) => {
      for (const lang of LANGUAGES) {
        const got = await checkFirstMessage(row, lang)
        const expected = shownDetail(row.field, lang)
        const words = translate(lang, DETAIL_KEY[row.field] ?? '') || expected
        const wanted = got.status === 'block' ? expected
          : translate(lang, 'export_panel.verdict.blank_detail', { detail: words })
        expect(got.status, `${row.id} ${row.state} ${row.field} ${lang}`).not.toBe('pass')
        expect(got.detailText, `${row.id} ${row.state} ${row.field} ${lang}`).toBe(wanted)
        // Nothing (an open point, another blocker) stands ahead of this emptied detail.
        expect(got.openAbove, `${row.id} ${row.state} ${row.field} ${lang} open above`).toEqual([])
        if (got.status === 'block') expect(got.firstBlocker, `${row.id} ${row.state} ${row.field} ${lang} first blocker`).toBe(true)
        expect(got.repairCall, `${row.id} ${row.state} ${row.field} ${lang}`).toEqual(expectedRepair(row, got.status))
      }
    },
  )

  it('shows each required detail box on the Brief form, not hidden, in English and Hindi', () => {
    for (const definition of ALL_DEFINITIONS) {
      for (const lang of LANGUAGES) {
        const view = lang === 'hi'
          ? renderHindi(<CaseDetails docType={definition.id} details={{}} onChange={() => undefined} paperLayout={2} />)
          : render(<CaseDetails docType={definition.id} details={{}} onChange={() => undefined} paperLayout={2} />)
        try {
          for (const { field, label } of neededCaseDetailsFor(definition.id, { paperLayout: 2 })) {
            const words = translate(lang, DETAIL_KEY[field] ?? '') || label
            const box = screen.getByLabelText(words)
            expect(box.closest('[hidden]'), `${definition.id} ${lang} ${field}`).toBeNull()
            expect((box as HTMLElement).tagName, `${definition.id} ${lang} ${field}`).toBe('INPUT')
          }
        } finally {
          view.unmount()
          cleanup()
        }
      }
    }
  })
})

describe('T8 old drafts (no paperLayout 2) keep their own detail list and gate rule', () => {
  it('has the counted old-layout required details of each paper', () => {
    for (const definition of ALL_DEFINITIONS) {
      expect(neededCaseDetailsFor(definition.id, { paperLayout: 1 }), definition.id)
        .toHaveLength(OLD_COUNTS[definition.id] ?? 0)
    }
    expect(OLD_ROWS).toHaveLength(188) // 185 + the bench of old replication, first_appeal and fafo
  })

  it.each(OLD_ROWS.map((row) => [`${row.id} ${row.field}`, row] as const))(
    '%s: an old draft names exactly the emptied detail, in English and Hindi',
    (_name, row) => {
      for (const lang of LANGUAGES) {
        const clean = detailItem(gateFor(paperMatter(row.definition, 'finished', lang, { layout: 1 }), row.definition))
        expect(clean?.detail, `${row.id} old clean ${lang}`).toEqual([])
        const item = detailItem(gateFor(paperMatter(row.definition, 'finished', lang, { layout: 1, blankField: row.field }), row.definition))
        expect(item?.detail, `${row.id} old ${row.field} ${lang}`).toEqual([row.expectedLabel])
      }
    },
  )
})

describe('T8 DEFECT rows at this base, kept as it.fails so a later repair turns them green', () => {
  it.fails.each(DEFECT_ROWS.map((row) => [`${row.id} ${row.state} ${row.field}`, row] as const))(
    'DEFECT: %s names exactly that detail at the gate: the gate reports the register entry or drops the blank',
    (_name, row) => {
      const matter = matterOf(row, 'en')
      const item = detailItem(gateFor(matter, row.definition))
      expect(item?.detail, `${row.id} ${row.state} ${row.field}`).toEqual([row.expectedLabel])
    },
  )
  it.fails.each(DEFECT_ROWS.map((row) => [`${row.id} ${row.state} ${row.field}`, row] as const))(
    'DEFECT: %s names exactly that detail first on Check and download: new drafts show no message, finished drafts name the deponent particulars instead',
    async (_name, row) => {
      for (const lang of LANGUAGES) {
        const got = await checkFirstMessage(row, lang)
        const expected = shownDetail(row.field, lang)
        const wanted = got.status === 'block' ? expected : wantedMessage(row, lang)
        expect(got.detailText, `${row.id} ${row.state} ${row.field} ${lang}`).toBe(wanted)
        expect(got.openAbove, `${row.id} ${row.state} ${row.field} ${lang} open above`).toEqual([])
        if (got.status === 'block') expect(got.firstBlocker, `${row.id} ${row.state} ${row.field} ${lang} first blocker`).toBe(true)
        expect(got.repairCall, `${row.id} ${row.state} ${row.field} ${lang}`)
          .toEqual(expectedRepair(row, got.status))
      }
    },
  )
})

describe('T8 known live fault: emptied demand amount in a finished cheque notice', () => {
  const demandMatter = (lang: UiLang): { definition: DocTypeDefinition; matter: MatterBodyV1 } => {
    const definition = ALL_DEFINITIONS.find((one) => one.id === 'notice_ni_138')!
    const blankDemand = 'You are hereby called upon to pay the amount of the cheque, Rs. __________, to my client within 15 days of the receipt of this notice, failing which my client will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.'
    const matter = paperMatter(definition, 'finished', lang)
    const base = matter.sections.notice_body!
    matter.sections.notice_body = { ...base, status: 'stale', staleBecause: 'a fact changed',
      revisions: base.revisions.map((rev) => ({ ...rev, paragraphs: rev.paragraphs.map((p) => ({ ...p, text: blankDemand })) })) }
    matter.docAnswers = { ...(matter.docAnswers ?? {}), cheque_amount: '5,00,000', demand_amount: '' }
    return { definition, matter }
  }

  it('the gate blocks the download and the demand amount row is shown, with the real open point from the app', () => {
    for (const lang of LANGUAGES) {
      const { definition, matter } = demandMatter(lang)
      const gate = gateFor(matter, definition)
      expect(gate.canExport, lang).toBe(false)
      expect(gate.blockedBy, lang).toContain('cheque_demand_amount')
      const points = openPoints(matter, definition)
      expect(points.map((point) => point.key), lang).toEqual(['out_of_date'])
      const view = lang === 'hi'
        ? renderHindi(<ExportChecks gate={gate} gateText={(id) => translate(lang, `export_panel.message.${id}`)} openPoints={points} />)
        : render(<ExportChecks gate={gate} gateText={(id) => translate(lang, `export_panel.message.${id}`)} openPoints={points} />)
      try {
        const blockers = screen.getByRole('list', { name: translate(lang, 'design_m.blockers_label') })
        const rows = within(blockers).getAllByRole('listitem').map((one) => one.textContent ?? '')
        expect(rows.join('|'), lang).toContain(translate(lang, checkName('cheque_demand_amount')))
        const open = [...document.querySelectorAll('.check-verdict__open li')].map((one) => one.textContent ?? '')
        expect(open.length, lang).toBeGreaterThan(0)
      } finally {
        view.unmount()
        cleanup()
      }
    }
  })

  it.fails.each(LANGUAGES.map((lang) => [lang] as const))(
    'DEFECT: the first message names the emptied demand amount, not only the out-of-date section (%s)',
    async (lang) => {
      const { definition, matter } = demandMatter(lang)
      const gate = gateFor(matter, definition)
      const points = openPoints(matter, definition)
      const view = lang === 'hi'
        ? renderHindi(<ExportChecks gate={gate} gateText={(id) => translate(lang, `export_panel.message.${id}`)} openPoints={points} />)
        : render(<ExportChecks gate={gate} gateText={(id) => translate(lang, `export_panel.message.${id}`)} openPoints={points} />)
      try {
        // The first message on the screen: whatever stands first in the verdict or the blockers list.
        const firstOpen = document.querySelector('.check-verdict__open li')?.textContent ?? ''
        const firstBlocker = document.querySelector('.check-verdict__blockers li')?.textContent ?? ''
        const firstMessage = firstOpen !== '' ? firstOpen : firstBlocker
        expect(firstMessage, lang).toMatch(lang === 'en' ? /demand|amount/i : /माँग|राशि/)
      } finally {
        view.unmount()
        cleanup()
      }
    },
  )
})


// The Fix button of Check and download, pressed for real inside the workspace: the Brief opens, the step fold that
// holds the emptied detail is open, and the box is visible. One row for each repair path the table asks for.
describe('T8 pressing Fix in the real Brief opens the fold that holds the emptied box', () => {
  const mediaLists = new Map<string, MediaQueryList>()
  const matchMediaFor = (matches: boolean): typeof window.matchMedia => ((query: string): MediaQueryList => {
    const seen = mediaLists.get(`${String(matches)}:${query}`)
    if (seen !== undefined) return seen
    const list = { matches, media: query, onchange: null, addListener: () => undefined, removeListener: () => undefined,
      addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false } as unknown as MediaQueryList
    mediaLists.set(`${String(matches)}:${query}`, list)
    return list
  }) as typeof window.matchMedia

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const tick = async (ms = 0): Promise<void> => {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  }

  const rowFor = (id: string, state: State, field: string, kind: Kind = 'caseDetail'): Row => {
    const found = ALL_ROWS.find((row) => row.id === id && row.state === state && row.field === field && row.kind === kind)
    if (found === undefined) throw new Error(`no row ${id} ${state} ${field}`)
    return found
  }

  const openMatter = async (row: Row, lang: UiLang): Promise<() => void> => {
    const own = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: matchMediaFor(false) })
    const s = fakeStore([record({ id: 'd1', title: 'Invented fix draft', docType: row.id },
      matterOf(row, lang) as unknown as Record<string, unknown>)])
    const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch
    const view = lang === 'hi'
      ? renderHindi(<MatterWorkspace draftId="d1" store={s.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
          relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
          fetchImpl={noFetch} now={() => FAKE_NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined}
          uiLang={lang} />)
      : render(<MatterWorkspace draftId="d1" store={s.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
          relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
          fetchImpl={noFetch} now={() => FAKE_NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined}
          uiLang={lang} />)
    await tick(20)
    const t = (key: string, params?: Record<string, string | number>): string => translate(lang, key, params)
    fireEvent.click(screen.getByRole('tab', { name: t('stagesix_header.stage.check') }))
    await tick(20)
    return () => {
      view.unmount()
      cleanup()
      if (own === undefined) Reflect.deleteProperty(window, 'matchMedia')
      else Object.defineProperty(window, 'matchMedia', own)
    }
  }

  const closeBriefFolds = (): void => {
    for (const button of document.querySelectorAll('.entry-steps section.fold button.fold__button')) {
      if (button.getAttribute('aria-expanded') === 'true') fireEvent.click(button)
    }
  }

  const pressFix = async (row: Row, lang: UiLang): Promise<void> => {
    const t = (key: string, params?: Record<string, string | number>): string => translate(lang, key, params)
    const item = detailItem(gateFor(matterOf(row, lang), row.definition))
    if (item?.status === 'block') {
      const button = screen.queryAllByRole('button', { name: t('design_m.repair_in', { tab: t('workspace.tab.entry') }) })[0]
        ?? screen.queryAllByRole('button', { name: t('design_x.export.fix_in', { tab: t('workspace.tab.entry') }) })[0]
      if (button === undefined) throw new Error(`no Fix button for ${row.id} ${row.field} ${lang}`)
      fireEvent.click(button)
    } else {
      const fold = screen.queryAllByRole('button', { name: t('export_panel.verdict.blanks_one') })[0]
      if (fold === undefined) throw new Error(`no blanks fold for ${row.id} ${row.field} ${lang}`)
      if (fold.getAttribute('aria-expanded') !== 'true') fireEvent.click(fold)
      await tick(10)
      const words = t(DETAIL_KEY[row.field] ?? '') || shownDetail(row.field, lang)
      const blank = t('export_panel.verdict.blank_detail', { detail: words })
      const button = screen.getAllByRole('button', { name: blank, hidden: true })[0]
      if (button === undefined) throw new Error(`no blank Fix button for ${row.id} ${row.field} ${lang}`)
      fireEvent.click(button)
    }
    await tick(30)
  }

  const visibleBox = (row: Row, lang: UiLang): { foldsOpen: boolean; visible: boolean } => {
    const t = (key: string): string => translate(lang, key)
    const label = row.kind === 'opening'
      ? t(DETAIL_KEY[row.field] ?? '')
      : row.kind === 'storedBench' ? t('parties.case.bench') : t(DETAIL_KEY[row.field] ?? '')
    const boxes = screen.queryAllByLabelText(label, { exact: true })
    let visible = false
    let foldsOpen = true
    for (const box of boxes) {
      const hidden = box.closest('[hidden]')
      if (hidden === null) {
        visible = true
        const fold = box.closest('section.fold')
        if (fold !== null) {
          const button = fold.querySelector('button.fold__button')
          if ((button?.getAttribute('aria-expanded') ?? '') !== 'true'
            || fold.querySelector('.fold__body')?.hasAttribute('hidden') === true) foldsOpen = false
        }
      }
    }
    return { foldsOpen, visible }
  }

  const FIX_CASES: readonly (readonly [string, Row])[] = [
    ['a case detail opens the Court fold and shows its box', rowFor('petition', 'new', 'place')],
    ['a deponent particular opens the party sheet at its box', rowFor('misc_application', 'finished', 'deponent age', 'opening')],
    ['a deponent parentage particular opens the party sheet at its box', rowFor('misc_application', 'finished', 'deponent parentage', 'opening')],
    ['a deponent address particular opens the party sheet at its box', rowFor('misc_application', 'finished', 'deponent address', 'opening')],
  ]

  it.each(FIX_CASES.map(([name, row]) => [name, row] as const))('%s', async (name, row) => {
    for (const lang of LANGUAGES) {
      const restore = await openMatter(row, lang)
      try {
        closeBriefFolds()
        await pressFix(row, lang)
        const t = (key: string): string => translate(lang, key)
        expect(screen.getByRole('tab', { name: t('workspace.tab.entry') }).getAttribute('aria-selected'),
          `${name} ${lang} Brief selected`).toBe('true')
        const got = visibleBox(row, lang)
        expect(got.visible, `${name} ${lang} field visible`).toBe(true)
        expect(got.foldsOpen, `${name} ${lang} fold open`).toBe(true)
      } finally {
        restore()
      }
    }
  })

  it.fails.each(LANGUAGES.map((lang) => [lang] as const))(
    'DEFECT: the deponent detail Fix opens the fold and shows its box (%s)', async (lang) => {
      const row = rowFor('petition', 'new', 'deponent')
      const restore = await openMatter(row, lang)
      try {
        closeBriefFolds()
        await pressFix(row, lang)
        const got = visibleBox(row, lang)
        expect(got.visible, `${lang} field visible`).toBe(true)
        expect(got.foldsOpen, `${lang} fold open`).toBe(true)
      } finally {
        restore()
      }
    },
  )
})
