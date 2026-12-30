// The court choice on screen for a suit's paper: the four civil courts in a list, a court number box beside it, and
// the Hindi court names on a Hindi screen. Invented data only.
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { definitionFor } from '@arzi/core/buildDocument'
import { formatSuitCourtAnswer } from '@arzi/core/civilCourts'
import { UiLangProvider } from '../../i18n/language'
import { DocQuestionsPanel } from './DocQuestionsPanel'

const definition = definitionFor('injunction_application')!
const noop = (): void => undefined

const Harness = ({ initial, onAnswer }: {
  initial?: Record<string, string>
  onAnswer?: (answers: Record<string, string>) => void
}) => {
  const [answers, setAnswers] = useState<Record<string, string>>(initial ?? {})
  return (
    <DocQuestionsPanel
      definition={definition}
      answers={answers}
      onChange={(key, value) => {
        const next = { ...answers, [key]: typeof value === 'string' ? value : '' }
        setAnswers(next)
        onAnswer?.(next)
      }}
    />
  )
}

describe('the court choice of an injunction application', () => {
  it('offers the civil courts, the other court line and the court number, in English', () => {
    const onChange = vi.fn()
    render(<DocQuestionsPanel definition={definition} answers={{ court: formatSuitCourtAnswer('District Judge', '') }}
      onChange={onChange} />)
    const select = screen.getByLabelText('Court') as HTMLSelectElement
    expect(select.value).toBe('District Judge')
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual([
      'Choose a court', 'Civil Judge (Senior Division)', 'Civil Judge (Junior Division)',
      'Additional District Judge', 'District Judge', 'Judge, Small Causes Court', 'Family Court',
      'Other court, as typed',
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
      'Additional District Judge', 'District Judge', 'Judge, Small Causes Court', 'Family Court',
      'Other court, as typed',
    ])
    expect(select.value).toBe('District Judge')
    expect((screen.getByLabelText('Court number') as HTMLInputElement).disabled).toBe(false)
    expect(screen.queryByText('Choose a court to add a court number')).toBeNull()
  })

  it('keeps a court line typed before this choice as it was and editable in its own box', () => {
    const onChange = vi.fn()
    const typed = 'In the Court of the Civil Judge (Senior Division), Lucknow'
    render(<DocQuestionsPanel definition={definition} answers={{ court: typed }} onChange={onChange} />)
    const select = screen.getByLabelText('Court') as HTMLSelectElement
    expect(select.selectedOptions[0]?.textContent).toBe('Other court, as typed')
    const other = screen.getByLabelText('Other court, as typed') as HTMLInputElement
    expect(other.value).toBe(typed)
    fireEvent.change(other, { target: { value: 'In the Court of the District Judge, Sampurnagar' } })
    expect(onChange).toHaveBeenCalledWith('court', 'In the Court of the District Judge, Sampurnagar')
  })

  it('opens the typed court line when Other court, as typed is chosen', () => {
    const onChange = vi.fn()
    render(<DocQuestionsPanel definition={definition} answers={{}} onChange={onChange} />)
    const select = screen.getByLabelText('Court') as HTMLSelectElement
    fireEvent.change(select, { target: { value: '__other__' } })
    const other = screen.getByLabelText('Other court, as typed') as HTMLInputElement
    fireEvent.change(other, { target: { value: 'Invented typed court line' } })
    expect(onChange).toHaveBeenLastCalledWith('court', 'Invented typed court line')
  })

  it('keeps a place or district beside a chosen court and a saved court number', () => {
    const onChange = vi.fn()
    const saved = formatSuitCourtAnswer('District Judge', '3', 'Sampurnagar')
    render(<DocQuestionsPanel definition={definition} answers={{ court: saved }} onChange={onChange} />)
    const place = screen.getByLabelText('Place or district') as HTMLInputElement
    expect(place.value).toBe('Sampurnagar')
    fireEvent.change(place, { target: { value: 'Zentapur' } })
    expect(onChange).toHaveBeenCalledWith('court', formatSuitCourtAnswer('District Judge', '3', 'Zentapur'))
  })

  it('shows the new court choices in Hindi as well', () => {
    render(
      <UiLangProvider value="hi">
        <DocQuestionsPanel definition={definition} answers={{}} onChange={noop} />
      </UiLangProvider>,
    )
    const select = screen.getByLabelText('न्यायालय (Court)') as HTMLSelectElement
    const words = Array.from(select.options).map((option) => option.textContent)
    expect(words).toContain('जज, लघुवाद न्यायालय')
    expect(words).toContain('परिवार न्यायालय')
    expect(words).toContain('अन्य न्यायालय, जैसा लिखा हो')
    expect(screen.getByLabelText('स्थान या ज़िला')).toBeTruthy()
  })

  it('keeps the spaces typed key by key in the place or district and the court number', async () => {
    const user = userEvent.setup()
    let latest: Record<string, string> = {}
    render(<Harness initial={{ court: formatSuitCourtAnswer('District Judge', '') }}
      onAnswer={(answers) => { latest = answers }} />)
    const number = screen.getByLabelText('Court number') as HTMLInputElement
    const place = screen.getByLabelText('Place or district') as HTMLInputElement
    await user.type(number, '3 A')
    await user.type(place, 'Sant Kabir Nagar')
    expect(place.value).toBe('Sant Kabir Nagar')
    expect(number.value).toBe('3 A')
    expect(latest.court).toBe(formatSuitCourtAnswer('District Judge', '3 A', 'Sant Kabir Nagar'))
    expect(latest.court).toBe('suit-court:district_judge|3 A|Sant Kabir Nagar')
  })

  it('keeps the spaces typed key by key in the place or district on a Hindi screen', async () => {
    const user = userEvent.setup()
    let latest: Record<string, string> = {}
    render(
      <UiLangProvider value="hi">
        <Harness initial={{ court: formatSuitCourtAnswer('District Judge', '') }}
          onAnswer={(answers) => { latest = answers }} />
      </UiLangProvider>,
    )
    const place = screen.getByLabelText('स्थान या ज़िला') as HTMLInputElement
    await user.type(place, 'संत कबीर नगर')
    expect(place.value).toBe('संत कबीर नगर')
    expect(latest.court).toBe(formatSuitCourtAnswer('District Judge', '', 'संत कबीर नगर'))
    expect(latest.court).toBe('suit-court:district_judge||संत कबीर नगर')
  })

  it('keeps the typed court box open when a saved typed court line is cleared', async () => {
    const user = userEvent.setup()
    const typed = 'In the Court of the Civil Judge (Senior Division), Lucknow'
    render(<Harness initial={{ court: typed }} />)
    const other = screen.getByLabelText('Other court, as typed') as HTMLInputElement
    expect(other.value).toBe(typed)
    await user.clear(other)
    expect(screen.getByLabelText('Other court, as typed')).toBeTruthy()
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
