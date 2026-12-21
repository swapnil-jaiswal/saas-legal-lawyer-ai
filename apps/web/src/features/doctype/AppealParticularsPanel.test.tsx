// The appeal particulars panel: every typed particular of an appeal, with its label in the interface language and
// required fields marked. A type that is not an appeal shows no panel.
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { APPEAL_DEFINITIONS } from '@arzi/core/doctypes/appeals'
import { translate } from '@arzi/core/i18n'
import { UiLangProvider } from '../../i18n/language'
import { englishLeft } from '../../i18n/testing'
import { AppealParticularsPanel } from './AppealParticularsPanel'
import { appealFieldName } from './docTypeName'

const hi = (key: string): string => translate('hi', key)
const en = (key: string): string => translate('en', key)
const DEVANAGARI = /[\u0900-\u097F]/

describe('AppealParticularsPanel', () => {
  it('shows every appeal field with its label, marking the required court fee', () => {
    const onChange = vi.fn()
    render(<AppealParticularsPanel definitionId="first_appeal" values={{}} onChange={onChange} />)
    expect(screen.getByRole('heading', { name: 'Appeal particulars' })).toBeTruthy()
    const fee = screen.getByLabelText(/Court fee paid on the memo of appeal/)
    expect(fee).toHaveAttribute('required')
    expect(screen.getByLabelText(/Valuation of the appeal/)).not.toHaveAttribute('required')
    expect(screen.getByLabelText(/Declaration about other proceedings/)).not.toHaveAttribute('required')
    expect(screen.getByLabelText(/Maintainability of the appeal/)).not.toHaveAttribute('required')
    expect(screen.getAllByText('Required')).toHaveLength(1)

    fireEvent.change(fee, { target: { value: 'Rs 5,000' } })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('court_fee', 'Rs 5,000')
  })

  it('shows the saved values, including a value left undefined for an old draft', () => {
    const { rerender } = render(
      <AppealParticularsPanel definitionId="second_appeal" values={undefined} onChange={() => undefined} />,
    )
    expect(screen.getByLabelText(/Court fee paid on the memo of appeal/)).toHaveValue('')
    rerender(
      <AppealParticularsPanel definitionId="second_appeal"
        values={{ court_fee: 'Rs 5,000', maintainability: 'Invented ground stated' }} onChange={() => undefined} />,
    )
    expect(screen.getByLabelText(/Court fee paid on the memo of appeal/)).toHaveValue('Rs 5,000')
    expect(screen.getByLabelText(/Maintainability of the appeal/)).toHaveValue('Invented ground stated')
    expect(screen.getByLabelText(/Valuation of the appeal/)).toHaveValue('')
  })

  it('keeps the spaces the advocate types into the court fee box, keystroke by keystroke', async () => {
    const user = userEvent.setup()
    const Controlled = () => {
      const [values, setValues] = useState<Record<string, string>>({})
      return (
        <AppealParticularsPanel definitionId="first_appeal" values={values}
          onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))} />
      )
    }
    render(<Controlled />)
    const fee = screen.getByLabelText(/Court fee paid on the memo of appeal/)
    await user.type(fee, 'Rs 500 paid')
    expect(fee).toHaveValue('Rs 500 paid')
    await user.type(fee, ' ')
    expect(fee).toHaveValue('Rs 500 paid ')
  })

  it('shows no panel for a document type that is not an appeal', () => {
    const { container } = render(
      <AppealParticularsPanel definitionId="petition" values={{}} onChange={() => undefined} />,
    )
    expect(container.innerHTML).toBe('')
  })

  it('names every appeal field and the panel in both languages, the English being the definition label', () => {
    for (const definition of APPEAL_DEFINITIONS) {
      for (const field of definition.fields) {
        const key = `doctype.appeal_field.${field.key}`
        expect(translate('en', key), key).toBe(field.label)
        expect(hi(key), key).toMatch(DEVANAGARI)
      }
    }
    expect(en('doctype.appeal_particulars.heading')).toBe('Appeal particulars')
    expect(hi('doctype.appeal_particulars.heading')).toMatch(DEVANAGARI)
    expect(hi('doctype.appeal_particulars.required')).toMatch(DEVANAGARI)
  })

  it('reads the labels in Hindi on a Hindi screen with no English left behind', () => {
    const { container } = render(
      <UiLangProvider value="hi">
        <AppealParticularsPanel definitionId="first_appeal" values={{}} onChange={() => undefined} />
      </UiLangProvider>,
    )
    const allowed = [
      hi('doctype.appeal_particulars.heading'), hi('doctype.appeal_particulars.required'),
      ...APPEAL_DEFINITIONS[0]!.fields.map((field) => hi(`doctype.appeal_field.${field.key}`)),
    ]
    expect(englishLeft(container, allowed)).toEqual([])
    expect(screen.getByLabelText(new RegExp(hi('doctype.appeal_field.court_fee').replace(/[()]/g, '\\$&')))).toBeTruthy()
    cleanup()
    expect(appealFieldName('other_field', 'Other label', hi)).toBe('Other label')
  })
})
