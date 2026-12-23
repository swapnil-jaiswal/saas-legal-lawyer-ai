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
const Form = ({ start }: { start: PageValues }) => {
  const [values, set] = useState<PageValues>(start)
  now = values
  return <PageValuesForm t={t} legend="x" values={values} standard={standard} paperSize="A4"
    onChange={set} onReset={() => set({})} />
}

describe('a refused number leaves nothing of itself behind', () => {
  it('130 mm typed for the top margin does not leave 13 mm in force', async () => {
    render(<Form start={{}} />)
    const box = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
    await userEvent.type(box, '130')
    expect(box.value).toBe('130')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(now.topMm).toBeUndefined()
  })
  it('a saved margin is what stays when the new one is refused', async () => {
    render(<Form start={{ topMm: 40 }} />)
    const box = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
    await userEvent.tripleClick(box)
    await userEvent.keyboard('300')
    expect(box.value).toBe('300')
    expect(now.topMm).toBe(40)
  })
  it('a refused custom paper keeps the paper that stood before the typing', async () => {
    render(<Form start={{ paper: { size: 'custom', widthMm: 203, heightMm: 330 } }} />)
    const box = screen.getByLabelText('[pages_form.paper_height]') as HTMLInputElement
    await userEvent.tripleClick(box)
    await userEvent.keyboard('3000')
    expect(box.value).toBe('3000')
    expect(now.paper).toEqual({ size: 'custom', widthMm: 203, heightMm: 330 })
  })
})
