import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { PageValues } from '@arzi/core/pageFormat'
import { PageValuesForm } from './PageValuesForm'

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const t = (key: string) => `[${key}]`
let now: PageValues = {}
const Form = () => {
  const [values, set] = useState<PageValues>({})
  now = values
  return <PageValuesForm t={t} legend="x" values={values} standard={standard} paperSize="A4"
    onChange={set} onReset={() => set({})} />
}

describe('a comma typed as the decimal mark', () => {
  it('line spacing 1,5 is saved as 1.5, not left at 1', async () => {
    render(<Form />)
    const box = screen.getByLabelText('[pages_form.line_spacing]') as HTMLInputElement
    await userEvent.type(box, '1,5')
    expect(box.value).toBe('1,5')
    expect(now.lineSpacingMultiple).toBe(1.5)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
