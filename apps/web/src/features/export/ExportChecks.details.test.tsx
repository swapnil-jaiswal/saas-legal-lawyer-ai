// S3-FIX: the missing case details of the Hindi Export tab were listed with English field labels ("court", "bench",
// "case number"), because the check reports the labels of printedTexts.ts and the panel showed them as they came. The
// check keeps its own value word for word (exportGate.test.ts pins it); only the screen reads it in the words of the
// field the advocate fills in on the Entry tab. Every name below is made up for this test.
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ExportGate, ExportGateItem, ExportGateItemId } from '@arzi/core/export'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import { exportGate } from '@arzi/core/exportGate'
import type { MatterBodyV1 } from '@arzi/core/matter'
import { translate } from '@arzi/core/i18n'
import { renderHindi } from '../../i18n/testing'
import { ExportChecks, shownLabel } from './ExportChecks'

const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params)
const en = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params)

const gateText = (id: ExportGateItemId): string => `Made-up step for ${id.replace(/_/g, ' ')}.`
const item = (id: ExportGateItemId, status: ExportGateItem['status'], detail: readonly string[] = []): ExportGateItem =>
  ({ id, status, detail })
const gateOf = (items: readonly ExportGateItem[]): ExportGate =>
  ({ canExport: items.every((one) => one.status !== 'block'), items, blockedBy: [] })

/** The labels the check reports for a draft with every case detail blank, exactly as exportGate reports them. */
const BLANK: readonly string[] = ['court', 'bench', 'case number', 'advocate name', 'advocate enrolment', 'counsel for',
  'deponent', 'place', 'date', 'stay application number', 'petitioner', 'respondent', '2 parties whose role is not printed']

/** The words of the Entry tab for one detail, in the interface language. */
const words = (key: string, lang: 'en' | 'hi', params: Record<string, string> = {}): string =>
  (UI_CATALOGUE[key]?.[lang] ?? key).replace(/\{(\w+)\}/g, (all, name: string) => params[name] ?? all)

const hindiOf = (): readonly string[] => [
  words('parties.case.court', 'hi'),
  words('parties.case.bench', 'hi'),
  words('parties.case.case_number', 'hi'),
  words('parties.case.advocate_name', 'hi'),
  words('parties.case.advocate_enrolment', 'hi'),
  words('parties.case.counsel_for', 'hi'),
  words('parties.case.deponent', 'hi'),
  words('parties.case.place', 'hi'),
  words('parties.case.date', 'hi'),
  words('parties.case.application_number', 'hi'),
  words('parties.role.petitioner', 'hi'),
  words('parties.role.respondent', 'hi'),
  words('export_panel.detail.role_not_printed_many', 'hi', { count: '2' }),
]

describe('the missing case details of the Export tab', () => {
  it('reads in English exactly as the check reports them, so the check keeps its own value', async () => {
    const gate = gateOf([item('details_missing', 'warn', BLANK)])
    render(<ExportChecks gate={gate} gateText={gateText} />)
    // A long list of empty case details folds behind its count until the advocate asks for it.
    expect(screen.queryByRole('list', { name: 'Case details still to fill in' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show 13 empty case detail fields' }))
    const list = screen.getByRole('list', { name: 'Case details still to fill in' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(BLANK)
    // The value the screen was handed is the value it still holds.
    expect(gate.items[0]?.detail).toEqual(BLANK)
  })

  it('reads in Hindi in the words of the Entry form, with no English field name left', async () => {
    const gate = gateOf([item('details_missing', 'warn', BLANK)])
    renderHindi(<ExportChecks gate={gate} gateText={gateText} />)
    await userEvent.click(screen.getByRole('button',
      { name: words('design_x.export.details_fold_many', 'hi', { count: '13' }) }))
    const list = screen.getByRole('list', { name: words('export_panel.places.details_missing', 'hi') })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(hindiOf())
    // Not one English field name is on the screen: each line is the Hindi the form itself shows for that field.
    for (const english of ['court', 'bench', 'case number', 'advocate name', 'advocate enrolment', 'counsel for',
      'deponent', 'place', 'date', 'petitioner', 'respondent']) {
      expect(within(list).queryByText(english), english).not.toBeInTheDocument()
    }
    // The gate's own value did not move when the screen read it.
    expect(gate.items[0]?.detail).toEqual(BLANK)
  })

  it('counts one party whose role is not printed, in Hindi and in English', () => {
    const one = gateOf([item('details_missing', 'warn', ['1 party whose role is not printed'])])
    renderHindi(<ExportChecks gate={one} gateText={gateText} />)
    expect(screen.getByText(words('export_panel.detail.role_not_printed_one', 'hi', { count: '1' }))).toBeInTheDocument()
  })

  it('reads the place of a check line in Hindi through the catalogue', () => {
    const detail = ['Case details, counsel for', 'List of dates, row 3', 'Facts, paragraph 1', 'Section heading, facts'];
    renderHindi(<ExportChecks gate={gateOf([item('citations', 'block', detail)])} gateText={gateText} />);
    expect(screen.getByText(words('export_panel.place.case_details', 'hi',
      { detail: words('parties.case.counsel_for', 'hi') }))).toBeInTheDocument();
    expect(screen.getByText(words('export_panel.place.list_dates_row', 'hi', { n: '3' }))).toBeInTheDocument();
    expect(screen.getByText(words('export_panel.place.paragraph', 'hi',
      { section: words('sections.title.facts', 'hi'), n: '1' }))).toBeInTheDocument();
    expect(screen.getByText(words('export_panel.place.section_heading', 'hi',
      { section: words('sections.title.facts', 'hi') }))).toBeInTheDocument();
  })

  it('keeps the place of a check line exactly as reported on the English screen', () => {
    const detail = ['Case details, counsel for', 'List of dates, row 3', 'Facts, paragraph 1', 'Section heading, facts'];
    render(<ExportChecks gate={gateOf([item('citations', 'block', detail)])} gateText={gateText} />);
    for (const line of detail) expect(screen.getByText(line)).toBeInTheDocument();
    expect(UI_CATALOGUE['export_panel.place.facts_row']?.en).toBe('Facts, row {n}');
    expect(UI_CATALOGUE['export_panel.place.paragraph']?.en).toBe('{section}, paragraph {n}');
  })

  it('keeps a short list of empty case details open, with no fold to press', () => {
    const short = ['court', 'bench', 'date']
    const gate = gateOf([item('details_missing', 'warn', short)])
    render(<ExportChecks gate={gate} gateText={gateText} />)
    const list = screen.getByRole('list', { name: 'Case details still to fill in' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(short)
    expect(screen.queryByRole('button', { name: /empty case detail/ })).not.toBeInTheDocument()
  })

  it('folds a list of more than three empty case details and unfolds it on a press', async () => {
    const four = ['court', 'bench', 'date', 'place']
    const gate = gateOf([item('details_missing', 'warn', four)])
    render(<ExportChecks gate={gate} gateText={gateText} />)
    expect(screen.queryByRole('list', { name: 'Case details still to fill in' })).not.toBeInTheDocument()
    const fold = screen.getByRole('button', { name: 'Show 4 empty case detail fields' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(fold)
    expect(fold).toHaveAttribute('aria-expanded', 'true')
    const list = screen.getByRole('list', { name: 'Case details still to fill in' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(four)
    await userEvent.click(fold)
    expect(screen.queryByRole('list', { name: 'Case details still to fill in' })).not.toBeInTheDocument()
  })

  it('writes the fold count in Hindi with no English left', () => {
    const gate = gateOf([item('details_missing', 'warn', ['court', 'bench', 'date', 'place'])])
    const { container } = renderHindi(<ExportChecks gate={gate} gateText={gateText} />)
    expect(screen.getByRole('button',
      { name: words('design_x.export.details_fold_many', 'hi', { count: '4' }) })).toBeInTheDocument()
    expect(container.textContent ?? '').not.toContain('empty case detail')
  })
})

describe('the sections to open for a missing basis', () => {
  const SECTIONS = ['Facts', 'Application for stay', 'Affidavit in support']
  it('shows the section titles in English, never a paragraph id', () => {
    const gate = gateOf([item('sworn_basis', 'block', SECTIONS)])
    render(<ExportChecks gate={gate} gateText={gateText} />)
    const list = screen.getByRole('list', { name: 'Sections to open and choose a basis in' })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(SECTIONS)
  })
  it('shows the same section titles in Hindi, none left in English', () => {
    const gate = gateOf([item('sworn_basis', 'block', SECTIONS)])
    renderHindi(<ExportChecks gate={gate} gateText={gateText} />)
    const list = screen.getByRole('list', { name: words('export_panel.places.sworn_basis', 'hi') })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      words('sections.title.facts', 'hi'),
      words('sections.title.application_for_stay', 'hi'),
      words('sections.title.affidavit_in_support', 'hi'),
    ])
    expect(within(list).queryByText('Facts')).not.toBeInTheDocument()
  })
})

describe('the places where a placeholder is still in the text', () => {
  const lines = (): readonly string[] => {
    const at = '2099-01-01T00:00:00Z'
    const text = 'Zorvan says [citation removed] and { court } here.'
    const matter: MatterBodyV1 = {
      kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
      questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null, revisions: [
        { rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'f-1', text, factIds: [], basis: null }] }] } },
    }
    const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up', revision: 1 } as CourtTemplateV1
    const gate = exportGate({ matter, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [] })
    return gate.items.find((one) => one.id === 'placeholder_left')?.detail ?? []
  }

  it('says what to do in Hindi on a Hindi screen, keeping the place the check names', () => {
    const detail = lines()
    expect(detail).toHaveLength(2)
    renderHindi(<ExportChecks gate={gateOf([item('placeholder_left', 'block', detail)])} gateText={gateText} />)
    const list = screen.getByRole('list', { name: words('export_panel.places.placeholder_left', 'hi') })
    const shown = within(list).getAllByRole('listitem').map((row) => row.textContent ?? '')
    const prefix = `${words('export_panel.place.paragraph', 'hi',
      { section: words('sections.title.facts', 'hi'), n: '1' })}: `
    for (const row of shown) {
      expect(row.startsWith(prefix)).toBe(true)
      expect(row.slice(prefix.length)).not.toMatch(/[A-Za-z]/)
    }
    expect(shown[0]).not.toContain('Facts, paragraph 1')
    expect(new Set(shown).size).toBe(2)
  })

  it('reads in English exactly as the check reports it', () => {
    const detail = lines()
    render(<ExportChecks gate={gateOf([item('placeholder_left', 'block', detail)])} gateText={gateText} />)
    const list = screen.getByRole('list', { name: words('export_panel.places.placeholder_left', 'en') })
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual(detail)
  })
})

describe('the place words of a check line in Hindi and English', () => {
  it.each(['court_fee', 'valuation', 'other_proceedings', 'maintainability'])(
    'names the appeal particular %s in Hindi through the field catalogue', (row) => {
      expect(shownLabel('hi', hi, `Appeal particulars, ${row}`)).toBe(hi('export_panel.place.appeal_particulars',
        { row: hi(`doctype.field.${row}`) }))
      expect(shownLabel('hi', hi, `Appeal particulars, ${row}`)).not.toMatch(/[A-Za-z]/)
      expect(shownLabel('en', en, `Appeal particulars, ${row}`)).toBe(`Appeal particulars, ${row}`)
    })

  it.each([['reply', 'export_panel.place.section_reply'], ['index', 'export_panel.place.section_index']])(
    'names the section heading of %s in Hindi and keeps English word for word', (section, key) => {
      expect(shownLabel('hi', hi, `Section heading, ${section}`)).toBe(hi('export_panel.place.section_heading',
        { section: hi(key) }))
      expect(shownLabel('hi', hi, `Section heading, ${section}`)).not.toMatch(/[A-Za-z]/)
      expect(shownLabel('en', en, `Section heading, ${section}`)).toBe(`Section heading, ${section}`)
    })

  it.each([['reply', 'export_panel.place.section_reply'], ['index', 'export_panel.place.section_index']])(
    'names the section heading of %s inside the placeholder line too', (section, key) => {
      const line = `Section heading, ${section}: a placeholder is still in the text here. Write the words out, or remove it.`
      expect(shownLabel('hi', hi, line)).toBe(hi('export_panel.detail.marker_left',
        { place: hi('export_panel.place.section_heading', { section: hi(key) }) }))
      expect(shownLabel('hi', hi, line)).not.toMatch(/[A-Za-z]/)
      expect(shownLabel('en', en, line)).toBe(line)
    })
})

describe('the count of broken paragraph references', () => {
  const lines = (count: number): readonly string[] => {
    const at = '2099-01-01T00:00:00Z'
    const text = Array.from({ length: count }, (_, n) => `See {{para:gone-${String(n)}}}.`).join(' ')
    const matter: MatterBodyV1 = {
      kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
      stay: { sought: false, interimRelief: '' }, parties: [], facts: [], chronology: [], annexures: [], interview: [],
      questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [],
      sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1, staleBecause: null, revisions: [
        { rev: 1, createdAt: at, instruction: null, model: null, promptVersion: null,
          paragraphs: [{ id: 'f-1', text, factIds: [], basis: null }] }] } },
    }
    const template = { kind: 'court-template', version: 1, id: 'made-up', name: 'Made-up', revision: 1 } as CourtTemplateV1
    const gate = exportGate({ matter, template, unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
      annexures: { items: [], complete: true }, importPending: false, defects: [] })
    return gate.items.find((one) => one.id === 'refs_missing')?.detail ?? []
  }

  it.each([[1, 'export_panel.detail.references_one'], [2, 'export_panel.detail.references_many']])(
    'reads %i broken reference in Hindi with the section named in Hindi', (count, key) => {
      const detail = lines(count)
      expect(detail).toEqual([`Facts: ${String(count)} ${count === 1 ? 'reference' : 'references'}`])
      renderHindi(<ExportChecks gate={gateOf([item('refs_missing', 'block', detail)])} gateText={gateText} />)
      const list = screen.getByRole('list', { name: words('export_panel.places.refs_missing', 'hi') })
      expect(within(list).getByRole('listitem').textContent).toBe(
        words(key, 'hi', { section: words('sections.title.facts', 'hi'), count: String(count) }))
      expect(within(list).getByRole('listitem').textContent).not.toMatch(/[A-Za-z]/)
    })
})
