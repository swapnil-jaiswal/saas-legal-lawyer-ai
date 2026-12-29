// The court choice on screen for a suit's paper: the four civil courts in a list, a court number box beside it, and
// the Hindi court names on a Hindi screen. Invented data only.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { definitionFor } from '@arzi/core/buildDocument'
import { formatSuitCourtAnswer } from '@arzi/core/civilCourts'
import { UiLangProvider } from '../../i18n/language'
import { DocQuestionsPanel } from './DocQuestionsPanel'

const definition = definitionFor('injunction_application')!
const noop = (): void => undefined

describe('the court choice of an injunction application', () => {
  it('offers the four civil courts and the court number, in English', () => {
    const onChange = vi.fn()
    render(<DocQuestionsPanel definition={definition} answers={{ court: formatSuitCourtAnswer('District Judge', '') }}
      onChange={onChange} />)
    const select = screen.getByLabelText('Court') as HTMLSelectElement
    expect(select.value).toBe('District Judge')
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual([
      'Choose a court', 'Civil Judge (Senior Division)', 'Civil Judge (Junior Division)',
      'Additional District Judge', 'District Judge',
    ])
    const number = screen.getByLabelText('Court number') as HTMLInputElement
    expect(number.value).toBe('')
    fireEvent.change(select, { target: { value: 'Additional District Judge' } })
    expect(onChange).toHaveBeenCalledWith('court', formatSuitCourtAnswer('Additional District Judge', ''))
    fireEvent.change(number, { target: { value: '3' } })
    expect(onChange).toHaveBeenCalledWith('court', formatSuitCourtAnswer('District Judge', '3'))
  })

  it('shows the Hindi court names on a Hindi screen and a saved court number', () => {
    render(
      <UiLangProvider value="hi">
        <DocQuestionsPanel definition={definition}
          answers={{ court: formatSuitCourtAnswer('Civil Judge (Junior Division)', '4') }} onChange={noop} />
      </UiLangProvider>,
    )
    const select = screen.getByLabelText('न्यायालय (Court)') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.textContent)).toContain('सिविल जज (जूनियर डिवीजन)')
    expect((screen.getByLabelText('कोर्ट नंबर') as HTMLInputElement).value).toBe('4')
  })

  it('matches a plain legacy court name to its own option once and enables the court number', () => {
    render(<DocQuestionsPanel definition={definition} answers={{ court: 'District Judge' }} onChange={noop} />)
    const select = screen.getByLabelText('Court') as HTMLSelectElement
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual([
      'Choose a court', 'Civil Judge (Senior Division)', 'Civil Judge (Junior Division)',
      'Additional District Judge', 'District Judge',
    ])
    expect(select.value).toBe('District Judge')
    expect((screen.getByLabelText('Court number') as HTMLInputElement).disabled).toBe(false)
    expect(screen.queryByText('Choose a court to add a court number')).toBeNull()
  })

  it('keeps a court line typed before this choice as it was', () => {
    const typed = 'In the Court of the Civil Judge (Senior Division), Lucknow'
    render(<DocQuestionsPanel definition={definition} answers={{ court: typed }} onChange={noop} />)
    expect((screen.getByLabelText('Court') as HTMLSelectElement).value).toBe(typed)
  })

  it('disables the Court number box with a reason while a typed legacy line is selected', () => {
    const onChange = vi.fn()
    const typed = 'In the Court of the Civil Judge (Senior Division), Lucknow'
    render(<DocQuestionsPanel definition={definition} answers={{ court: typed }} onChange={onChange} />)
    const number = screen.getByLabelText('Court number') as HTMLInputElement
    expect(number.disabled).toBe(true)
    fireEvent.change(number, { target: { value: '3' } })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByText('Choose a court to add a court number')).toBeTruthy()
  })
})
