// On adding a judgment the panel says that only marked passages are used.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UiLangProvider } from '../../i18n/language'
import type { AuthoritiesPanelProps, CallResult } from '../../contract'
import type { IkSearchResponse } from '@arzi/core/api'
import { AuthoritiesPanel } from './AuthoritiesPanel'

const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' }
const hit = { docId: '1234', title: 'Quillfeather v. State', court: 'Test High Court', date: '2020-01-01',
  citation: null, snippet: 'about transfer' }
const okSearch = (): CallResult<IkSearchResponse> => ({ ok: true, data: { attribution, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [hit] } })
const LINE = 'Only passages you mark are used. Select the words, then press Mark passage.'

function setup(over: Partial<AuthoritiesPanelProps> = {}, lang: 'en' | 'hi' = 'en') {
  const props: AuthoritiesPanelProps = { entries: [], attribution: null, onSearch: vi.fn(async () => okSearch()),
    onAddHit: vi.fn(async () => {}), onAddLink: vi.fn(async () => ({ ok: true, message: '' })),
    onRemove: vi.fn(), onOpen: vi.fn(), ...over }
  render(<UiLangProvider value={lang}><AuthoritiesPanel {...props} /></UiLangProvider>)
  return props
}

describe('AuthoritiesPanel: adding a judgment says only marked passages are used', () => {
  it('shows the line after adding a search hit', async () => {
    setup()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: 'transfer' } })
    await userEvent.click(screen.getByRole('button', { name: 'Search' }))
    const results = await screen.findByRole('list', { name: 'Search results' })
    expect(screen.queryByText(LINE)).not.toBeInTheDocument()
    await userEvent.click(within(results).getByRole('button', { name: 'Add' }))
    expect(await screen.findByText(LINE)).toBeInTheDocument()
  })

  it('shows the line after adding a judgment by link', async () => {
    setup()
    fireEvent.change(screen.getByRole('textbox', { name: 'Indian Kanoon link' }),
      { target: { value: 'https://indiankanoon.org/doc/1234/' } })
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }))
    expect(await screen.findByText(LINE)).toBeInTheDocument()
  })

  it('says the line in Hindi after adding a judgment by link', async () => {
    setup({}, 'hi')
    fireEvent.change(screen.getByRole('textbox', { name: 'इंडियन कानून लिंक' }),
      { target: { value: 'https://indiankanoon.org/doc/1234/' } })
    await userEvent.click(screen.getByRole('button', { name: 'लिंक जोड़ें' }))
    expect(await screen.findByText(
      'केवल आपके चिह्नित अंश ही उपयोग होते हैं। शब्द चुनें, फिर "अंश चिह्नित करें" दबाएँ।')).toBeInTheDocument()
  })
})
