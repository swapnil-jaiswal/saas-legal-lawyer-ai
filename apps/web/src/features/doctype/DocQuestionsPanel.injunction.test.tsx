// The injunction application's pre-filled provision shows in its question box, an edited or cleared saved answer is
// never overwritten, and the ex parte reminder is shown for the advocate in both languages.
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { definitionFor } from '@arzi/core/buildDocument'
import { INJUNCTION_FILED_UNDER_DEFAULT } from '@arzi/core/doctypes/applications'
import { translate } from '@arzi/core/i18n'
import { UiLangProvider } from '../../i18n/language'
import { DocQuestionsPanel } from './DocQuestionsPanel'

const definition = definitionFor('injunction_application')!
const LABEL = 'Filed under (section, order or rule, and the Act)'
const noop = (): void => undefined

describe('the injunction application questions', () => {
  it('shows the pre-filled provision in the box and calls back with an edit', () => {
    const onChange = vi.fn()
    render(<DocQuestionsPanel definition={definition} answers={{}} onChange={onChange} />)
    const box = screen.getByLabelText(LABEL)
    expect(box).toHaveValue(INJUNCTION_FILED_UNDER_DEFAULT)
    fireEvent.change(box, { target: { value: 'Invented edited provision' } })
    expect(onChange).toHaveBeenCalledWith('filed_under', 'Invented edited provision')
  })

  it('keeps a saved edit and a cleared answer instead of putting the default back', () => {
    const { unmount } = render(<DocQuestionsPanel definition={definition}
      answers={{ filed_under: 'Invented saved provision' }} onChange={noop} />)
    expect(screen.getByLabelText(LABEL)).toHaveValue('Invented saved provision')
    unmount()
    render(<DocQuestionsPanel definition={definition} answers={{ filed_under: '' }} onChange={noop} />)
    expect(screen.getByLabelText(LABEL)).toHaveValue('')
  })

  it('asks the ex parte question as yes and no and shows the Rule 3 reminder', () => {
    render(<DocQuestionsPanel definition={definition} answers={{}} onChange={noop} />)
    expect(screen.getByText('Is an ex parte ad interim order sought?')).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Yes' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'No' })).toBeTruthy()
    expect(screen.getByRole('note').textContent).toContain('proviso to Rule 3')
  })

  it('shows the reminder in Hindi on a Hindi screen', () => {
    render(<UiLangProvider value="hi"><DocQuestionsPanel definition={definition} answers={{}} onChange={noop} /></UiLangProvider>)
    expect(screen.getByRole('note').textContent).toBe(
      translate('hi', 'doctype.guidance.injunction_application.ex_parte_ad_interim'))
  })
})
