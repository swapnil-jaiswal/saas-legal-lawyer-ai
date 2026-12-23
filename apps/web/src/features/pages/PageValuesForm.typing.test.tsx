import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { loadCatalogue } from '@arzi/core/courtTemplate'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { DraftPageSettings, PageSetLibrary } from '@arzi/core/pageFormat'
import { DraftPagePanel } from './DraftPagePanel'
import { PageSetsSettings } from './PageSetsSettings'

const standard = loadCatalogue(COURT_TEMPLATE_DATA).templates[0] as CourtTemplateV1
const t = (key: string) => `[${key}]`
const tn = (key: string, p?: Readonly<Record<string, string | number>>) =>
  key === 'pages_sets.copy_name' ? `${p?.name} (copy)` : `[${key}]`
const T1 = '2026-12-01T10:00:00.000Z'
const lib: PageSetLibrary = { kind: 'arzi-page-sets', version: 1, defaults: {}, sets: [
  { id: 'a', name: 'Bench', values: { topMm: 30, spaceAfterPt: 2.5 }, updatedAt: T1 }] }

let draftNow: DraftPageSettings | null = null
const Draft = () => {
  const [s, set] = useState<DraftPageSettings | null>(
    { kind: 'arzi-draft-page', version: 1, setId: 'a', setName: 'Bench', fromSet: { topMm: 30 }, own: {} })
  draftNow = s
  return <DraftPagePanel t={t} settings={s} library={lib} standard={standard} paperSize="A4" onChange={set} />
}
let libNow = lib
const Sets = () => {
  const [l, set] = useState(lib)
  libNow = l
  let n = 0
  return <PageSetsSettings t={tn} library={l} standard={standard} paperSize="A4" docTypes={[]} onChange={set}
    newId={() => `new-${Date.now()}-${n++}-${l.sets.length}`} now={() => T1} />
}

describe('typing in the page value boxes', () => {
  it('draft panel: an emptied margin stays empty so a new number can be typed', async () => {
    render(<Draft />)
    const top = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
    await userEvent.type(top, '{Backspace}{Backspace}')
    expect(top.value).toBe('')
  })
  it('draft panel: replacing 30 by 35 by backspacing saves 35', async () => {
    render(<Draft />)
    const top = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
    await userEvent.type(top, '{Backspace}{Backspace}35')
    expect(top.value).toBe('35')
    expect(draftNow?.own.topMm).toBe(35)
  })
  it('draft panel: a box left empty shows the stored number again', async () => {
    render(<Draft />)
    const top = screen.getByLabelText('[pages_form.top]') as HTMLInputElement
    await userEvent.clear(top)
    await userEvent.tab()
    expect(top.value).not.toBe('')
  })
  it('a decimal point is not removed while the number is edited (2.5 to 2.7)', async () => {
    render(<Sets />)
    fireEvent.click(screen.getByRole('button', { name: '[pages_sets.edit]' }))
    const box = screen.getByLabelText('[pages_form.space_after]') as HTMLInputElement
    await userEvent.type(box, '{Backspace}7')
    expect(box.value).toBe('2.7')
    expect(libNow.sets[0]!.values.spaceAfterPt).toBe(2.7)
  })
  it('a font whose name starts with a listed font can be typed (Arial Narrow)', async () => {
    render(<Sets />)
    fireEvent.click(screen.getByRole('button', { name: '[pages_sets.edit]' }))
    await userEvent.type(screen.getByLabelText('[pages_form.font_other]', { selector: 'input' }), 'Arial Narrow')
    expect(libNow.sets[0]!.values.fontFamily).toBe('Arial Narrow')
  })
  it('Copy pressed a second time on one set makes a second copy', async () => {
    render(<Sets />)
    const card = () => within(screen.getByRole('region', { name: 'Bench' }))
    await userEvent.click(card().getByRole('button', { name: '[pages_sets.copy]' }))
    await userEvent.click(card().getByRole('button', { name: '[pages_sets.copy]' }))
    expect(libNow.sets.length).toBe(3)
  })
})
