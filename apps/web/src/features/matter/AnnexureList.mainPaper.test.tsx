// The main part on the Filed with select of the annexure list: Main petition for a petition, the draft's own paper
// for a notice. English and Hindi, every word from the catalogues.
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import type { Annexure } from '@arzi/core/matter'
import type { CourtTemplate } from '@arzi/core/template'
import { AnnexureList } from './AnnexureList'
import { renderHindi } from '../../i18n/testing'

const template: CourtTemplate = { id: 'test-only', defaultPaperSize: 'A4',
  annexure: { pattern: 'Exhibit Q-{n}', style: 'arabic' }, numbering: {} };
const a1: Annexure = { id: 'a1', label: 'Exhibit Q-1', description: 'Invented receipt', date: null, attached: true, scanned: false };

type Lang = 'en' | 'hi'

const options = (lang: Lang, docType?: string): string[] => {
  const view = lang === 'hi'
    ? renderHindi(<AnnexureList annexures={[a1]} onChange={vi.fn()} template={template} docType={docType} />)
    : render(<AnnexureList annexures={[a1]} onChange={vi.fn()} template={template} docType={docType} />)
  const box = within(screen.getAllByRole('listitem')[0]!).getByRole('combobox') as HTMLSelectElement
  const names = Array.from(box.options).map((option) => option.textContent ?? '')
  view.unmount()
  return names
}

describe('the main part of the annexure list is named for its paper', () => {
  it.each(['en', 'hi'] as const)('%s: a petition keeps Main petition', (lang) => {
    expect(options(lang, 'petition')[0]).toBe(translate(lang, 'annexures.list.main_petition'))
  })

  it.each(['en', 'hi'] as const)('%s: the main part of a notice is named by its document title', (lang) => {
    const names = options(lang, 'notice_ni_138')
    expect(names[0]).toBe(translate(lang, 'doctype.title.notice_ni_138'))
    expect(names[0]).not.toBe(translate(lang, 'annexures.list.main_petition'))
  })

  it.each(['en', 'hi'] as const)('%s: the main part of an appeal is named by its document title', (lang) => {
    const names = options(lang, 'first_appeal')
    expect(names[0]).toBe(translate(lang, 'doctype.title.first_appeal'))
    expect(names[0]).not.toBe(translate(lang, 'annexures.list.main_petition'))
  })
})
