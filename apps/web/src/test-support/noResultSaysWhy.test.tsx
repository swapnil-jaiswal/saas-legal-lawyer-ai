// T9 no-result-says-why: every tool that can give no result names that fact and says why, in English and in
// Hindi. Tests only: no app file is changed for this piece.
import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index'
import { chequeDates } from '@arzi/core/cheque/rules'
import { noticeTimeIssue } from '@arzi/core/cheque/noticeTime'
import { dateFieldsView } from '@arzi/core/dateFields'
import { ChequeDatesBox } from '../features/chequeDates/ChequeDatesBox'
import { DateFieldsPanel } from '../features/doctype/DateFieldsPanel'
import type { T } from '../contractNext'
import { NO_RESULT_TOOLS } from './noResultTools'

const en: T = (key, params) => translate('en', key, params)
const hi: T = (key, params) => translate('hi', key, params)
const TODAY = '2026-12-23'
const STAMP = '2026-12-23T08:00:00Z'

describe('T9: the list of tools that can give no result', () => {
  it('names every tool with its file:line and asserts the list length', () => {
    expect(NO_RESULT_TOOLS).toHaveLength(26)
    expect(NO_RESULT_TOOLS.map((tool) => tool.id).sort()).toEqual([
      'annexureCheck', 'annexureWarnings', 'backup', 'calendarFile', 'caseDiary', 'chequeDates',
      'citationCheck', 'clientQuestions', 'compare', 'coverage', 'dateFields', 'dictation', 'draftSearch',
      'finalWord', 'hearingSheet', 'importDraft', 'judgmentSearch', 'marginChecks', 'numberChecks',
      'paperDates', 'pdfJoin', 'reading', 'referencePapers', 'scans', 'vakalatnama', 'weekView',
    ])
    expect(new Set(NO_RESULT_TOOLS.map((tool) => tool.id)).size).toBe(NO_RESULT_TOOLS.length)
    for (const tool of NO_RESULT_TOOLS) {
      expect(tool.at.length, tool.id).toBeGreaterThan(0)
      for (const at of tool.at) expect(at, tool.id).toMatch(/^[^:]+:\d+$/)
      expect(tool.ways.length, tool.id).toBeGreaterThan(0)
    }
  })

  it('gives every no-result way a message that says why in English and Hindi', () => {
    for (const tool of NO_RESULT_TOOLS) {
      for (const key of tool.ways) {
        const english = translate('en', key)
        const hindi = translate('hi', key)
        expect(english, `${tool.id} ${key} en`).not.toBe(key)
        expect(hindi, `${tool.id} ${key} hi`).not.toBe(key)
        expect(english.trim().length, `${tool.id} ${key} en says why`).toBeGreaterThanOrEqual(8)
        expect(hindi.trim().length, `${tool.id} ${key} hi says why`).toBeGreaterThanOrEqual(8)
        expect(hindi, `${tool.id} ${key} hi is Hindi`).toMatch(/[\u0900-\u097F]/)
        expect(hindi, `${tool.id} ${key} differs`).not.toBe(english)
        expect(english, `${tool.id} ${key} is not a bare no`).not.toMatch(/^(no|none|nothing|empty)\.?$/i)
      }
    }
  })
})

describe('T9: cheque dates gives no result for a reason', () => {
  it('empty input says which date is needed, in both languages', () => {
    const view = chequeDates({}, TODAY)
    expect(view.steps.every((step) => step.day === null)).toBe(true)
    expect(view.steps.find((step) => step.id === 'present')?.needs).toBe('cheque_date')
    expect(view.steps.find((step) => step.id === 'notice')?.needs).toBe('bank_information_date')
    expect(view.steps.find((step) => step.id === 'pay')?.needs).toBe('notice_received_date')
    for (const t of [en, hi]) {
      const message = t('cheque.needs', { field: t('cheque.field.cheque_date') })
      expect(message).toContain(t('cheque.field.cheque_date'))
    }
  })

  it('says why a future receipt date or an unreadable date gives no day, in English and Hindi', () => {
    const future = chequeDates({ notice_received_date: '2026-12-25' }, TODAY)
    expect(future.problems).toContainEqual({ key: 'notice_received_date', problem: 'after_today' })
    expect(future.hold).toBe('date_problem')
    const bad = chequeDates({ notice_received_date: '2026-02-30' }, TODAY)
    expect(bad.problems).toContainEqual({ key: 'notice_received_date', problem: 'not_a_date' })
    for (const w of ['en', 'hi'] as const) {
      for (const key of ['cheque.problem.after_today', 'cheque.problem.not_a_date', 'cheque.date_problem']) {
        const text = translate(w, key, { field: translate(w, 'cheque.field.notice_received_date') })
        expect(text).not.toBe(key)
        expect(text).toMatch(w === 'hi' ? /[\u0900-\u097F]/ : /[a-z]/i)
      }
    }
    expect(noticeTimeIssue({ notice_received_date: '2026-12-25' }, TODAY)).toEqual({
      kind: 'date_problem', problem: { key: 'notice_received_date', problem: 'after_today' },
    })
    expect(noticeTimeIssue({}, TODAY)).toEqual({ kind: 'unchecked' })
    expect(en('export_panel.verdict.cheque_unchecked')).toContain('could not be checked')
    expect(hi('export_panel.verdict.cheque_unchecked')).toMatch(/[\u0900-\u097F]/)
  })

  it('renders the empty, unreadable and future-date reasons in the box in English and Hindi', () => {
    const renderBox = (t: T, lang: 'en' | 'hi', values: Record<string, string>) => render(
      <ChequeDatesBox t={t} lang={lang} values={values} today={TODAY} stamp={STAMP} draftId="draft-1"
        rules={chequeDates} onChange={vi.fn()} />)
    renderBox(en, 'en', {})
    expect(screen.getByText(en('cheque.needs', { field: en('cheque.field.cheque_date') }))).toBeInTheDocument()
    cleanup()
    renderBox(hi, 'hi', {})
    expect(screen.getByText(hi('cheque.needs', { field: hi('cheque.field.cheque_date') }))).toBeInTheDocument()
    cleanup()
    renderBox(en, 'en', { notice_received_date: '2026-12-25' })
    expect(screen.getByText(en('cheque.problem.after_today', { field: en('cheque.field.notice_received_date') })))
      .toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(en('cheque.date_problem'))
    cleanup()
    renderBox(hi, 'hi', { notice_received_date: '2026-12-25' })
    expect(screen.getByText(hi('cheque.problem.after_today', { field: hi('cheque.field.notice_received_date') })))
      .toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(hi('cheque.date_problem'))
    cleanup()
    renderBox(en, 'en', { notice_received_date: '2026-02-30' })
    expect(screen.getByText(en('cheque.problem.not_a_date', { field: en('cheque.field.notice_received_date') })))
      .toBeInTheDocument()
  })

  it.fails('DEFECT: cheque dates with a receipt date in the future gives nothing: no coming date and no line says why', () => {
    render(
      <ChequeDatesBox t={en} lang="en" values={{ notice_received_date: '2026-12-25' }} today={TODAY} stamp={STAMP}
        draftId="draft-1" rules={chequeDates} onChange={vi.fn()} />)
    expect(screen.getByText(en('cheque.no_coming_dates'))).toBeInTheDocument()
  })
})

describe('T9: defects found while writing the table', () => {
  it('shows the cheque future-date defect uses a real key', () => {
    expect(translate('en', 'cheque.no_coming_dates')).not.toBe('cheque.no_coming_dates')
  })

  it('shows a message when judgment search is pressed with empty words', async () => {
    const { AuthoritiesPanel } = await import('../features/authorities/AuthoritiesPanel')
    const { fireEvent } = await import('@testing-library/react')
    const onSearch = vi.fn(async () => ({ ok: true as const, data: {
      attribution: { text: 'Test source', url: 'https://example.com' }, costMicroUsd: 0,
      permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [],
    } }))
    render(<AuthoritiesPanel entries={[]} attribution={null} onSearch={onSearch}
      onAddHit={vi.fn(async () => {})} onAddLink={vi.fn(async () => ({ ok: true, message: '' }))}
      onRemove={vi.fn()} onOpen={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    expect(onSearch).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/\S/)
  })
})

describe('T9: date fields and the limitation notice give a reason on every paper type', () => {
  it('empty, unreadable and future dates and the limitation notice say why on every paper type', () => {
    for (const definition of ALL_DEFINITIONS) {
      if (definition.dateFields.length === 0) continue
      const fields = definition.dateFields
      const empty = dateFieldsView(fields, {}, TODAY, definition.limitationCheck)
      expect(empty.showLimitationNotice, definition.id).toBe(definition.limitationCheck)
      for (const row of empty.rows) expect(row.status, `${definition.id} ${row.key}`).toBe('empty')
      const required = fields.filter((field) => field.required)
      if (required.length > 0) expect(empty.missingRequired, definition.id).toEqual(required.map((f) => f.key))
      const bad = dateFieldsView(fields, { [fields[0]!.key]: '2026-02-30' }, TODAY, definition.limitationCheck)
      expect(bad.rows[0]?.status, definition.id).toBe('not_a_date')
      const future = dateFieldsView(fields, { [fields[0]!.key]: '2027-01-01' }, TODAY, definition.limitationCheck)
      expect(future.rows[0]?.status, definition.id).toBe('after_today')
    }
  })

  it('renders the missing, unreadable, future and limitation reasons in English and Hindi', () => {
    const requiredFields = [{ key: 'notice_date', label: 'Date of the notice', required: true }]
    const optionalFields = [{ key: 'notice_date', label: 'Date of the notice', required: false }]
    const renderPanel = (t: T, fields: typeof requiredFields, values: Record<string, string>,
      limitationCheck: boolean) => render(
      <DateFieldsPanel t={t} view={dateFieldsView(fields, values, TODAY, limitationCheck)} onChange={vi.fn()} />)
    renderPanel(en, requiredFields, {}, true)
    expect(screen.getByText(en('date.required'))).toBeInTheDocument()
    expect(screen.getByText(en('doctype.limitation_notice'))).toBeInTheDocument()
    cleanup()
    renderPanel(hi, requiredFields, {}, true)
    expect(screen.getByText(hi('date.required'))).toBeInTheDocument()
    expect(screen.getByText(hi('doctype.limitation_notice'))).toBeInTheDocument()
    cleanup()
    renderPanel(en, optionalFields, { notice_date: '2026-02-30' }, false)
    expect(screen.getByText(en('date.not_a_date'))).toBeInTheDocument()
    cleanup()
    renderPanel(hi, optionalFields, { notice_date: '2026-02-30' }, false)
    expect(screen.getByText(hi('date.not_a_date'))).toBeInTheDocument()
    cleanup()
    renderPanel(en, optionalFields, { notice_date: '2027-01-01' }, false)
    expect(screen.getByText(en('date.after_today'))).toBeInTheDocument()
    cleanup()
    renderPanel(hi, optionalFields, { notice_date: '2027-01-01' }, false)
    expect(screen.getByText(hi('date.after_today'))).toBeInTheDocument()
  })
})
