// On the impleadment application the affidavit's deponent field is asked as needed for the file, not as a field that
// will appear blank in Word. Invented wording only.
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { translate } from '@arzi/core/i18n'
import { renderHindi } from '../../i18n/testing'
import { CaseDetails } from './CaseDetails'

describe('the impleadment application case details groups', () => {
  it('asks for the deponent under Needed for the file in English', () => {
    render(<CaseDetails details={{}} onChange={() => undefined} docType="other_party_application" />)
    const needed = screen.getByRole('group', { name: 'Needed for the file' })
    expect(within(needed).getByRole('textbox', { name: 'Deponent' })).toBeInTheDocument()
    const later = screen.getByRole('group', { name: 'Will appear blank in Word' })
    expect(within(later).queryByRole('textbox', { name: 'Deponent' })).not.toBeInTheDocument()
  })

  it('asks for the deponent under Needed for the file in Hindi', () => {
    renderHindi(<CaseDetails details={{}} onChange={() => undefined} docType="other_party_application" />)
    const needed = screen.getByRole('group', { name: translate('hi', 'stagesix_entry.needed') })
    expect(within(needed).getByRole('textbox', { name: translate('hi', 'parties.case.deponent') })).toBeInTheDocument()
  })
})
