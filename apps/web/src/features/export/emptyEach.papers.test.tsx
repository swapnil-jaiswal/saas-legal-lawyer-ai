// T8 empty-each: one required case detail emptied at a time on every shipped paper type, in a new draft and in a
// finished draft (all answered, sections written), in English and Hindi. The first message of Check and download
// names exactly that detail, its Fix button asks for the fold that holds it, and the box is shown by the form.
// Invented names, dates and sentences only. Tests only: no app file is changed here.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import type { DocTypeDefinition } from '@arzi/core/doctype'
import { DETAIL_LABELS } from '@arzi/core/printedTexts'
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
import { ExportChecks, ExportVerdict } from './ExportChecks'
import { CaseDetails } from '../matter/CaseDetails'
import { renderHindi } from '../../i18n/testing'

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
}
const P1 = 'Zorvan Quillfeather'
const P2 = 'Ondra Vellwick'

const draft = (key: SectionId, text: string): SectionDraft => ({
  sectionId: key, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${key}-p1`, text, factIds: [], basis: 'personal_knowledge' }] }],
})

const shownDetail = (field: string, lang: UiLang): string => {
  const label = DETAIL_LABELS.find((one) => one.field === field)?.label ?? field
  if (lang === 'en') return label
  return translate('hi', DETAIL_KEY[field] ?? '')
}

function paperMatter(definition: DocTypeDefinition, state: State, lang: UiLang, blankField?: string): MatterBodyV1 {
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
      address: at === 0 ? '1 Invented Road' : '2 Invented Road',
      ...(at === 0 ? { age: '40', parentage: 'child of Invented Parent' } : {}),
    }))
  const caseDetails: Record<string, string> = { applicationNumber: '12 of 2031' }
  for (const { field, label } of DETAIL_LABELS) {
    if (field === blankField) continue
    caseDetails[field] = DETAIL_VALUES[label] ?? DETAIL_VALUES[field] ?? 'Invented detail'
  }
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
    ...emptyMatter(), paperLayout: 2, docTypeId: definition.id, entryMode: 'full_form',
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

interface Row {
  id: string
  definition: DocTypeDefinition
  state: State
  field: string
  label: string
}
const ALL_ROWS: Row[] = ALL_DEFINITIONS.flatMap((definition) =>
  STATES.flatMap((state) => neededCaseDetailsFor(definition.id, { paperLayout: 2 })
    .map(({ field, label }) => ({ id: definition.id, definition, state, field, label }))))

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

/** The first message of Check and download and its Fix control, in the interface language asked for. */
async function checkFirstMessage(
  row: Row, lang: UiLang,
): Promise<{ status: string; detailText: string; repairCall: unknown[] }> {
  const matter = paperMatter(row.definition, row.state, lang, row.field)
  const gate = gateFor(matter, row.definition)
  const item = detailItem(gate)
  const expected = shownDetail(row.field, lang)
  const t = (key: string, params?: Record<string, string | number>): string => translate(lang, key, params)
  const onRepair = vi.fn()
  const verdictProps = { gate, gateText: () => '', onChecks: () => undefined, onRepair,
    blocksDetail: detailBlockerFor(matter, row.id, template()) }
  const view = lang === 'hi' ? renderHindi(<ExportVerdict {...verdictProps} />) : render(<ExportVerdict {...verdictProps} />)
  try {
    if (item?.status === 'block') {
      const blockers = screen.getByRole('list', { name: t('design_m.blockers_label') })
      const placesName = t('export_panel.places.details_missing')
      const rowEl = within(blockers).getAllByRole('listitem')
        .find((one) => within(one).queryByRole('list', { name: placesName }) !== null)
      const places = within(rowEl as HTMLElement).getByRole('list', { name: placesName })
      const lines = within(places).getAllByRole('listitem').map((one) => one.textContent)
      const button = within(rowEl as HTMLElement).getByRole('button', {
        name: t('design_m.repair_in', { tab: t('workspace.tab.entry') }),
      })
      await userEvent.click(button)
      return { status: item.status, detailText: lines.join('|'), repairCall: onRepair.mock.calls[0] ?? [] }
    }
    const fold = screen.getByRole('button', { name: t('export_panel.verdict.blanks_one') })
    await userEvent.click(fold)
    const list = screen.getByRole('list', { name: t('export_panel.verdict.missing_label') })
    const lines = within(list).getAllByRole('listitem').map((one) => one.textContent ?? '')
    const blankText = t('export_panel.verdict.blank_detail', { detail: t(DETAIL_KEY[row.field] ?? '') || expected })
    await userEvent.click(within(list).getByRole('button', { name: blankText }))
    return { status: item?.status ?? 'none', detailText: lines.join('|'), repairCall: onRepair.mock.calls[0] ?? [] }
  } finally {
    view.unmount()
    cleanup()
  }
}

const wantedMessage = (row: Row, lang: UiLang): string =>
  translate(lang, 'export_panel.verdict.blank_detail', { detail: translate(lang, DETAIL_KEY[row.field] ?? '') })

describe('T8 the required details list is read from the code', () => {
  it('has 23 shipped paper types and the counted required details of each', () => {
    expect(ALL_DEFINITIONS).toHaveLength(23)
    expect(ALL_DEFINITIONS.map((one) => one.id)).toEqual(Object.keys(EXPECTED_COUNTS))
    for (const definition of ALL_DEFINITIONS) {
      expect(neededCaseDetailsFor(definition.id, { paperLayout: 2 }), definition.id)
        .toHaveLength(EXPECTED_COUNTS[definition.id] ?? 0)
    }
    expect(ALL_ROWS).toHaveLength(368)
    expect(OK_ROWS.length + DEFECT_ROWS.length).toBe(368)
  })
})

describe('T8 one required detail emptied at a time in every paper, new and finished, English and Hindi', () => {
  it.each(OK_ROWS.map((row) => [`${row.id} ${row.state} ${row.field}`, row] as const))(
    '%s: the gate names exactly that detail and nothing else',
    (_name, row) => {
      const matter = paperMatter(row.definition, row.state, 'en', row.field)
      const clean = paperMatter(row.definition, row.state, 'en')
      expect(detailItem(gateFor(clean, row.definition))?.detail, `${row.id} ${row.state} clean`).toEqual([])
      const item = detailItem(gateFor(matter, row.definition))
      expect(item?.detail, `${row.id} ${row.state} ${row.field}`).toEqual([row.label])
    },
  )

  it.each(OK_ROWS.map((row) => [`${row.id} ${row.state} ${row.field}`, row] as const))(
    '%s: Check and download names exactly that detail and its Fix opens that fold and box',
    async (_name, row) => {
      for (const lang of LANGUAGES) {
        const got = await checkFirstMessage(row, lang)
        const expected = shownDetail(row.field, lang)
        const words = translate(lang, DETAIL_KEY[row.field] ?? '') || expected
        const wanted = got.status === 'block' ? expected
          : translate(lang, 'export_panel.verdict.blank_detail', { detail: words })
        expect(got.detailText, `${row.id} ${row.state} ${row.field} ${lang}`).toBe(wanted)
        const fold = row.field === 'deponent' ? 'parties' : 'case'
        const repair = got.status === 'block' && row.field === 'deponent'
          ? ['entry', 'parties', 'party-detail:deponent:name']
          : ['entry', fold]
        expect(got.repairCall, `${row.id} ${row.state} ${row.field} ${lang}`).toEqual(repair)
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

describe('T8 DEFECT rows at this base, kept as it.fails so a later repair turns them green', () => {
  it.fails.each(DEFECT_ROWS.map((row) => [`${row.id} ${row.state} ${row.field}`, row] as const))(
    'DEFECT: %s names exactly that detail at the gate',
    (_name, row) => {
      const matter = paperMatter(row.definition, row.state, 'en', row.field)
      const item = detailItem(gateFor(matter, row.definition))
      expect(item?.detail, `${row.id} ${row.state} ${row.field}`).toEqual([row.label])
    },
  )
  it.fails('DEFECT: emptying the deponent detail in a finished paper names only that detail', () => {
    const definition = ALL_DEFINITIONS.find((one) => one.id === 'petition')!
    const matter = paperMatter(definition, 'finished', 'en', 'deponent')
    expect(detailItem(gateFor(matter, definition))?.detail).toEqual(['deponent'])
  })
  it.fails('DEFECT: emptying the deponent detail in a finished application names only that detail', () => {
    const definition = ALL_DEFINITIONS.find((one) => one.id === 'misc_application')!
    const matter = paperMatter(definition, 'finished', 'en', 'deponent')
    expect(detailItem(gateFor(matter, definition))?.detail).toEqual(['deponent'])
  })
  it.fails('DEFECT: emptying the deponent detail in a new application names that detail', () => {
    const definition = ALL_DEFINITIONS.find((one) => one.id === 'misc_application')!
    const matter = paperMatter(definition, 'new', 'en', 'deponent')
    expect(detailItem(gateFor(matter, definition))?.detail).toEqual(['deponent'])
  })
  it.fails.each(DEFECT_ROWS.filter((row) => row.state === 'finished').map((row) => [`${row.id} ${row.field}`, row] as const))(
    'DEFECT: %s in a finished draft names exactly that detail on Check and download',
    async (_name, row) => {
      for (const lang of LANGUAGES) {
        const got = await checkFirstMessage(row, lang)
        expect(got.detailText).toBe(wantedMessage(row, lang))
      }
    },
  )
})

describe('T8 known live fault: emptied demand amount in a finished cheque notice', () => {
  it.fails('DEFECT: the first message names the emptied demand amount, not only the out-of-date section', async () => {
    const definition = ALL_DEFINITIONS.find((one) => one.id === 'notice_ni_138')!
    const blankDemand = 'You are hereby called upon to pay the amount of the cheque, Rs. __________, to my client within 15 days of the receipt of this notice, failing which my client will be constrained to start proceedings against you under Section 138 of the Negotiable Instruments Act, 1881, at your risk as to costs.'
    const matter = paperMatter(definition, 'finished', 'en')
    const base = matter.sections.notice_body!
    matter.sections.notice_body = { ...base, status: 'stale', staleBecause: 'a fact it rests on changed',
      revisions: base.revisions.map((rev) => ({ ...rev, paragraphs: rev.paragraphs.map((p) => ({ ...p, text: blankDemand })) })) }
    matter.docAnswers = { ...(matter.docAnswers ?? {}), cheque_amount: '5,00,000', demand_amount: '' }
    const gate = gateFor(matter, definition)
    expect(gate.canExport).toBe(false)
    expect(gate.blockedBy).toContain('cheque_demand_amount')
    const view = render(<ExportChecks gate={gate} gateText={(id) => translate('en', `export_panel.message.${id}`)}
      openPoints={[{ key: 'out_of_date', kind: 'out_of_date', sectionIds: ['notice_body'], why: 'fact' }]} />)
    try {
      const firstMessage = document.querySelector('.check-verdict__open li')?.textContent ?? ''
      expect(firstMessage).toMatch(/demand|amount/i)
      expect(screen.getByText(/out of date/)).toBeInTheDocument()
    } finally {
      view.unmount()
      cleanup()
    }
  })
})
