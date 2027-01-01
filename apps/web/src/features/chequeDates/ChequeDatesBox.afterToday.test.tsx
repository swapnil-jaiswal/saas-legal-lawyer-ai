// Fault: a cheque date that must not lie in the future (the notice received, presentation, return memo, bank's
// information) showed no line saying why the later dates are not worked out yet.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import { chequeDates } from '@arzi/core/cheque/rules'
import type { T } from '../../contractNext'
import { ChequeDatesBox } from './ChequeDatesBox'

afterEach(cleanup)
const en: T = (key, params) => translate('en', key, params)
const hi: T = (key, params) => translate('hi', key, params)
const TODAY = '2026-12-23'
const renderBox = (values: Record<string, string>, lang: 'en' | 'hi' = 'en') => render(<ChequeDatesBox
  t={lang === 'en' ? en : hi} lang={lang} values={values} today={TODAY} stamp="2026-12-23T08:00:00Z" draftId="d1"
  rules={chequeDates} onChange={vi.fn()} />)

describe('a day that must not lie after today says so, and why the later dates are not worked out', () => {
  const base = { bank_information_date: '2026-10-12', notice_date: '2026-10-20' }

  it('says it for the day the notice was received, in English', () => {
    renderBox({ ...base, notice_received_date: '2026-12-24' })
    const line = screen.getByText(en('cheque.problem.after_today', { field: en('cheque.field.notice_received_date') }))
    expect(line).toBeInTheDocument()
    expect(line.textContent).toContain('after today')
    expect(line.textContent).toMatch(/later dates/i)
  })

  it('says it for the day the notice was received, in Hindi', () => {
    renderBox({ ...base, notice_received_date: '2026-12-24' }, 'hi')
    const line = screen.getByText(hi('cheque.problem.after_today', { field: hi('cheque.field.notice_received_date') }))
    expect(line.textContent).toContain('आज के बाद')
    expect(line.textContent).toContain('आगे की तिथियाँ')
    expect(line.textContent).not.toContain('later dates')
  })

  it('says the same for the presentation, return memo and bank information days', () => {
    const cases: readonly [string, Record<string, string>][] = [
      ['cheque_date', { presentation_date: '2026-12-24' }],
      ['cheque_date', { return_memo_date: '2026-12-24' }],
      ['cheque_date', { bank_information_date: '2026-12-24' }],
    ]
    for (const [, values] of cases) {
      const view = renderBox({ cheque_date: '2026-10-01', notice_date: '2026-10-20', ...values })
      const line = view.container.querySelector('.cheque__problem')
      expect(line?.textContent).toContain('after today')
      expect(line?.textContent).toMatch(/later dates/i)
      view.unmount()
    }
  })

  it('says nothing of it when the received day is today', () => {
    renderBox({ ...base, notice_received_date: TODAY })
    expect(screen.queryByText(/after today/i)).toBeNull()
    expect(screen.queryByText(/later dates/i)).toBeNull()
  })
})
