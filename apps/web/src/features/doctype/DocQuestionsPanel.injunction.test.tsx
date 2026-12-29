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
    // The Filed under hint and the Rule 3 reminder are both shown as notes beside their questions.
    expect(screen.getAllByRole('note').some((note) => note.textContent?.includes('proviso to Rule 3'))).toBe(true)
  })

  it('shows the Section 151 hint under the Filed under box in English and Hindi', () => {
    const hint = 'Section 151 is optional; it asks the court to use its inherent power.'
    const { unmount } = render(<DocQuestionsPanel definition={definition} answers={{}} onChange={noop} />)
    const box = screen.getByLabelText(LABEL)
    const field = box.closest('div') as HTMLElement
    expect(field.textContent).toContain(hint)
    unmount()
    render(<UiLangProvider value="hi"><DocQuestionsPanel definition={definition} answers={{}} onChange={noop} /></UiLangProvider>)
    const hindi = translate('hi', 'doctype.guidance.injunction_application.filed_under')
    expect(hindi).toMatch(/[\u0900-\u097F]/)
    const hindiBox = screen.getByLabelText(translate('hi', 'doctype.question.filed_under'))
    expect((hindiBox.closest('div') as HTMLElement).textContent).toContain(hindi)
  })

  it('shows the reminder in Hindi on a Hindi screen', () => {
    render(<UiLangProvider value="hi"><DocQuestionsPanel definition={definition} answers={{}} onChange={noop} /></UiLangProvider>)
    expect(screen.getAllByRole('note').some((note) =>
      note.textContent === translate('hi', 'doctype.guidance.injunction_application.ex_parte_ad_interim'))).toBe(true)
  })

  it('asks for the reasons for not giving notice beside a Yes answer in both languages', () => {
    const onChange = vi.fn()
    const label = 'Reasons for not giving notice before seeking an ex parte order'
    const { unmount } = render(<DocQuestionsPanel definition={definition}
      answers={{ ex_parte_ad_interim: true }} onChange={onChange} />)
    const box = screen.getByLabelText(label)
    fireEvent.change(box, { target: { value: 'Invented reasons.' } })
    expect(onChange).toHaveBeenCalledWith('ex_parte_reasons', 'Invented reasons.')
    unmount()
    render(<UiLangProvider value="hi"><DocQuestionsPanel definition={definition}
      answers={{ ex_parte_ad_interim: true }} onChange={noop} /></UiLangProvider>)
    expect(screen.getByLabelText(translate('hi', 'doctype.question.ex_parte_reasons'))).toBeTruthy()
  })

  it('hides the reasons box when no ex parte order is sought', () => {
    render(<DocQuestionsPanel definition={definition} answers={{ ex_parte_ad_interim: false }} onChange={noop} />)
    expect(screen.queryByLabelText('Reasons for not giving notice before seeking an ex parte order')).toBeNull()
  })

  it('asks for the court and suit number as two required questions', () => {
    render(<DocQuestionsPanel definition={definition} answers={{}} onChange={noop} />)
    expect(screen.getByLabelText('Court')).toBeTruthy()
    expect(screen.getByLabelText('Suit number and date of filing')).toBeTruthy()
    expect(screen.queryByLabelText('Which suit is pending? (court, suit number and the date it was filed)')).toBeNull()
  })
})
