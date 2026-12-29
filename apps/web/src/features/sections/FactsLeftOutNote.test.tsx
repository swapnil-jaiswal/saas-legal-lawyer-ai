// Facts the request leaves out are said in one sentence, with a link to them, on What will be sent and on Draft.
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UiLangProvider } from '../../i18n/language'
import { FactsLeftOutNote } from './FactsLeftOutNote'

afterEach(cleanup)

describe('facts not confirmed and left out', () => {
  it('says how many are left out and links to them', async () => {
    const onOpenFacts = vi.fn()
    render(<FactsLeftOutNote count={2} onOpenFacts={onOpenFacts} />)
    expect(screen.getByText(/2 facts are not confirmed and are left out/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Review the 2 facts' }))
    expect(onOpenFacts).toHaveBeenCalledTimes(1)
  })

  it('says one fact in the singular', () => {
    render(<FactsLeftOutNote count={1} onOpenFacts={vi.fn()} />)
    expect(screen.getByText(/1 fact is not confirmed and is left out/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Review the fact' })).toBeInTheDocument()
  })

  it('says nothing when there are none', () => {
    const { container } = render(<FactsLeftOutNote count={0} onOpenFacts={vi.fn()} />)
    expect(container.textContent).toBe('')
  })

  it('reads in Hindi', () => {
    render(<UiLangProvider value="hi"><FactsLeftOutNote count={2} onOpenFacts={vi.fn()} /></UiLangProvider>)
    expect(screen.getByText(/2 तथ्य पुष्ट नहीं हैं/)).toBeInTheDocument()
  })
})
